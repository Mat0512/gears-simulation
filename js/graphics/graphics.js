/* ---------- Mesh Rework: the graphics settings applied to the module's scene (settings.js) ----------
   createGraphics({ renderer, scene, camera, key, fills, others, skip, focus, autoLights, deferApply }), and
   graphics.frame(t, camera) every frame just before the scene is drawn (auto.js does both by itself).
     key         the module's main DirectionalLight (or null if it has none)
     fills       its AmbientLights and HemisphereLights
     others      its other lights (fill directionals, spots, points)
     skip        objects the shadow walk never enters (the camera rig, hands, controllers)
     focus       () => [x, y, z], where the shadow box is centred (else config.js MODULE.shadow.focus, else ahead of the learner)
     autoLights  look for lights the module adds later (a lamp in a model that loads afterwards), about once a second
   - lights: realistic materials scale the fills, the others and the key by pbr.js LIGHTS (less flat fill, a stronger key,
     so form and shadows read). The key itself is never changed: a stand-in, `sun`, takes its place while it is needed
     (realistic materials, or real shadows), following its colour and intensity every frame, and the key is hidden.
     High shows the module's own key and hides the sun, so nothing about the original lights differs.
   - shadows: 'full' / 'balanced' are shadows.js (the sun casts one map; every other light stops casting, the Quest
     budget is one map); 'classic' is the module's own, as built; 'off' switches every light's shadow off. In a
     passthrough session an invisible floor (ShadowMaterial) catches them on the real floor.
   - reflections: realistic materials mirror a studio (envMaps.js), unless the module has its own environment and
     config.js says to keep it (env: 'own'); classic keep the module's own (often none). scene.environmentIntensity: LIGHTS.env.
   - tone mapping: config.js MODULE.toneMapping 'aces' turns on ACES Filmic under realistic materials only.
   - resolution: the desktop's pixel ratio at once; a headset's framebuffer from the next START XR (it can't change
     during a session).
   Everything follows onPrefs; window.__graphics in the console (__graphics.shadows.stats, __graphics.debug). */
import * as THREE from 'three';
import { LIGHTS, LIGHT_SETS, realistic } from './pbr.js';
import { envMap, studioIfMade } from './envMaps.js';
import { createShadows } from './shadows.js';
import { prefs, onPrefs, setPrefs, RESOLUTION_SCALE } from './settings.js';
import { MODULE } from './config.js';

const DEFAULT_DIR = [0.5, 2.6, 0.7]; // (towards the light: high, like a ceiling's, so shadows fall short under things)

/** The module's lights, sorted: the strongest directional is the key, ambient and hemisphere are fills, the rest others. */
export function findLights(scene, exclude = new Set()) {
  const fills = [];
  const dirs = [];
  const others = [];
  scene.traverse((o) => {
    if (!o.isLight || exclude.has(o)) return;
    if (o.isAmbientLight || o.isHemisphereLight) fills.push(o);
    else if (o.isDirectionalLight) dirs.push(o);
    else others.push(o);
  });
  dirs.sort((a, b) => b.intensity - a.intensity);
  return { key: dirs[0] ?? null, fills, others: [...dirs.slice(1), ...others] };
}

export function createGraphics({ renderer, scene, camera, key = null, fills = [], others = [], skip = [], focus = null, autoLights = false, deferApply = false }) {
  // the module as built: what High restores
  const fillBase = new Map(fills.map((l) => [l, l.intensity]));
  const otherBase = new Map(others.map((l) => [l, { intensity: l.intensity, cast: l.castShadow }]));
  const base = {
    keyCast: key?.castShadow ?? false,
    shadowMap: { enabled: renderer.shadowMap.enabled, type: renderer.shadowMap.type },
    toneMapping: renderer.toneMapping,
    exposure: renderer.toneMappingExposure,
    pixelRatio: renderer.getPixelRatio(),
  };
  let classicEnv = { map: scene.environment, intensity: scene.environmentIntensity ?? 1 };

  const sun = new THREE.DirectionalLight(0xffffff, 0);
  sun.name = 'meshReworkKey';
  sun.visible = false;
  sun.userData.dir = new THREE.Vector3();
  sun.userData.noShadow = true;
  scene.add(sun, sun.target);

  // (passthrough: the real floor is the camera feed, so an invisible floor takes the shadows)
  const floors = MODULE.floors ?? [0, 0];
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ opacity: 0.32, depthWrite: false }));
  catcher.name = 'meshReworkShadowCatcher';
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.y = floors[0] + 0.002;
  catcher.receiveShadow = true;
  catcher.visible = false;
  catcher.userData.noShadow = true;
  catcher.raycast = () => {}; // (never in the way of the module's own pointing and picking, hidden or not)
  // (in a group of its own: some modules pick "the nearest Mesh among the scene's children" to grab, and it must never be that)
  const kitGroup = new THREE.Group();
  kitGroup.name = 'meshRework';
  kitGroup.add(catcher);
  scene.add(kitGroup);

  const fixedFocus = MODULE.shadow?.focus;
  const shadows = createShadows({
    renderer,
    scene,
    sun,
    camera,
    skip: [sun, catcher, ...skip],
    focus: focus ?? (typeof fixedFocus === 'function' ? fixedFocus : fixedFocus ? () => fixedFocus : null),
    fit: MODULE.shadow?.fit ?? null,
    half: MODULE.shadow?.half ?? 2,
    top: MODULE.shadow?.top ?? 2.6,
  });

  const kp = new THREE.Vector3();
  const kt = new THREE.Vector3();
  /** The key's own place: its world position and its target's. */
  function keyPlace() {
    key.updateMatrixWorld();
    key.target.updateMatrixWorld();
    key.getWorldPosition(kp);
    key.target.getWorldPosition(kt);
  }

  let sunOn = false;
  let real = false;
  let ours = false;
  let mode = 'classic';
  function lightLevels() {
    for (const [l, b] of fillBase) l.intensity = b * (real ? LIGHTS.fill : 1);
    for (const [l, b] of otherBase) {
      l.intensity = b.intensity * (real ? LIGHTS.others : 1);
      l.castShadow = mode === 'classic' ? b.cast : false;
    }
  }

  function apply(p) {
    real = realistic();
    mode = p.shadows;
    ours = mode === 'full' || mode === 'balanced';
    sunOn = real || ours;
    lightLevels();
    if (key) {
      key.visible = !sunOn;
      key.castShadow = mode === 'classic' ? base.keyCast : false;
    }

    // the sun: where it stands, and its shadows
    sun.visible = sunOn;
    const dir = MODULE.keyDir ?? null;
    if (key && !dir) {
      keyPlace();
      sun.userData.dir.copy(kp).sub(kt).normalize();
    } else sun.userData.dir.fromArray(dir ?? DEFAULT_DIR).normalize();
    if (ours) shadows.enter(mode);
    else {
      shadows.leave();
      if (key && (mode === 'classic' || !dir)) {
        // (the module's own shadows, or none: the sun stands exactly where the key does and casts as it did)
        keyPlace();
        sun.position.copy(kp);
        sun.target.position.copy(kt);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
        sun.shadow.copy(key.shadow);
        sun.castShadow = mode === 'classic' && base.keyCast;
      } else {
        sun.position.copy(sun.userData.dir).multiplyScalar(5);
        sun.target.position.set(0, 0, 0);
        sun.castShadow = false;
      }
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
    }

    renderer.shadowMap.enabled = base.shadowMap.enabled || ours;
    renderer.shadowMap.type = ours ? THREE.PCFShadowMap : base.shadowMap.type; // (PCF, not PCFSoft: cheaper on a Quest)
    if (!ours) renderer.shadowMap.needsUpdate = true;

    const aces = real && MODULE.toneMapping === 'aces';
    renderer.toneMapping = aces ? THREE.ACESFilmicToneMapping : base.toneMapping;
    renderer.toneMappingExposure = aces ? 1 : base.exposure;

    // reflections (the module may have set its own environment since start-up: classic keeps that)
    const keepOwn = MODULE.env === 'own';
    if (scene.environment !== studioIfMade()) classicEnv = { map: scene.environment, intensity: scene.environmentIntensity ?? 1 };
    scene.environment = real && !keepOwn ? envMap(renderer) : classicEnv.map;
    scene.environmentIntensity = real ? LIGHTS.env * (keepOwn ? classicEnv.intensity : 1) : classicEnv.intensity;

    resolution(p);
  }

  /* the desktop's pixel ratio, and the headset's framebuffer for the next session */
  function resolution(p = prefs) {
    if (renderer.xr.isPresenting) return;
    const s = RESOLUTION_SCALE[p.resolution] ?? 1;
    // (a module that asks for its own framebuffer scale keeps it, scaled: config.js MODULE.xrScale)
    renderer.xr.setFramebufferScaleFactor((MODULE.xrScale ?? 1) * s);
    if (renderer.getPixelRatio() !== base.pixelRatio * s) renderer.setPixelRatio(base.pixelRatio * s);
  }
  renderer.xr.addEventListener('sessionend', () => resolution()); // (a change made in the headset, for the next START XR)

  // lights the module adds later: taken in as fills or others, at their own level, then set like the rest
  let nextScan = 0;
  function scanLights(t) {
    if (t < nextScan) return;
    nextScan = t + 1;
    const known = new Set([key, sun, ...fillBase.keys(), ...otherBase.keys()]);
    const found = findLights(scene, known);
    const fresh = [...found.fills, ...(found.key ? [found.key] : []), ...found.others];
    if (!fresh.length) return;
    for (const l of found.fills) fillBase.set(l, l.intensity);
    for (const l of fresh) if (!fillBase.has(l)) otherBase.set(l, { intensity: l.intensity, cast: l.castShadow });
    lightLevels();
  }

  if (deferApply) queueMicrotask(() => onPrefs(apply));
  else onPrefs(apply);

  let lastT = -1;
  const graphics = {
    /** Every frame, just before the scene is drawn: the sun follows the key, the shadow map, the passthrough floor. */
    frame(t, cam = camera) {
      if (t - lastT < 0.004) return; // (once a frame, however often the module draws the scene)
      lastT = t;
      if (!sun.parent) scene.add(sun, sun.target, kitGroup); // (a module that empties its scene on Reset)
      if (autoLights) scanLights(t);
      if (sunOn) {
        if (key) {
          sun.color.copy(key.color);
          sun.intensity = key.intensity * (real ? LIGHTS.key : 1);
        } else sun.intensity = (MODULE.keyIntensity ?? 2.5) * (real ? 1 : 0.6);
      }
      const blend = renderer.xr.isPresenting ? renderer.xr.getSession?.()?.environmentBlendMode : 'opaque';
      catcher.visible = ours && !!blend && blend !== 'opaque';
      shadows.update(t, cam);
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
    },
    shadows,
    sun,
    scene,
    renderer,
    camera,
    lights: () => ({ key, fills: [...fillBase.keys()], others: [...otherBase.keys()] }),
    get prefs() {
      return prefs;
    },
    // (the console, for tuning a module by eye: edit debug.LIGHT_SETS.realistic or debug.MODULE, then debug.reapply())
    debug: {
      LIGHT_SETS,
      MODULE,
      setPrefs,
      reapply: () => setPrefs({}),
    },
  };
  if (typeof window !== 'undefined') window.__graphics = graphics;
  return graphics;
}
