/* ---------- Mesh Rework: the whole kit from one import ----------
   `import './graphics/auto.js';` as the FIRST line of the module's entry file. It
   - patches MeshStandardMaterial (pbr.js) before any of the module's materials are made;
   - finds the module's scene by itself: the first scene drawn to the screen that has a light in it (or the one
     config.js MODULE.attach(scene) picks), through Scene.onBeforeRender, which three calls just before it gathers the
     lights and draws the shadow maps. It then sorts that scene's lights (graphics.js findLights: the strongest
     directional is the key) and runs graphics.frame there every frame. Nothing else in the module has to change.
   - puts the GRAPHICS menu on the entry page (menu.js), in config.js MODULE.menuCorner.
   The settings are applied just after the frame they were found in (never inside a draw: making the reflection map
   draws too), so the very first frame is the module as built. */
import * as THREE from 'three';
import './pbr.js';
import { createGraphics, findLights } from './graphics.js';
import { mountGraphicsMenu } from './menu.js';
import { MODULE } from './config.js';

let graphics = null;
const proto = THREE.Scene.prototype;
const before = proto.onBeforeRender;
proto.onBeforeRender = function (renderer, scene, camera, target) {
  before.call(this, renderer, scene, camera, target);
  if (graphics) {
    if (this === graphics.scene) graphics.frame(performance.now() / 1000, camera);
    return;
  }
  // (a scene drawn before its lights are added gets looked at again, for its first couple of seconds)
  if (target || (this.userData.gfxChecks = (this.userData.gfxChecks ?? 0) + 1) > 120) return;
  const lights = findLights(this);
  const lit = !!(lights.key || lights.fills.length || lights.others.length);
  if (MODULE.attach ? !MODULE.attach(this) : !lit) return;
  graphics = createGraphics({ renderer, scene: this, camera, ...lights, autoLights: true, deferApply: true });
};

const mount = () => mountGraphicsMenu({ corner: MODULE.menuCorner ?? 'top-right' });
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
}
