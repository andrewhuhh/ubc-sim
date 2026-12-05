// Warms the dressing room (render/dressroom.js) while the game loads, so the first portrait in Near me and the first
// live thumbnail in the inventory or parcels don't stall a frame: its context is made then, and the programs those
// shots draw with are compiled in the background where the browser can. The warm-up objects are never disposed, so
// their programs stay: a shot disposes its material afterwards, and three deletes a program with its last material.
import * as THREE from 'three';
import { draw, LightRig, LIGHTS } from './dressroom.js';

/** The dressing room's renderer, made by an empty draw, which hands it over through the scene's onBeforeRender. */
function roomRenderer() {
  let renderer = null;
  const scene = new THREE.Scene();
  scene.onBeforeRender = (r) => { renderer = r; };
  draw(Object.assign(document.createElement('canvas'), { width: 1, height: 1 }), scene, new THREE.PerspectiveCamera(), LIGHTS.studio);
  return renderer;
}

/** makes: functions returning a Thumbs job's { object }. Resolves once their programs are linked. */
export async function warmRoom(makes) {
  const renderer = roomRenderer(), scene = new THREE.Scene(), rig = new LightRig();
  scene.add(rig.group);
  for (const make of makes) {
    try {
      const shot = make();
      if (shot?.object) scene.add(shot.object);
    } catch {}
  }
  if (renderer) await renderer.compileAsync(scene, new THREE.PerspectiveCamera(24, 1, 0.01, 50));
}
