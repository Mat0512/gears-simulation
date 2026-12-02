// the Mesh Rework's graphics settings (ported from PneumaVR; kit: stem-modules/_mesh-rework-kit): presets like a game's
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GRAPHICS, GRAPHICS_PRESETS, PRESETS, RESOLUTION_SCALE, LABELS, PRESET_HINTS, OPTION_HINTS, presetOf, nextValue, prefs, setPrefs } from '../../js/graphics/settings.js';
import { MODULE } from '../../js/graphics/config.js';

test('Ultra is the full Mesh Rework: realistic materials, surface detail, contact shading, real shadows', () => {
  assert.deepEqual(GRAPHICS_PRESETS.ultra, { materials: 'realistic', detail: 'on', ao: 'on', shadows: 'full', resolution: 'native' });
});

test('High is exactly the module as built: classic materials and lights, its own shadows, native resolution', () => {
  assert.deepEqual(GRAPHICS_PRESETS.high, { materials: 'classic', detail: 'off', ao: 'off', shadows: 'classic', resolution: 'native' });
});

test('Medium and Low are lighter than the original, step by step', () => {
  assert.deepEqual(PRESETS, ['ultra', 'high', 'medium', 'low']);
  const order = PRESETS.map((k) => GRAPHICS_PRESETS[k]);
  for (let i = 1; i < order.length - 1; i++) assert.ok(RESOLUTION_SCALE[order[i + 1].resolution] < RESOLUTION_SCALE[order[i].resolution]);
  assert.equal(GRAPHICS_PRESETS.low.shadows, 'off');
});

test('every preset only uses values the options offer, and the menu has words for each', () => {
  for (const p of Object.values(GRAPHICS_PRESETS)) {
    assert.deepEqual(Object.keys(p).sort(), Object.keys(GRAPHICS).sort());
    for (const [k, v] of Object.entries(p)) assert.ok(GRAPHICS[k].includes(v), `${k}=${v}`);
  }
  for (const [k, list] of Object.entries(GRAPHICS)) {
    for (const v of list) assert.ok(LABELS[k][1][v], `${k}=${v}`);
    assert.ok(OPTION_HINTS[k], k);
  }
  for (const k of [...PRESETS, 'custom']) assert.ok(LABELS.preset[k]);
  for (const k of PRESETS) assert.ok(PRESET_HINTS[k]);
});

test('the menu shows which preset is in use, and Custom once one option is changed', () => {
  for (const k of PRESETS) assert.equal(presetOf(GRAPHICS_PRESETS[k]), k);
  assert.equal(presetOf({ ...GRAPHICS_PRESETS.high, materials: 'realistic' }), 'custom');
});

test('a press on an option steps its value round', () => {
  assert.equal(nextValue('shadows', 'full'), 'balanced');
  assert.equal(nextValue('shadows', 'off'), 'full');
  assert.equal(nextValue('materials', 'classic'), 'realistic');
});

test('choosing a preset sets all its options; changing one leaves the rest', () => {
  setPrefs({ preset: 'low' });
  assert.equal(presetOf(prefs), 'low');
  setPrefs({ materials: 'realistic' });
  assert.equal(prefs.materials, 'realistic');
  assert.equal(prefs.resolution, 'lowest');
  assert.equal(presetOf(prefs), 'custom');
  setPrefs({ preset: 'ultra' });
  assert.equal(presetOf(prefs), 'ultra');
});

test('unknown values are ignored', () => {
  setPrefs({ preset: 'ultra' });
  setPrefs({ shadows: 'blinding', resolution: 9, preset: 'max' });
  assert.equal(presetOf(prefs), 'ultra');
});

test('the resolution is a scale of the display\'s own', () => {
  assert.equal(RESOLUTION_SCALE.native, 1);
  assert.ok(RESOLUTION_SCALE.sharp > 1 && RESOLUTION_SCALE.lowest < 1);
});

test('this module has its own storage key and a known default preset', () => {
  assert.notEqual(MODULE.storageKey, 'module-graphics', 'config.js still has the template key');
  assert.ok(PRESETS.includes(MODULE.defaultPreset));
});
