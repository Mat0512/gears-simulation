/* ---------- Mesh Rework: the rules for the module's one shadow map (pure: no three.js; shadows.js applies them) ----------
   (ported from PneumaVR's shadowRules.js; a STEM module is one place, indoors or in passthrough, with one floor)
   shadowRole({ standard, transparent, visible, colorWrite, radius, minR, minY, top, noShadow }) -> { cast, receive }
     Lit solid parts (MeshStandardMaterial) receive; those of at least MIN_CAST_R world radius also cast. Unlit things
     (panels, labels, screens, particles, highlights) and see-through ones (glass) take no part. A mesh wholly above `top`
     never casts: a ceiling would put the whole room in shade. `userData.noShadow = true` keeps a mesh out.
   shadowFrame({ dir, focus, half, mapSize, top }) -> { position, target, near, far, half, dist, normalBias, bias }
     Where the key light and its orthographic shadow box stand: a square of +-half round the focus, seen along `dir`
     (unit, towards the light). The box moves in whole texels of the map, so the shadows never crawl as the learner turns
     (this matters a lot in a headset). The light starts at `top`, so nothing above it can cast. */
export const SHADOW_PRESETS = {
  // (Quest 3: one 2048 map is cheap to sample; drawing the casters into it is what costs, so Balanced redraws it every
  // second frame: at 72 Hz a moving part's shadow lags by 14 ms)
  full: { mapSize: 2048, every: 1, radius: 2.5 },
  balanced: { mapSize: 2048, every: 2, radius: 2 },
};
export const MIN_CAST_R = 0.01; // (m: the modules' parts are small, a screw is 2-6 cm; PneumaVR's rooms used 4 cm)
const BELOW = 1; // (how far below the focus the box reaches: one floor, so only a little)

export function shadowRole({ standard, transparent = false, visible = true, colorWrite = true, radius = 0, minR = MIN_CAST_R, minY = -Infinity, top = Infinity, noShadow = false }) {
  if (noShadow || !standard || transparent || !visible || colorWrite === false) return { cast: false, receive: false };
  return { cast: radius >= minR && !(minY > top), receive: true };
}

/** How many frames apart the map is redrawn. */
export function redrawEvery(preset, own) {
  return own ?? preset.every;
}

const norm = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function shadowFrame({ dir, focus, half, mapSize, top = 2.6, below = BELOW }) {
  const d = norm(dir);
  // the shadow camera's own axes, as three's lookAt makes them (its up is +y)
  const right = norm(Math.abs(d[1]) > 0.999 ? cross([0, 0, 1], d) : cross([0, 1, 0], d));
  const up = cross(d, right);
  const texel = (2 * half) / mapSize;
  const snap = (v) => Math.round(v / texel) * texel;
  const u = snap(dot(focus, right));
  const v = snap(dot(focus, up));
  const w = dot(focus, d);
  const target = [0, 1, 2].map((i) => right[i] * u + up[i] * v + d[i] * w);
  const dist = Math.max(0.5, (top - target[1]) / Math.max(0.2, d[1]));
  // (the light leans, so the floor across the box lies nearer and farther along it than the focus does: reach covers that)
  const reach = half * (Math.abs(d[0]) + Math.abs(d[2]));
  return {
    position: target.map((t, i) => t + d[i] * dist),
    target,
    near: 0,
    far: dist + reach + (below + Math.max(0, target[1])) / Math.max(0.2, d[1]),
    half,
    dist,
    normalBias: texel * 1.5,
    bias: -0.0002,
  };
}
