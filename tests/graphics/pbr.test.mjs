// the Mesh Rework (ported from PneumaVR; kit: stem-modules/_mesh-rework-kit): every MeshStandardMaterial gets physically plausible values from one set of rules
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { pbrFor } from '../../js/graphics/pbrRules.js';
import { installPbr, setRealism } from '../../js/graphics/pbr.js';

const hsl = (hex) => new THREE.Color().setHex(hex).getHSL({}, THREE.SRGBColorSpace);
const hueGap = (a, b) => {
  const d = Math.abs(hsl(a).h - hsl(b).h);
  return Math.min(d, 1 - d);
};

test('bare metals are fully metallic with believable colours and finishes', () => {
  const chrome = pbrFor({ hex: 0xf0f3f6, metalness: 1, roughness: 0.1 });
  const steel = pbrFor({ hex: 0x9ea7b1, metalness: 0.85, roughness: 0.28 });
  const alu = pbrFor({ hex: 0xc6cdd5, metalness: 0.75, roughness: 0.32 });
  const brass = pbrFor({ hex: 0xc9a14a, metalness: 0.85, roughness: 0.32 });
  assert.deepEqual([chrome.family, steel.family, alu.family, brass.family], ['chrome', 'steel', 'aluminium', 'brass']);
  for (const m of [chrome, steel, alu, brass]) assert.equal(m.metalness, 1);
  assert.ok(chrome.roughness < 0.14 && steel.roughness > chrome.roughness);
});

test('bare metals reflect their surroundings more strongly (they have no colour of their own to show otherwise)', () => {
  assert.ok(pbrFor({ hex: 0xc4cbd3, metalness: 0.6, roughness: 0.4 }).envMapIntensity > 1.3);
  assert.equal(pbrFor({ hex: 0xc8262d, metalness: 0.2, roughness: 0.45 }).envMapIntensity, 1);
});

test('paint and plastic are not metal, and keep their hue (red, green and amber carry meaning)', () => {
  for (const [hex, metalness, roughness] of [[0xc8262d, 0.2, 0.45], [0x2f9e5b, 0.2, 0.5], [0xf2c230, 0.1, 0.5], [0x1f66cc, 0.15, 0.42], [0xe8771e, 0, 0.5]]) {
    const m = pbrFor({ hex, metalness, roughness });
    assert.equal(m.metalness, 0, hex.toString(16));
    assert.ok(hueGap(hex, m.hex) < 0.02, `${hex.toString(16)} → ${m.hex.toString(16)}`);
    assert.ok(m.roughness >= 0.3 && m.roughness <= 0.65, `roughness ${m.roughness}`);
  }
});

test('blacks and whites stay inside the range real surfaces have', () => {
  const rubber = pbrFor({ hex: 0x000000, metalness: 0, roughness: 0.9 });
  const white = pbrFor({ hex: 0xffffff, metalness: 0, roughness: 0.45 });
  assert.equal(rubber.family, 'rubber');
  assert.ok(hsl(rubber.hex).l >= 0.08, 'black is not pure black');
  assert.ok(hsl(white.hex).l <= 0.87, 'white is not pure white');
});

test('matte browns are fibre (wood, cardboard), matte greys are mineral (concrete)', () => {
  assert.equal(pbrFor({ hex: 0xc79a62, metalness: 0, roughness: 0.85 }).family, 'fibre');
  assert.equal(pbrFor({ hex: 0x8f949a, metalness: 0, roughness: 0.9 }).family, 'mineral');
});

test('lit parts, textured parts and glass keep their look', () => {
  const lit = pbrFor({ hex: 0x2fae63, metalness: 0.2, roughness: 0.4, emissive: 0x2fae63 });
  assert.deepEqual([lit.family, lit.hex, lit.metalness, lit.roughness], ['lit', 0x2fae63, 0.2, 0.4]);
  const tex = pbrFor({ hex: 0xffffff, metalness: 0.1, roughness: 0.6, hasMap: true });
  assert.deepEqual([tex.family, tex.hex, tex.metalness, tex.roughness], ['textured', 0xffffff, 0.1, 0.6]);
  const glass = pbrFor({ hex: 0xd8ecff, metalness: 0.6, roughness: 0.5, transparent: true });
  assert.equal(glass.family, 'clear');
  assert.equal(glass.hex, 0xd8ecff);
  assert.equal(glass.metalness, 0);
  assert.ok(glass.roughness <= 0.2);
});

test('installed: every new MeshStandardMaterial is standardised once; clones and later edits are left alone', () => {
  installPbr();
  const m = new THREE.MeshStandardMaterial({ color: 0xc8262d, metalness: 0.2, roughness: 0.45 });
  assert.equal(m.userData.pbr, 'paint');
  assert.equal(m.metalness, 0);
  const c = m.clone();
  assert.equal(c.userData.pbr, 'paint');
  assert.equal(c.color.getHex(), m.color.getHex());
  m.setValues({ roughness: 0.9 });
  assert.equal(m.roughness, 0.9);
  m.color.setHex(0x123456);
  assert.equal(m.color.getHex(), 0x123456);
  assert.equal(typeof m.onBeforeCompile, 'function');
});

test('a dark grey "metal" (painted steel frames) becomes a dark powder coat, not a near-black mirror', () => {
  const m = pbrFor({ hex: 0x4a4f56, metalness: 0.6, roughness: 0.45 });
  assert.equal(m.family, 'powderCoat');
  assert.equal(m.metalness, 0);
  assert.ok(hsl(m.hex).l >= 0.2);
});

test('the Materials option switches live between realistic and classic, and back', () => {
  installPbr();
  setRealism({ materials: true, detail: true });
  const m = new THREE.MeshStandardMaterial({ color: 0xc8262d, metalness: 0.2, roughness: 0.45, flatShading: true });
  const c = m.clone();
  const real = [m.color.getHex(), m.metalness, m.roughness, m.flatShading];
  setRealism({ materials: false, detail: false });
  assert.deepEqual([m.color.getHex(), m.metalness, m.roughness, m.flatShading], [0xc8262d, 0.2, 0.45, true]);
  assert.deepEqual([c.color.getHex(), c.metalness], [0xc8262d, 0.2], 'a clone follows too');
  setRealism({ materials: true, detail: true });
  assert.deepEqual([m.color.getHex(), m.metalness, m.roughness, m.flatShading], real);
});

test('a colour a model set itself (a lamp lit, a glow) is not overwritten by the switch', () => {
  installPbr();
  setRealism({ materials: true, detail: true });
  const m = new THREE.MeshStandardMaterial({ color: 0x2f9e5b, metalness: 0.2, roughness: 0.5 });
  m.color.setHex(0x00ff00);
  setRealism({ materials: false, detail: false });
  assert.equal(m.color.getHex(), 0x00ff00);
  setRealism({ materials: true, detail: true });
});

test('materials made while classic are classic, and turn realistic when switched', () => {
  installPbr();
  setRealism({ materials: false, detail: false });
  const m = new THREE.MeshStandardMaterial({ color: 0xc8262d, metalness: 0.2, roughness: 0.45 });
  assert.equal(m.metalness, 0.2);
  setRealism({ materials: true, detail: true });
  assert.equal(m.metalness, 0);
  assert.equal(m.userData.pbr, 'paint');
});

test('Contact shading adds its darkening to the shader (and changes the shader key, so it switches live)', () => {
  installPbr();
  const NL = String.fromCharCode(10);
  const fake = () => ({ uniforms: {}, vertexShader: ['#include <beginnormal_vertex>', '#include <begin_vertex>'].join(NL), fragmentShader: ['#include <metalnessmap_fragment>', '#include <normal_fragment_maps>', '#include <aomap_fragment>'].join(NL) });
  const m = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.6 });
  setRealism({ materials: true, detail: false, ao: true });
  const keyOn = m.customProgramCacheKey();
  const s1 = fake();
  m.onBeforeCompile(s1);
  assert.match(s1.fragmentShader, /pbrOcc/);
  assert.doesNotMatch(s1.fragmentShader, /uPbrDetail/);
  setRealism({ materials: true, detail: false, ao: false });
  const s2 = fake();
  m.onBeforeCompile(s2);
  assert.doesNotMatch(s2.fragmentShader, /pbrOcc/);
  assert.notEqual(m.customProgramCacheKey(), keyOn);
  setRealism({ materials: true, detail: true, ao: true });
});

test('a material with its own shader edit never shares a compiled shader with a plain one', () => {
  installPbr();
  const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 });
  const own = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 });
  own.onBeforeCompile = (s) => {
    s.fragmentShader = 'uniform float uGlow;\n' + s.fragmentShader;
  };
  assert.notEqual(own.customProgramCacheKey(), plain.customProgramCacheKey());
});

test('flat shading is off under realistic materials: facets read as cartoon', () => {
  installPbr();
  assert.equal(new THREE.MeshStandardMaterial({ color: 0x4f8a46, roughness: 0.85, flatShading: true }).flatShading, false);
});

test('a material made empty and filled in afterwards is standardised when it is first drawn', () => {
  installPbr();
  const m = new THREE.MeshStandardMaterial();
  m.color.setHex(0xc8262d);
  m.metalness = 0.2;
  m.roughness = 0.45;
  assert.equal(m.userData.pbr, undefined);
  m.onBeforeCompile({ uniforms: {}, vertexShader: '', fragmentShader: '' });
  assert.equal(m.userData.pbr, 'paint');
  assert.equal(m.metalness, 0);
});


test('a material made with its colour in the constructor (kit.js M) is sorted by that colour, not by white', () => {
  installPbr();
  setRealism({ materials: true, detail: true });
  const m = new THREE.MeshStandardMaterial({ roughness: 0.4, color: new THREE.Color(0xc8312f) });
  assert.equal(m.userData.pbr, 'plastic');
  assert.equal(m.userData.pbrC.hex, 0xc8312f);
});

test('physical glass (transmission, not transparent) is sorted as clear, not as a white surface', () => {
  installPbr();
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, roughness: 0.05 });
  assert.equal(m.userData.pbr, 'clear');
});

test('under classic materials nothing about a material changes: High draws the module as built', () => {
  installPbr();
  setRealism({ materials: false, detail: false, ao: false });
  const m = new THREE.MeshStandardMaterial({ color: 0x4a4f56, metalness: 0.6, roughness: 0.45, flatShading: true });
  assert.deepEqual([m.color.getHex(), m.metalness, m.roughness, m.flatShading, m.envMapIntensity], [0x4a4f56, 0.6, 0.45, true, 1]);
  const NL = String.fromCharCode(10);
  const s = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: ['#include <metalnessmap_fragment>', '#include <normal_fragment_maps>', '#include <aomap_fragment>'].join(NL) };
  const before = JSON.stringify(s);
  m.onBeforeCompile(s);
  assert.equal(JSON.stringify(s), before, 'the shader is untouched');
  setRealism({ materials: true, detail: true, ao: true });
});
