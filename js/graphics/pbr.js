// Mesh Rework (ported from PneumaVR, Czar-Syk/pneumatics mesh-rework): one place that makes every MeshStandardMaterial in
// the module realistic, switchable live by the graphics settings (settings.js: materials 'realistic' | 'classic',
// detail 'on' | 'off', ao 'on' | 'off'). It must be the FIRST import of the module's entry file: many builders
// make their materials as their modules load, and a material made before the patch is missed.
//   - values: each new material is sorted once, as it is created, by pbrFor (pbrRules.js); userData.pbr names its family.
//     Both its classic (as built) and realistic values are kept in userData (pbrC, pbrR), so setRealism switches every
//     material (clones too) either way. A colour or finish a model set itself since (a highlight, a glow) is left alone.
//     Textured surfaces (glTF models, canvas labels) keep their values: the texture is the look.
//   - surface detail: one shared tiling texture, sampled from the object's own position (no UVs needed, so procedural
//     models all get it): fine grain on paint and plastic, brushing on metal, soft blotches on everything. It varies
//     roughness, colour and normal slightly, and fades with distance through its mipmaps (nothing to shimmer).
//   - contact shading: the light from round about (environment and fill, not the key light, which the shadows handle)
//     fades on surfaces near the floor below them, more on undersides, never on surfaces facing up, so things stand on the
//     floor instead of floating on it. A few sums a pixel, no texture. config.js MODULE.floors gives the floor heights.
//   - LIGHTS: multipliers of the module's own light levels (graphics.js applies them): realistic, less flat fill and a
//     stronger key light, so form and shadows read; classic, exactly the module's own (all 1).
// MeshPhong/Lambert/Basic materials are not touched. Switching recompiles the shaders (a moment's pause, from the menu only).
import * as THREE from 'three';
import { pbrFor } from './pbrRules.js';
import { onPrefs } from './settings.js';
import { MODULE } from './config.js';

// fill: times the module's ambient and hemisphere lights; key: times its main directional light (or, with none, the key
// light's own intensity: graphics.js); others: times its other lights; env: scene.environmentIntensity.
// (tuned per module in config.js MODULE.realistic, by screenshots against High)
export const LIGHT_SETS = {
  realistic: { fill: 0.35, key: 2, others: 0.5, env: 0.6, ...MODULE.realistic },
  classic: { fill: 1, key: 1, others: 1, env: 1 },
};
export const LIGHTS = { ...LIGHT_SETS.realistic };
const mode = { materials: true, detail: true, ao: true };
// (shared by every shader: the floors contact shading measures from, and whether it is on here)
const floors = MODULE.floors ?? [0, 0];
export const CONTACT = { floors: { value: new THREE.Vector2(floors[0], floors[1] ?? floors[0]) }, on: { value: 1 } };
export const realistic = () => mode.materials;

const SIZE = 512;
const TILE_M = 1.25; // (metres one repeat of the detail covers)

// tiling value noise: cellsX by cellsY across the texture
function noiseLayer(cellsX, cellsY, seed) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const lattice = new Float32Array(cellsX * cellsY).map(rnd);
  const at = (x, y) => lattice[((y + cellsY) % cellsY) * cellsX + ((x + cellsX) % cellsX)];
  const smooth = (k) => k * k * (3 - 2 * k);
  return (u, v) => {
    const fx = u * cellsX;
    const fy = v * cellsY;
    const x = Math.floor(fx);
    const y = Math.floor(fy);
    const kx = smooth(fx - x);
    const ky = smooth(fy - y);
    const a = at(x, y) + (at(x + 1, y) - at(x, y)) * kx;
    const b = at(x, y + 1) + (at(x + 1, y + 1) - at(x, y + 1)) * kx;
    return a + (b - a) * ky;
  };
}

function channel(layers) {
  const out = new Float32Array(SIZE * SIZE);
  let min = Infinity;
  let max = -Infinity;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      let v = 0;
      for (const [fn, amp] of layers) v += fn(x / SIZE, y / SIZE) * amp;
      out[y * SIZE + x] = v;
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
  }
  return out.map((v) => (v - min) / (max - min || 1));
}

let detail = null;
function detailTexture() {
  if (detail) return detail;
  const grain = channel([[noiseLayer(160, 160, 11), 0.5], [noiseLayer(80, 80, 23), 0.3], [noiseLayer(40, 40, 37), 0.2]]);
  const brushed = channel([[noiseLayer(6, 220, 41), 0.6], [noiseLayer(3, 90, 53), 0.4]]);
  const blotch = channel([[noiseLayer(5, 5, 61), 0.6], [noiseLayer(11, 11, 71), 0.4]]);
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    data[i * 4] = grain[i] * 255;
    data[i * 4 + 1] = brushed[i] * 255;
    data[i * 4 + 2] = blotch[i] * 255;
    data[i * 4 + 3] = 255;
  }
  detail = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
  detail.minFilter = THREE.LinearMipmapLinearFilter;
  detail.magFilter = THREE.LinearFilter;
  detail.generateMipmaps = true;
  detail.needsUpdate = true;
  return detail;
}

const VERT_HEAD = 'varying vec3 vPbrPos;\nvarying vec3 vPbrNormal;\n';
const VERT_BODY = `
  vec3 pbrScale = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
  #ifdef USE_INSTANCING
    pbrScale *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  #endif
  vPbrPos = position * pbrScale;
  vPbrNormal = normal;
`;
const FRAG_HEAD = 'uniform sampler2D uPbrDetail;\nvarying vec3 vPbrPos;\nvarying vec3 vPbrNormal;\n';
const FRAG_SURFACE = `
  vec3 pbrAxis = abs(vPbrNormal);
  vec2 pbrUv = (pbrAxis.x > pbrAxis.y && pbrAxis.x > pbrAxis.z) ? vPbrPos.zy : (pbrAxis.y > pbrAxis.z ? vPbrPos.xz : vPbrPos.xy);
  vec3 pbrTex = texture2D(uPbrDetail, pbrUv / ${TILE_M.toFixed(2)}).rgb - 0.5;
  float pbrFine = mix(pbrTex.r, pbrTex.g, metalnessFactor);
  float pbrAmount = smoothstep(0.08, 0.32, roughnessFactor); // (polished chrome and glass stay clean)
  roughnessFactor = clamp(roughnessFactor + (pbrFine * mix(0.14, 0.07, metalnessFactor) + pbrTex.b * 0.1) * pbrAmount, 0.045, 1.0);
  diffuseColor.rgb *= 1.0 + (pbrFine * mix(0.04, 0.015, metalnessFactor) + pbrTex.b * 0.04) * pbrAmount;
`;
const FRAG_NORMAL = `
  normal = normalize(normal + vec3(mix(pbrTex.rr, pbrTex.gg, metalnessFactor), 0.0) * mix(0.07, 0.025, metalnessFactor) * pbrAmount);
`;
const detailOn = () => mode.materials && mode.detail;
const aoOn = () => mode.materials && mode.ao;

const AO_VERT_HEAD = `varying float vPbrWY;
varying float vPbrWNy;
`;
const AO_VERT = `
  vec4 pbrW = vec4(transformed, 1.0);
  vec3 pbrN = objectNormal;
  #ifdef USE_INSTANCING
    pbrW = instanceMatrix * pbrW;
    pbrN = mat3(instanceMatrix) * pbrN;
  #endif
  vPbrWY = (modelMatrix * pbrW).y;
  vPbrWNy = normalize(mat3(modelMatrix) * pbrN).y;
`;
const AO_FRAG_HEAD = `uniform vec2 uPbrFloors;
uniform float uPbrAOOn;
varying float vPbrWY;
varying float vPbrWNy;
`;
const AO_FRAG = `
  float pbrH = vPbrWY - (vPbrWY >= uPbrFloors.x - 0.03 ? uPbrFloors.x : uPbrFloors.y);
  float pbrOcc = mix(0.25, 1.0, smoothstep(0.0, 0.45, pbrH));
  pbrOcc *= mix(1.0, 0.6, smoothstep(0.3, 0.9, -vPbrWNy));
  pbrOcc = mix(pbrOcc, 1.0, smoothstep(0.5, 0.9, vPbrWNy));
  pbrOcc = mix(1.0, pbrOcc, uPbrAOOn);
  reflectedLight.indirectDiffuse *= pbrOcc;
  reflectedLight.indirectSpecular *= pbrOcc;
  reflectedLight.directDiffuse *= mix(1.0, pbrOcc, 0.55); // (near the floor the key light is partly blocked too)
`;

function addSurfaceDetail(shader) {
  if (this?.isMeshStandardMaterial && !this.userData.pbr) standardise(this); // (made empty and filled in afterwards)
  if (detailOn()) {
    shader.uniforms.uPbrDetail = { value: detailTexture() };
    shader.vertexShader = VERT_HEAD + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>${VERT_BODY}`);
    shader.fragmentShader = FRAG_HEAD + shader.fragmentShader
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>${FRAG_SURFACE}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>${FRAG_NORMAL}`);
  }
  if (aoOn()) {
    shader.uniforms.uPbrFloors = CONTACT.floors;
    shader.uniforms.uPbrAOOn = CONTACT.on;
    shader.vertexShader = AO_VERT_HEAD + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>${AO_VERT}`);
    shader.fragmentShader = AO_FRAG_HEAD + shader.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>${AO_FRAG}`);
  }
}
const programKey = () => `pbr-${detailOn() ? 'detail' : 'plain'}-${aoOn() ? 'ao' : 'flat'}`;

// every sorted material, so a switch reaches them all (weakly held: a disposed model's are let go)
let registry = [];
const register = (m) => registry.push(new WeakRef(m));
const eachMaterial = (fn) => {
  registry = registry.filter((r) => {
    const m = r.deref();
    if (m) fn(m);
    return !!m;
  });
};

const near = (a, b) => Math.abs(a - b) < 1e-6;
// move a material from one set of values to the other, leaving what a model has changed since
function applyValues(m, on) {
  const C = m.userData.pbrC;
  const R = m.userData.pbrR;
  if (!C || !R) return;
  const [from, to] = on ? [C, R] : [R, C];
  if (m.color.getHex() === from.hex) m.color.setHex(to.hex);
  if (near(m.metalness, from.metalness)) m.metalness = to.metalness;
  if (near(m.roughness, from.roughness)) m.roughness = to.roughness;
  if (near(m.envMapIntensity, from.env)) m.envMapIntensity = to.env;
  const flat = on ? false : C.flat;
  if (m.flatShading !== flat) {
    m.flatShading = flat;
    m.needsUpdate = true;
  }
}

function standardise(m) {
  const hasMap = !!(m.map || m.roughnessMap || m.metalnessMap);
  const sorted = pbrFor({
    hex: m.color.getHex(),
    metalness: m.metalness,
    roughness: m.roughness,
    transparent: m.transparent || m.transmission > 0, // (MeshPhysicalMaterial glass: see-through without being transparent)
    emissive: m.emissive.getHex(),
    hasMap,
    vertexColors: m.vertexColors,
  });
  // (config.js MODULE.pbr: a module's own say on a family, e.g. satin rather than mirror anodising on its gears)
  // (config.js keepColours: a module whose colours are its design, a dark navy hub, keeps them; only the finish changes)
  if (MODULE.keepColours && sorted.family !== 'copper' && sorted.family !== 'brass' && sorted.family !== 'steel' && sorted.family !== 'aluminium' && sorted.family !== 'chrome') sorted.hex = m.color.getHex();
  const p = MODULE.pbr?.(sorted, m) ?? sorted;
  m.userData.pbr = p.family;
  m.userData.pbrC = { hex: m.color.getHex(), metalness: m.metalness, roughness: m.roughness, env: m.envMapIntensity, flat: m.flatShading };
  m.userData.pbrR = { hex: p.hex, metalness: p.metalness, roughness: p.roughness, env: m.envMapIntensity * p.envMapIntensity };
  register(m);
  if (mode.materials) applyValues(m, true);
}

// realistic or classic materials (and lights), with or without the surface detail and the contact shading
export function setRealism({ materials, detail: withDetail, ao = mode.ao }) {
  const wasMaterials = mode.materials;
  const wasKey = programKey();
  mode.materials = !!materials;
  mode.detail = !!withDetail;
  mode.ao = !!ao;
  Object.assign(LIGHTS, LIGHT_SETS[mode.materials ? 'realistic' : 'classic']);
  const relight = wasMaterials !== mode.materials;
  const recompile = wasKey !== programKey();
  if (!relight && !recompile) return;
  eachMaterial((m) => {
    if (relight) applyValues(m, mode.materials);
    if (recompile) m.needsUpdate = true;
  });
}

let installed = false;
export function installPbr() {
  if (installed) return;
  installed = true;
  const P = THREE.MeshStandardMaterial.prototype;
  const setValues = THREE.Material.prototype.setValues;
  P.setValues = function (values) {
    setValues.call(this, values);
    if (values && !this.userData.pbr) standardise(this); // (the constructor's call; never again for this material)
  };
  const copy = P.copy;
  P.copy = function (source) {
    copy.call(this, source);
    if (this.userData.pbrC) register(this); // (a clone: its values, and both sets, came with userData)
    return this;
  };
  P.onBeforeCompile = addSurfaceDetail;
  // (a material with its own onBeforeCompile keeps it in its key, as Three's default key does: else it would share a
  // compiled shader with a plain material of the same settings)
  P.customProgramCacheKey = function () {
    return this.onBeforeCompile === addSurfaceDetail ? programKey() : `${programKey()}|${this.onBeforeCompile.toString()}`;
  };
}

installPbr();
onPrefs((p) => setRealism({ materials: p.materials === 'realistic', detail: p.detail === 'on', ao: p.ao === 'on' }));
