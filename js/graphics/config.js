/* ---------- Mesh Rework: this module's own values (the only file in graphics/ that differs between modules) ----------
   storageKey     where settings.js saves the graphics settings (localStorage)
   defaultPreset  what a first visit gets: 'ultra' (the rework) or 'high' (the module as built)
   realistic      the realistic lights, as multipliers of the module's own (pbr.js LIGHT_SETS):
                    fill: its ambient and hemisphere lights · key: its main directional light · others: its other lights
                    env: scene.environmentIntensity of the studio reflections
   keyDir         [x, y, z] towards the key light under Ultra; null keeps the direction of the module's own key light
   keyIntensity   the key light's intensity when the module has no directional light of its own
   shadow         the one shadow map's box (shadows.js): focus [x, y, z] it is centred on (null: AHEAD m in front of
                  the learner, on the floor), half its half-size in metres, top the height nothing above may cast from
   floors         [y, y2] the floor heights contact shading measures from
   toneMapping    'aces' turns on ACES Filmic tone mapping under realistic materials (null: keep the module's)
   env            'studio' (realistic materials reflect a neutral studio) or 'own' (keep the module's own environment map)
   xrScale        the headset framebuffer scale the module asked for itself (Resolution multiplies it); 1 if none
   menuCorner     where the Graphics button sits on the entry page: 'top-right' | 'top-left' | 'bottom-left'
   attach         (auto.js) scene => true for the module's main scene, if the first lit scene drawn is not it */
export const MODULE = {
  storageKey: 'gears-simulation-graphics',
  defaultPreset: 'ultra',
  realistic: { fill: 0.45, key: 2.2, others: 0.5, env: 0.18 },
  keyDir: null,
  keyIntensity: 2.5,
  // (the gears are millimetres on the desktop and scaled to metres in a headset: the box follows the world group's bounds)
  shadow: { fit: () => globalThis.sim?.worldGroup, half: 2, top: 2.6 },
  floors: [0, 0],
  toneMapping: null,
  env: 'studio',
  xrScale: 1,
  // (the gears are coloured metal: satin, bead-blasted anodising rather than a coloured mirror, which on a gear seen face
  // on showed the reflected room's horizon as a hard line across it)
  pbr: (p) => (p.family === 'anodised' ? { ...p, roughness: Math.max(p.roughness, 0.62) } : p),
  menuCorner: 'bottom-right', // (Gear Controls is top left, Gear Info top right)
};
