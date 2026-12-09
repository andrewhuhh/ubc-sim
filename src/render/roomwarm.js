// Warms the dressing room (render/dressroom.js) while the game loads, so the first portrait in Nearby and the first
// live thumbnail in the inventory or parcels don't stall a frame: the programs those shots draw with are compiled in
// the background where the browser can, against the target the dressing room renders into. The warm-up objects are
// never disposed, so their programs stay: a shot disposes its material afterwards, and three deletes a program with
// its last material.
import * as THREE from 'three';
import { stage, draw, LightRig, LIGHTS } from './dressroom.js';
import { crumbFlag } from '../core/bootcrumb.js';

/** makes: functions returning a Thumbs job's { object }. Resolves once their programs are linked. */
export async function warmRoom(makes) {
  const { renderer, target } = stage(288, 288), scene = new THREE.Scene(), rig = new LightRig();
  scene.add(rig.group);
  for (const make of makes) {
    try {
      const shot = make();
      if (shot?.object) scene.add(shot.object);
    } catch {}
  }
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  const done = renderer.compileAsync(scene, new THREE.PerspectiveCamera(24, 1, 0.01, 50));
  renderer.setRenderTarget(was);
  draw(Object.assign(document.createElement('canvas'), { width: 1, height: 1 }), new THREE.Scene(), new THREE.PerspectiveCamera(), LIGHTS.studio);
  await done;
  crumbFlag('R');
}
