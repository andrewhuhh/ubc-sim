// The phone camera's portrait framing (player/drone.js Drone.portrait): portrait=<outfit piece id|none>[@<heading deg>].
// Three views of one avatar on an empty floor under the dressing room's day rig, each through the real Drone: where
// the camera opens (the play camera's Close view, the starting lens), the portrait framing, and the portrait framing
// with a wall 1.5 m in front of the avatar (a stand-in rig.blocked). stats: each view's distance to the head (m),
// lens (deg) and where the head centre lands in the frame (0 to 1 across and down).
import * as THREE from 'three';
import { Avatar } from '../src/player/avatar.js';
import { DEFAULT_LOOK } from '../src/player/look.js';
import { Drone, PORTRAIT } from '../src/player/drone.js';
import { LIGHTS, LightRig, draw } from '../src/render/dressroom.js';

export async function portraitShot(spec, SIZE, stage) {
  const [fit, deg = '0'] = String(spec || 'none').split('@'), heading = (Number(deg) * Math.PI) / 180, w = SIZE, h = SIZE;
  const out = Object.assign(document.createElement('canvas'), { width: w * 3, height: h, className: 'shot wide' });
  Object.assign(out.style, { width: 'min(100vw, 300vh)', height: 'auto', background: 'linear-gradient(#cfe6f5, #f4efe2)' });
  stage.append(out);
  const av = new Avatar({ ...DEFAULT_LOOK, name: 'Me', ...(fit !== 'none' ? { fit: { outfit: [fit] } } : {}) });
  av.tag.visible = false;
  for (let k = 0; k < 72; k++) av.animate(1 / 60, 'idle', 0);
  av.root.rotation.y = heading;
  const scene = new THREE.Scene(), rig = new LightRig(), grid = new THREE.GridHelper(40, 40, '#6d7760', '#7f8a70');
  rig.set(LIGHTS.day);
  rig.aim(heading + 0.9);
  scene.add(rig.group, grid, av.root, new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2).translate(0, -0.002, 0), new THREE.MeshStandardMaterial({ color: '#9aa58a', roughness: 1 })));
  const P = { pos: new THREE.Vector3(), heading }, wall = { on: false };
  const drone = new Drone({ player: P, rig: () => ({ blocked: (a, b) => (wall.on ? Math.min(1, 1.5 / a.distanceTo(b)) : 1), ground: () => 0 }) });
  const cam = new THREE.PerspectiveCamera(90, w / h, 0.05, 200), piece = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = out.getContext('2d');
  cam.position.set(Math.sin(heading + Math.PI - 0.13) * 4.2, 2, Math.cos(heading + Math.PI - 0.13) * 4.2);
  cam.lookAt(0, 1.3, 0);
  drone.start(cam);
  const head = new THREE.Vector3(), stats = {};
  for (const [i, view] of ['start', 'portrait', 'wall'].entries()) {
    wall.on = view === 'wall';
    if (i) drone.portrait();
    drone.aim(cam);
    cam.updateMatrixWorld(true);
    await draw(piece, scene, cam, LIGHTS.day);
    g.drawImage(piece, i * w, 0);
    head.set(0, 1.68, 0).project(cam);
    stats[view] = { dist: +cam.position.distanceTo(head.set(0, PORTRAIT.eye, 0)).toFixed(2), fov: +cam.fov.toFixed(1), head: [+((head.set(0, 1.68, 0).project(cam).x + 1) / 2).toFixed(2), +((1 - head.y) / 2).toFixed(2)] };
  }
  return stats;
}
