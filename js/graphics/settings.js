/* ---------- Graphics settings (Mesh Rework, ported from PneumaVR: Czar-Syk/pneumatics, mesh-rework branch) ----------
   Presets like a game's (Ultra / High / Medium / Low), each setting these options. Any option can be changed alone; the
   preset then reads Custom (presetOf).
     materials:  'realistic' (pbr.js: real material values, less flat fill, a stronger key light, studio reflections)
                 | 'classic' (the module as built)
     detail:     'on' | 'off', the realistic materials' fine surface detail (grain, brushing, wear)
     ao:         'on' | 'off', contact shading: surfaces darken where they meet the floor (realistic materials only)
     shadows:    'full' (every object, one 2048 map, redrawn every frame) | 'balanced' (every 2nd frame)
                 | 'classic' (the module's own shadows, as built) | 'off' (none)
     resolution: 'sharp' 1.2x | 'native' | 'lower' 0.9x | 'lowest' 0.8x of the display's (in a headset, from the next
                 START XR: the framebuffer can't change during a session)
   High is exactly the module as built; Ultra is the full rework; Medium and Low are lighter still.
   Saved in localStorage (config.js MODULE.storageKey). URL parameters override them for one visit without being saved
   (screenshots, comparisons): ?graphics=ultra|high|medium|low, or any single option (?materials=classic&shadows=full);
   ?pbr=off is the same as ?graphics=high.
   onPrefs(fn) calls fn(prefs) now and after every change; setPrefs(patch) changes them (`preset` sets a whole preset).
   Pure (no three.js): tests/graphics/settings.test.mjs imports it. */
import { MODULE } from './config.js';

export const SWITCH = ['on', 'off'];
export const PRESETS = ['ultra', 'high', 'medium', 'low'];
export const GRAPHICS = {
  materials: ['realistic', 'classic'],
  detail: SWITCH,
  ao: SWITCH,
  shadows: ['full', 'balanced', 'classic', 'off'],
  resolution: ['sharp', 'native', 'lower', 'lowest'],
};
export const RESOLUTION_SCALE = { sharp: 1.2, native: 1, lower: 0.9, lowest: 0.8 };
export const GRAPHICS_PRESETS = {
  ultra: { materials: 'realistic', detail: 'on', ao: 'on', shadows: 'full', resolution: 'native' },
  high: { materials: 'classic', detail: 'off', ao: 'off', shadows: 'classic', resolution: 'native' },
  medium: { materials: 'classic', detail: 'off', ao: 'off', shadows: 'classic', resolution: 'lower' },
  low: { materials: 'classic', detail: 'off', ao: 'off', shadows: 'off', resolution: 'lowest' },
};
/* what the menu shows: each option's name, and each value's words */
export const LABELS = {
  preset: { ultra: 'Ultra', high: 'High', medium: 'Medium', low: 'Low', custom: 'Custom' },
  materials: ['Materials', { realistic: 'Realistic', classic: 'Classic' }],
  detail: ['Surface detail', { on: 'On', off: 'Off' }],
  ao: ['Contact shading', { on: 'On', off: 'Off' }],
  shadows: ['Shadows', { full: 'Full', balanced: 'Balanced', classic: 'Original', off: 'Off' }],
  resolution: ['Resolution', { sharp: 'Sharp 1.2x', native: 'Native', lower: 'Lower 0.9x', lowest: 'Lowest 0.8x' }],
};
export const PRESET_HINTS = {
  ultra: 'Realistic · shadows',
  high: 'The original look',
  medium: 'Lighter',
  low: 'Lightest',
};
export const OPTION_HINTS = {
  materials: 'Real material values, a stronger key light, reflections',
  detail: 'Fine grain, brushing and wear on every surface',
  ao: 'Things darken where they meet the floor',
  shadows: 'Full: every frame · Balanced: every 2nd frame · Original: as built',
  resolution: 'Sharper or lighter · in the headset, from the next START XR',
};

const DEFAULTS = { ...GRAPHICS_PRESETS[PRESETS.includes(MODULE.defaultPreset) ? MODULE.defaultPreset : 'ultra'] };

/** The preset whose every option these are, or 'custom'. */
export function presetOf(p) {
  return PRESETS.find((k) => Object.entries(GRAPHICS_PRESETS[k]).every(([o, v]) => p[o] === v)) ?? 'custom';
}
/** The option's next value, round and round. */
export function nextValue(option, value) {
  const list = GRAPHICS[option];
  return list[(list.indexOf(value) + 1) % list.length];
}

const clean = (raw) => {
  const out = {};
  if (PRESETS.includes(raw?.preset)) Object.assign(out, GRAPHICS_PRESETS[raw.preset]);
  for (const [k, list] of Object.entries(GRAPHICS)) if (raw?.[k] != null && list.includes(raw[k])) out[k] = raw[k];
  return out;
};

function load() {
  let saved = {};
  try {
    saved = clean(JSON.parse(globalThis.localStorage?.getItem(MODULE.storageKey) ?? '{}'));
  } catch {
    /* storage unavailable or unreadable: the defaults */
  }
  const q = Object.fromEntries(new URLSearchParams(globalThis.location?.search ?? ''));
  if (q.pbr === 'off') q.preset = 'high'; // the original look, for comparing
  if (q.graphics) q.preset = q.graphics;
  return { ...DEFAULTS, ...saved, ...clean(q) };
}

export const prefs = load();
const listeners = new Set();
export function onPrefs(fn) {
  listeners.add(fn);
  fn(prefs);
  return () => listeners.delete(fn);
}
export function setPrefs(patch) {
  Object.assign(prefs, clean(patch));
  try {
    globalThis.localStorage?.setItem(MODULE.storageKey, JSON.stringify(prefs));
  } catch {
    /* storage unavailable: this visit only */
  }
  for (const fn of listeners) fn(prefs);
}
