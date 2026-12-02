/* ---------- Mesh Rework: the real shadows of Shadows 'full' / 'balanced' (settings.js prefs.shadows) ----------
   (ported from PneumaVR's shadows.js) One directional key light (graphics.js `sun`), one shadow map, laid each frame by
   the rules in shadowRules.js:
   - which meshes cast and receive: found by walking the visible scene a slice at a time (SLICE nodes a frame, a new walk
     every SWEEP_S), so models loaded later and parts that appear join in by themselves. Each mesh is decided once
     (userData.shadowTag, which records what was switched on); `userData.noShadow = true` keeps a mesh out. Leaving
     Full / Balanced switches back off everything the walk switched on: the meshes are as their builders made them.
   - where the box lies: round `focus()` (config.js MODULE.shadow.focus, else AHEAD m in front of the learner on the
     floor), moving in whole texels (no crawl in a headset).
   - how often the map is redrawn: Full every frame, Balanced every 2nd. Sampling it is cheap; drawing the casters into it
     is what costs on the headset.
   The learner's own rig (the camera and what rides on it, the hands and controllers) is passed in `skip` and never walked.
   createShadows({ renderer, scene, sun, camera, skip, focus, half, top }) -> { enter(mode), leave(), update(t, camera), sweepNow(), stats } */
import * as THREE from 'three';
import { shadowRole, shadowFrame, SHADOW_PRESETS, MIN_CAST_R, redrawEvery } from './shadowRules.js';

const SLICE = 2500;
const SWEEP_S = 0.7;
const AHEAD = 1.2;
const CAST = 1;
const RECV = 2;

export function createShadows({ renderer, scene, sun, camera, skip = [], focus = null, half = 2, top = 2.6, fit = null }) {
  // fit: () => an Object3D whose world bounds the box is sized to (re-measured every SWEEP_S), for a module whose
  // content changes size, or is millimetres on the desktop and metres in a headset
  const fitBox = new THREE.Box3();
  const fitSize = new THREE.Vector3();
  const fitAt = new THREE.Vector3();
  let fitHalf = 0;
  let fitTop = 0;
  let nextFit = 0;
  const skipSet = new Set(skip);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const stats = { tagged: 0, casters: 0, receivers: 0, redraws: 0 };
  let tagged = [];
  let stack = [];
  let nextSweep = 0;
  let frame = 0;
  let mode = null;

  function tag(o) {
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    const g = o.geometry;
    const seeThrough = !!(m && m.transparent && m.opacity < 0.98);
    // a part fading in is see-through for a moment: left undecided, so the next walk decides it once it is solid
    if (seeThrough && m.isMeshStandardMaterial && m.userData.pbr !== 'clear') return;
    stats.tagged++;
    let set = 0;
    if (m && g && !o.isPoints && !o.isLine) {
      if (!g.boundingSphere) g.computeBoundingSphere();
      o.updateWorldMatrix(true, false); // (a mesh added this frame has not been drawn yet)
      const e = o.matrixWorld.elements;
      const scale = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
      if (!g.boundingBox) g.computeBoundingBox();
      const minY = box.copy(g.boundingBox).applyMatrix4(o.matrixWorld).min.y;
      const r = shadowRole({
        standard: !!m.isMeshStandardMaterial,
        transparent: seeThrough,
        visible: m.visible,
        colorWrite: m.colorWrite,
        radius: (g.boundingSphere?.radius ?? 0) * scale,
        minR: MIN_CAST_R,
        minY,
        top,
        noShadow: !!o.userData.noShadow,
      });
      if (r.cast) {
        if (!o.castShadow) set |= CAST;
        o.castShadow = true;
        stats.casters++;
      }
      if (r.receive) {
        if (!o.receiveShadow) set |= RECV;
        o.receiveShadow = true;
        stats.receivers++;
      }
    }
    o.userData.shadowTag = set || -1;
    if (set) tagged.push(o);
  }

  // undo what tag() switched on: the meshes are back as their builders made them
  function untagAll() {
    for (const o of tagged) {
      const set = o.userData.shadowTag;
      if (set & CAST) o.castShadow = false;
      if (set & RECV) o.receiveShadow = false;
    }
    tagged = [];
    scene.traverse((o) => {
      if (o.userData.shadowTag) delete o.userData.shadowTag;
    });
    stack = [];
    Object.assign(stats, { tagged: 0, casters: 0, receivers: 0 });
  }

  function walk(budget) {
    while (budget-- > 0 && stack.length) {
      const o = stack.pop();
      if (!o.visible || skipSet.has(o)) continue;
      if ((o.isMesh || o.isSkinnedMesh || o.isInstancedMesh) && !o.userData.shadowTag) tag(o);
      const c = o.children;
      for (let i = 0; i < c.length; i++) stack.push(c[i]);
    }
  }
  function sweepNow() {
    stack = [scene];
    walk(Infinity);
  }

  const setMapSize = (size) => {
    if (sun.shadow.mapSize.x === size) return;
    sun.shadow.mapSize.set(size, size);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  };

  /** Full or Balanced: the sun casts, the walk tags the scene. */
  function enter(next) {
    mode = next;
    const p = SHADOW_PRESETS[next];
    sun.castShadow = true;
    renderer.shadowMap.autoUpdate = false; // (redrawn on the setting's frames: needsUpdate in update)
    setMapSize(p.mapSize);
    sun.shadow.radius = p.radius;
    sweepNow();
    renderer.shadowMap.needsUpdate = true;
  }
  /** Back to the module's own shadows (or none): untag what the walk switched on. */
  function leave() {
    if (!mode) return;
    mode = null;
    untagAll();
    renderer.shadowMap.autoUpdate = true;
  }

  const at = [0, 0, 0];
  function update(t, cam = camera) {
    if (!mode) return;
    const p = SHADOW_PRESETS[mode];
    if (!stack.length && t >= nextSweep) {
      stack = [scene];
      nextSweep = t + SWEEP_S;
    }
    walk(SLICE);
    // where the box lies: the module's work area, or ahead of the learner on the floor
    const f0 = focus?.();
    if (f0) {
      at[0] = f0[0];
      at[1] = f0[1];
      at[2] = f0[2];
    } else {
      cam.getWorldPosition(v);
      const e = cam.matrixWorld.elements;
      const fx = -e[8];
      const fz = -e[10];
      const l = Math.hypot(fx, fz) || 1;
      at[0] = v.x + (fx / l) * AHEAD;
      at[1] = 0;
      at[2] = v.z + (fz / l) * AHEAD;
    }
    let H = half;
    let T = top;
    let below;
    if (fit) {
      if (t >= nextFit) {
        nextFit = t + SWEEP_S;
        const o = fit();
        if (o) fitBox.setFromObject(o);
        if (o && !fitBox.isEmpty()) {
          fitBox.getCenter(fitAt);
          fitBox.getSize(fitSize);
          fitHalf = Math.max(fitSize.x, fitSize.y, fitSize.z) * 0.6;
          fitTop = fitBox.max.y + fitHalf * 0.1;
        } else fitHalf = 0;
      }
      if (fitHalf) {
        fitAt.toArray(at);
        H = fitHalf;
        T = fitTop;
        below = 2 * fitHalf;
      }
    }
    const dir = sun.userData.dir;
    const f = shadowFrame({ dir: [dir.x, dir.y, dir.z], focus: at, half: H, mapSize: p.mapSize, top: T, below });
    sun.position.fromArray(f.position);
    sun.target.position.fromArray(f.target);
    sun.target.updateMatrixWorld();
    const c = sun.shadow.camera;
    if (c.right !== f.half || c.near !== f.near || c.far !== f.far) {
      Object.assign(c, { left: -f.half, right: f.half, top: f.half, bottom: -f.half, near: f.near, far: f.far });
      c.updateProjectionMatrix();
    }
    sun.shadow.normalBias = f.normalBias;
    sun.shadow.bias = f.bias;
    if (++frame % redrawEvery(p) === 0) {
      renderer.shadowMap.needsUpdate = true;
      stats.redraws++;
    }
  }

  return {
    enter,
    leave,
    update,
    sweepNow,
    stats,
    get mode() {
      return mode;
    },
  };
}
