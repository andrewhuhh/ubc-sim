// What hair costs in memory: hairmem=<ids,comma separated>. Builds a bald avatar and one per style and reads the
// bytes of every vertex attribute and index the body mesh and pack hold (the buffers the renderer uploads; the page
// keeps a second copy on the CPU side). Then a crowd of 20 avatars cycling through the styles, drawn in one frame.
// stats: hairKB per style (the avatar's bytes less the bald one's), baldKB, and the crowd's total KB, hair KB,
// triangles and the renderer's geometry count after the draw.
import * as THREE from 'three';
import { Avatar } from '../src/player/avatar.js';
import { DEFAULT_LOOK } from '../src/player/look.js';
import { LIGHTS, LightRig, draw } from '../src/render/dressroom.js';

const SKIN = ['#e0b48f', '#f3d2b8', '#6e4a2f', '#9c6a45', '#c48d64'], HAIRS = ['#2b1d14', '#d9b46c', '#1b1410', '#5a3a22', '#b5452a'];
const bytes = (av) => [av.mesh.geometry, av.pack?.geometry].filter(Boolean).reduce((s, g) => s + Object.values(g.attributes).reduce((t, a) => t + a.array.byteLength, g.index ? g.index.array.byteLength : 0), 0);
const drop = (av) => { av.mesh.geometry.dispose(); av.pack?.geometry.dispose(); av.mesh.material.dispose(); av.skeleton.dispose(); };

export async function hairMem(spec, SIZE, stage) {
  const ids = String(spec).split(',').filter(Boolean), N = 20;
  const out = Object.assign(document.createElement('canvas'), { width: SIZE * 4, height: SIZE, className: 'shot wide' });
  Object.assign(out.style, { width: '100vw', height: 'auto', background: '#f4efe2' });
  stage.append(out);
  const make = (hair, i = 0) => {
    const av = new Avatar({ ...DEFAULT_LOOK, name: 'P' + i, top: 'tee', skin: SKIN[i % 5], hairColor: HAIRS[i % 5], hair });
    av.tag.visible = false;
    av.blink = false;
    av.animate(1 / 60, 'idle', 0);
    return av;
  };
  const bald = make('none'), base = bytes(bald), hairKB = {};
  drop(bald);
  for (const id of ids) { const av = make(id); hairKB[id] = +((bytes(av) - base) / 1024).toFixed(1); drop(av); }
  const scene = new THREE.Scene(), rig = new LightRig(), crowd = [];
  rig.set(LIGHTS.day);
  rig.aim(0.9);
  scene.add(rig.group);
  let total = 0, tris = 0;
  for (let i = 0; i < N; i++) {
    const av = make(ids[i % ids.length], i);
    av.root.position.set((i % 10 - 4.5) * 0.62, 0, i < 10 ? 0 : -1.1);
    scene.add(av.root);
    crowd.push(av);
    total += bytes(av);
    tris += av.mesh.geometry.index.count / 3;
  }
  scene.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera(24, 4, 0.05, 80);
  cam.position.set(0, 2.2, 9.5);
  cam.lookAt(0, 1.2, -0.3);
  cam.updateMatrixWorld(true);
  await draw(out, scene, cam, LIGHTS.day);
  const stats = { hairKB, baldKB: +(base / 1024).toFixed(1), crowd: { players: N, totalKB: Math.round(total / 1024), hairKB: Math.round((total - N * base) / 1024), tris } };
  crowd.forEach(drop);
  return stats;
}
