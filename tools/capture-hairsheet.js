// Hair styles as a contact sheet: hairsheet=<ids,comma separated>[!<presets>][@<views>][~<cols>].
// A cell per style: one tile per preset and view, the head alone under the dressing room's day rig, with the style's
// name and its triangle count (the avatar's triangles less a bald one's). presets: digits into PRESETS (default 0);
// views: letters f (front), q (three-quarter), s (side), b (back) (default fqb); cols: cells per row (default 1).
// stats: triangles per style.
import * as THREE from 'three';
import { Avatar } from '../src/player/avatar.js';
import { DEFAULT_LOOK } from '../src/player/look.js';
import { LIGHTS, LightRig, draw } from '../src/render/dressroom.js';

const HY = 1.68;
const PRESETS = [
  { skin: '#e0b48f', hairColor: '#2b1d14', build: 'broad' },
  { skin: '#f3d2b8', hairColor: '#d9b46c', build: 'slim' },
  { skin: '#6e4a2f', hairColor: '#1b1410', build: 'slim' },
  { skin: '#9c6a45', hairColor: '#5a3a22', build: 'broad' },
  { skin: '#c48d64', hairColor: '#b5452a', build: 'slim' },
];
const VIEW = { f: [0, 0.05], q: [0.85, 0.22], s: [1.57, 0.05], b: [3.14, 0.12] };

export async function hairSheet(spec, SIZE, stage, names = {}) {
  const m = /^([^!@~]*)(?:!(\d+))?(?:@([a-z]+))?(?:~(\d+))?$/.exec(String(spec));
  const ids = m[1].split(',').filter(Boolean), presets = [...(m[2] || '0')].map(Number), views = [...(m[3] || 'fqb')], cols = Number(m[4] || 1);
  const w = SIZE, h = Math.round(SIZE * 1.25), label = Math.round(SIZE * 0.2), per = presets.length * views.length, cw = per * w + Math.round(SIZE * 0.12), ch = h + label;
  const rows = Math.ceil(ids.length / cols);
  const out = Object.assign(document.createElement('canvas'), { width: cols * cw, height: rows * ch, className: 'shot wide' });
  Object.assign(out.style, { width: '100vw', height: 'auto', background: '#f4efe2' });
  stage.append(out);
  const scene = new THREE.Scene(), rig = new LightRig();
  rig.set(LIGHTS.day);
  rig.aim(0.9);
  scene.add(rig.group);
  const cam = new THREE.PerspectiveCamera(20, w / h, 0.05, 50), piece = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = out.getContext('2d');
  g.fillStyle = '#f4efe2';
  g.fillRect(0, 0, out.width, out.height);
  const make = (hair, p) => {
    const av = new Avatar({ ...DEFAULT_LOOK, name: 'Me', top: 'tee', ...PRESETS[p % PRESETS.length], hair });
    av.tag.visible = false;
    av.blink = false;
    for (let k = 0; k < 30; k++) av.animate(1 / 60, 'idle', 0);
    av.head.rotation.set(0, 0, 0);
    return av;
  };
  const drop = (av) => { av.mesh.geometry.dispose(); av.pack?.geometry.dispose(); av.mesh.material.dispose(); av.skeleton.dispose(); };
  const bald = make('none', 0), base = bald.mesh.geometry.index.count / 3, tris = {};
  drop(bald);
  for (const [i, id] of ids.entries()) {
    const x0 = (i % cols) * cw, y0 = Math.floor(i / cols) * ch;
    for (const [pi, p] of presets.entries()) {
      const av = make(id, cols > 1 && presets.length === 1 ? i : p);
      tris[id] = av.mesh.geometry.index.count / 3 - base;
      scene.add(av.root);
      av.root.updateMatrixWorld(true);
      for (const [vi, v] of views.entries()) {
        const [yaw, up] = VIEW[v], dist = 2.05;
        cam.position.set(Math.sin(yaw) * dist, HY - 0.03 + up * dist, Math.cos(yaw) * dist);
        cam.lookAt(0, HY - 0.03, 0);
        cam.updateMatrixWorld(true);
        await draw(piece, scene, cam, LIGHTS.day);
        g.fillStyle = '#f4efe2';
        g.fillRect(x0 + (pi * views.length + vi) * w, y0, w, h);
        g.drawImage(piece, x0 + (pi * views.length + vi) * w, y0);
      }
      scene.remove(av.root);
      drop(av);
    }
    g.fillStyle = '#18181c';
    g.font = '700 ' + Math.round(SIZE * 0.115) + 'px system-ui, sans-serif';
    g.fillText(names[id]?.name || id, x0 + SIZE * 0.06, y0 + h + label * 0.55);
    const nw = g.measureText(names[id]?.name || id).width;
    g.font = '500 ' + Math.round(SIZE * 0.095) + 'px system-ui, sans-serif';
    g.fillStyle = names[id]?.fresh ? '#0055b7' : '#6b6558';
    g.fillText((names[id] ? (names[id].fresh ? 'new' : 'rework') + ' · ' : '') + tris[id] + ' tris', x0 + SIZE * 0.06 + nw + SIZE * 0.08, y0 + h + label * 0.55);
  }
  return tris;
}
