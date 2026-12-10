// The avatar's face (player/facedata.js, the face bones in player/avatar.js): face=<outfit piece id|none>.
// Eight head shots of one avatar under the dressing room's day rig, each driven through animate() the way play drives
// it: at rest, mid-blink, waving, cheering, the Hero and Cross stances, falling, and dozing while away. stats: each
// tile's face values, and the body mesh's triangles, vertices, bytes and bone count.
import * as THREE from 'three';
import { Avatar } from '../src/player/avatar.js';
import { DEFAULT_LOOK } from '../src/player/look.js';
import { BLINK } from '../src/player/facedata.js';
import { LIGHTS, LightRig, draw } from '../src/render/dressroom.js';

const TILES = [
  ['rest', (av) => av.animate(1 / 60, 'idle', 0)],
  ['blink', (av) => { av.blinkT = BLINK.every[0] - 1 / 120; av.animate(1 / 60, 'idle', 0); }],
  ['wave', (av) => { av.wave(); for (let k = 0; k < 40; k++) av.animate(1 / 60, 'idle', 0); }],
  ['cheer', (av) => { av.cheer(); for (let k = 0; k < 30; k++) av.animate(1 / 60, 'idle', 0); }],
  ['hero', (av) => { for (let k = 0; k < 60; k++) av.animate(1 / 60, 'idle', 0, { stance: 'hero' }); }],
  ['crossed', (av) => { for (let k = 0; k < 60; k++) av.animate(1 / 60, 'stance', 0, { stance: 'crossed' }); }],
  ['fall', (av) => { for (let k = 0; k < 60; k++) av.animate(1 / 60, 'air', 0, { vy: -22 }); }],
  ['doze', (av) => { for (let k = 0; k < 120; k++) av.animate(1 / 60, 'idle', 0, { doze: true }); }],
];

export async function faceShot(spec, SIZE, stage) {
  const fit = String(spec || 'none'), w = SIZE, h = SIZE, cols = 4;
  const out = Object.assign(document.createElement('canvas'), { width: w * cols, height: h * 2, className: 'shot wide' });
  Object.assign(out.style, { width: 'min(100vw, 200vh)', height: 'auto', background: '#f4efe2' });
  stage.append(out);
  const scene = new THREE.Scene(), rig = new LightRig();
  rig.set(LIGHTS.day);
  rig.aim(0.9);
  scene.add(rig.group);
  const cam = new THREE.PerspectiveCamera(22, w / h, 0.05, 50), piece = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = out.getContext('2d');
  const head = new THREE.Vector3(), stats = {};
  for (const [i, [id, drive]] of TILES.entries()) {
    const av = new Avatar({ ...DEFAULT_LOOK, name: 'Me', ...(fit !== 'none' ? { fit: { outfit: [fit] } } : {}) });
    av.tag.visible = false;
    av.blink = id === 'blink';
    for (let k = 0; k < 30; k++) av.animate(1 / 60, 'idle', 0);
    drive(av);
    scene.add(av.root);
    av.root.updateMatrixWorld(true);
    av.head.getWorldPosition(head);
    head.y += 0.1;
    cam.position.set(head.x + 0.45, head.y + 0.05, head.z + 1.5);
    cam.lookAt(head);
    cam.updateMatrixWorld(true);
    await draw(piece, scene, cam, LIGHTS.day);
    g.fillStyle = '#f4efe2';
    g.fillRect((i % cols) * w, Math.floor(i / cols) * h, w, h);
    g.drawImage(piece, (i % cols) * w, Math.floor(i / cols) * h);
    const f = av.face, geo = av.mesh.geometry;
    stats[id] = [+f.smile.toFixed(2), +f.up.toFixed(2), +f.tilt.toFixed(2), f.shut];
    if (!i) stats.mesh = { tris: geo.index.count / 3, verts: geo.attributes.position.count, kb: Math.round((Object.values(geo.attributes).reduce((s, a) => s + a.array.byteLength, geo.index.array.byteLength)) / 1024), bones: av.skeleton.bones.length };
    scene.remove(av.root);
    av.mesh.geometry.dispose();
    av.pack?.geometry.dispose();
    av.mesh.material.dispose();
    av.skeleton.dispose();
  }
  return stats;
}
