// The Closet's poses with the phone open (player/held.js, ctx.posing): closetpose=<held|posed>[.<outfit piece id>].
// One avatar per pose on the phone camera's pose list, each holding the phone through the real Held, then given the
// pose the way main.js queues it. `held` leaves the holding arm on (ctx.posing false: what the Closet drew before);
// `posed` is the Closet as it is (ctx.posing true). stats: each pose's grip weight and whether the phone prop shows.
import * as THREE from 'three';
import { Avatar } from '../src/player/avatar.js';
import { DEFAULT_LOOK } from '../src/player/look.js';
import { Held } from '../src/player/held.js';
import { POSES, GAIT } from '../src/player/posedata.js';
import { LIGHTS, LightRig, draw } from '../src/render/dressroom.js';

export async function closetPoseShot(spec, SIZE, stage) {
  const [mode, ...fit] = String(spec || 'posed').split('.'), posing = mode !== 'held', ids = Object.keys(POSES), w = SIZE, h = Math.round(SIZE * 1.5);
  const out = Object.assign(document.createElement('canvas'), { width: w * ids.length, height: h, className: 'shot wide' });
  Object.assign(out.style, { width: '100vw', height: 'auto', background: '#f4efe2' });
  stage.append(out);
  const scene = new THREE.Scene(), rig = new LightRig();
  rig.set(LIGHTS.day);
  rig.aim(0.9);
  scene.add(rig.group);
  const cam = new THREE.PerspectiveCamera(24, w / h, 0.05, 50), piece = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = out.getContext('2d');
  cam.position.set(1.5, 1.35, 4.6);
  cam.lookAt(0, 0.98, 0);
  cam.updateMatrixWorld(true);
  const stats = {};
  for (const [i, id] of ids.entries()) {
    const av = new Avatar({ ...DEFAULT_LOOK, name: 'Me', ...(fit.length ? { fit: { outfit: [fit.join('.')] } } : {}) });
    av.tag.visible = false;
    av.blink = false;
    const root = document.createElement('div');
    const held = new Held({ avatar: av, player: {}, lock() {}, release() {}, blocked: () => false, posing: () => posing });
    held.register({ id: 'phone', prop: 'phone', pose: 'phone', taps: true, free: true, root });
    held.open('phone');
    held.flat = false;
    const G = GAIT[id];
    for (let k = 0; k < 90; k++) {
      if (id === 'wave' && k === 60) av.wave();
      held.update(1 / 60);
      av.animate(1 / 60, G[0], G[1], { stance: G[2] || null });
    }
    scene.add(av.root);
    av.root.updateMatrixWorld(true);
    await draw(piece, scene, cam, LIGHTS.day);
    g.fillStyle = '#f4efe2';
    g.fillRect(i * w, 0, w, h);
    g.drawImage(piece, i * w, 0);
    g.fillStyle = '#18181c';
    g.font = '600 ' + Math.round(w / 9) + 'px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(POSES[id], i * w + w / 2, w / 5);
    stats[id] = [+held.grip.toFixed(2), av.prop?.visible ? 1 : 0];
    scene.remove(av.root);
    held.close();
    av.mesh.geometry.dispose();
    av.pack?.geometry.dispose();
    av.mesh.material.dispose();
    av.skeleton.dispose();
  }
  return stats;
}
