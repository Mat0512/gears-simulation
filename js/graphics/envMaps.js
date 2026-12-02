/* ---------- Mesh Rework: what the shiny surfaces reflect under realistic materials ----------
   (ported from PneumaVR's envMaps.js; the STEM modules have one place each, so one map: a neutral studio, Three's
   RoomEnvironment: a grey room with bright soft panels, which reads right both in a VR room and in passthrough)
   Made once into a prefiltered map (PMREM), at the first switch to realistic materials. Classic materials keep whatever
   environment the module set itself (often none). */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

let studio = null;
/** The prefiltered studio map, made once. */
export function envMap(renderer) {
  if (studio) return studio;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  studio = pmrem.fromScene(room, 0.04).texture;
  pmrem.dispose();
  room.dispose?.();
  return studio;
}

/** The studio map if it has been made, else null. */
export const studioIfMade = () => studio;
