// the Mesh Rework's shadows (ported from PneumaVR; kit: stem-modules/_mesh-rework-kit): who casts, and where the map lies
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shadowRole, shadowFrame, SHADOW_PRESETS, MIN_CAST_R, redrawEvery } from '../../js/graphics/shadowRules.js';

const solid = { standard: true, transparent: false, radius: 0.3 };
const TOP = 2.6;

test('an ordinary solid part casts and receives', () => {
  assert.deepEqual(shadowRole(solid), { cast: true, receive: true });
});

test('tiny parts only receive: their shadows would be under a few pixels and cost a draw call each', () => {
  assert.deepEqual(shadowRole({ ...solid, radius: MIN_CAST_R * 0.9 }), { cast: false, receive: true });
  assert.ok(MIN_CAST_R <= 0.02, 'a 2 cm screw still casts');
});

test('panels, labels, glass, particles and highlights take no part', () => {
  assert.deepEqual(shadowRole({ ...solid, standard: false }), { cast: false, receive: false });
  assert.deepEqual(shadowRole({ ...solid, transparent: true }), { cast: false, receive: false });
  assert.deepEqual(shadowRole({ ...solid, visible: false }), { cast: false, receive: false });
  assert.deepEqual(shadowRole({ ...solid, colorWrite: false }), { cast: false, receive: false });
  assert.deepEqual(shadowRole({ ...solid, noShadow: true }), { cast: false, receive: false });
});

test('a ceiling (wholly above the top) does not cast: it would put the whole room in shade', () => {
  assert.deepEqual(shadowRole({ ...solid, minY: TOP + 0.2, top: TOP }), { cast: false, receive: true });
  assert.deepEqual(shadowRole({ ...solid, minY: TOP - 0.2, top: TOP }), { cast: true, receive: true });
});

test('the two settings: Full redraws every frame, Balanced every 2nd frame, one map of at most 2048', () => {
  const { full, balanced } = SHADOW_PRESETS;
  for (const p of [full, balanced]) assert.ok(p.mapSize <= 2048 && p.every >= 1);
  assert.equal(full.every, 1);
  assert.ok(balanced.every > full.every);
  assert.deepEqual(Object.keys(SHADOW_PRESETS).sort(), ['balanced', 'full']);
  for (const p of [full, balanced]) assert.equal(redrawEvery(p), p.every);
});

const dir = [0.5, 2.6, 0.7];
const len = Math.hypot(...dir);
const D = dir.map((v) => v / len);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => a.map((v, i) => v - b[i]);

test('the shadow box is centred on the focus, to within a texel', () => {
  const f = shadowFrame({ dir: D, focus: [0.3, 1, -0.5], half: 1.5, mapSize: 2048 });
  const texel = (2 * 1.5) / 2048;
  const off = sub(f.target, [0.3, 1, -0.5]);
  const along = dot(off, D);
  const across = Math.hypot(...off.map((v, i) => v - D[i] * along));
  assert.ok(across <= texel * Math.SQRT2 + 1e-9, `${across}`);
});

test('the box moves in whole texels, so standing still or turning slightly never makes the shadows crawl', () => {
  const a = shadowFrame({ dir: D, focus: [0.3, 0, -2], half: 2, mapSize: 2048 });
  const b = shadowFrame({ dir: D, focus: [0.3 + 0.0002, 0, -2], half: 2, mapSize: 2048 });
  const texel = (2 * 2) / 2048;
  const moved = sub(b.target, a.target);
  const across = Math.hypot(...moved.map((v, i) => v - D[i] * dot(moved, D)));
  assert.ok(Math.abs(across) < 1e-9 || Math.abs(across - texel) < 1e-6, `${across}`);
});

test('the light starts at the top height, and the box reaches the floor below a raised focus (a table)', () => {
  const f = shadowFrame({ dir: D, focus: [0, 1, -0.4], half: 1.5, mapSize: 2048, top: TOP });
  assert.ok(Math.abs(f.position[1] - TOP) < 1e-6, `${f.position[1]}`);
  assert.equal(f.near, 0);
  // the floor under the focus is (focus y) / D.y further along the light than the focus
  assert.ok(f.far > f.dist + 1 / D[1], `${f.far}`);
});

test('the normal bias follows the texel size (no acne on big texels, no floating on small parts)', () => {
  const big = shadowFrame({ dir: D, focus: [0, 0, 0], half: 6, mapSize: 1024 });
  const small = shadowFrame({ dir: D, focus: [0, 0, 0], half: 1.5, mapSize: 2048 });
  assert.ok(big.normalBias > small.normalBias);
  assert.ok(small.normalBias < 0.005);
});
