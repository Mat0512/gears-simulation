// the Mesh Rework kit finds a module's lights by itself (graphics.js findLights, used by auto.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { findLights } from '../../js/graphics/graphics.js';

test('the strongest directional light is the key; ambient and hemisphere are fills; the rest are others', () => {
  const scene = new THREE.Scene();
  const amb = new THREE.AmbientLight(0xffffff, 0.4);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  const weak = new THREE.DirectionalLight(0x8899ff, 0.3);
  const strong = new THREE.DirectionalLight(0xffffff, 1.2);
  const lamp = new THREE.PointLight(0xffaa44, 2, 5);
  const group = new THREE.Group();
  group.add(lamp);
  scene.add(amb, hemi, weak, strong, group);
  const l = findLights(scene);
  assert.equal(l.key, strong);
  assert.deepEqual(new Set(l.fills), new Set([amb, hemi]));
  assert.deepEqual(new Set(l.others), new Set([weak, lamp]));
});

test('a scene lit only by a point light (a sun in space) has no key', () => {
  const scene = new THREE.Scene();
  scene.add(new THREE.PointLight(0xffffff, 3, 100));
  assert.equal(findLights(scene).key, null);
});
