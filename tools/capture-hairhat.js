// Every hair style under every piece of headwear (player/hairdata.js HAIR x HEADWEAR): hairhat=<grid|<hair>.<headwear key>>.
// `grid` is the contact sheet: a row per style, a column per headwear key, each cell the head from the front and from
// three-quarter above. A pair draws that one cell large. An optional @<hair>.<key> outlines a cell on the grid.
// stats: styles, headwear keys, and the pieces worn for each key.
import * as THREE from 'three';
import { Avatar } from '../src/player/avatar.js';
import { DEFAULT_LOOK } from '../src/player/look.js';
import { HAIR, HEADWEAR, HEAD_Y } from '../src/player/hairdata.js';
import { CATALOG } from '../src/player/cosmeticdata.js';
import { LIGHTS, LightRig, draw } from '../src/render/dressroom.js';

/** The look that wears a headwear key: a head-slot piece of that base, a legendary that brings the extra, or the look's own hat. */
export function wearing(key) {
  if (key.startsWith('hat:')) return { hat: key.slice(4) };
  if (key.startsWith('extra:')) {
    const p = CATALOG.find((q) => q.slot === 'outfit' && (q.parts.extra || []).includes(key.slice(6)));
    return p && { fit: { outfit: [p.id] } };
  }
  const p = CATALOG.find((q) => q.slot === 'head' && q.base === key && q.pattern === 'stripe') || CATALOG.find((q) => q.slot === 'head' && q.base === key);
  return p && { fit: { head: [p.id] } };
}

const VIEWS = [[0, 0.06, 1.7], [1.05, 0.62, 1.25]];

export async function hairHatShot(spec, SIZE, stage) {
  const [what, mark = ''] = String(spec || 'grid').split('@'), one = !/^grid[12]?$/.test(what) && what.split(/\.(.*)/s);
  const half = /^grid[12]$/.test(what) ? Number(what[4]) : 0, every = Object.keys(HAIR).filter((h) => h !== 'none'), mid = Math.ceil(every.length / 2);
  const hairs = one && !half ? [one[0]] : half === 1 ? every.slice(0, mid) : half === 2 ? every.slice(mid) : every, keys = one && !half ? [one[1]] : Object.keys(HEADWEAR);
  const w = SIZE, h = SIZE, pad = one && !half ? 0 : Math.round(SIZE * 0.22), cw = w * 2, left = one ? 0 : Math.round(SIZE * 0.7);
  const out = Object.assign(document.createElement('canvas'), { width: left + cw * keys.length, height: pad + h * hairs.length, className: 'shot wide' });
  Object.assign(out.style, { width: '100vw', height: 'auto', background: '#f4efe2' });
  stage.append(out);
  const scene = new THREE.Scene(), rig = new LightRig();
  rig.set(LIGHTS.day);
  rig.aim(0.9);
  scene.add(rig.group);
  const cam = new THREE.PerspectiveCamera(20, w / h, 0.05, 50), piece = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = out.getContext('2d');
  g.fillStyle = '#f4efe2';
  g.fillRect(0, 0, out.width, out.height);
  g.fillStyle = '#18181c';
  g.font = '600 ' + Math.round(SIZE * 0.11) + 'px system-ui, sans-serif';
  const worn = {};
  if (!one) {
    g.textAlign = 'center';
    keys.forEach((k, c) => g.fillText(k + (HEADWEAR[k].open ? ' (open)' : ''), left + c * cw + cw / 2, pad * 0.65));
    g.textAlign = 'left';
    hairs.forEach((id, r) => g.fillText(HAIR[id].name, SIZE * 0.06, pad + r * h + h / 2));
  }
  for (const [c, key] of keys.entries()) {
    const wear = wearing(key);
    worn[key] = wear?.fit ? Object.values(wear.fit)[0][0] : wear?.hat || null;
    for (const [r, hair] of hairs.entries()) {
      const av = new Avatar({ ...DEFAULT_LOOK, name: 'Me', hair, hairColor: '#1b1410', ...wear });
      av.tag.visible = false;
      av.blink = false;
      for (let k = 0; k < 30; k++) av.animate(1 / 60, 'idle', 0);
      av.head.rotation.set(0, 0, 0);
      scene.add(av.root);
      av.root.updateMatrixWorld(true);
      for (const [v, [yaw, up, dist]] of VIEWS.entries()) {
        cam.position.set(Math.sin(yaw) * dist, HEAD_Y + 0.05 + up, Math.cos(yaw) * dist);
        cam.lookAt(0, HEAD_Y + 0.05, 0);
        cam.updateMatrixWorld(true);
        await draw(piece, scene, cam, LIGHTS.day);
        g.fillStyle = '#f4efe2';
        g.fillRect(left + c * cw + v * w, pad + r * h, w, h);
        g.drawImage(piece, left + c * cw + v * w, pad + r * h);
      }
      scene.remove(av.root);
      av.mesh.geometry.dispose();
      av.pack?.geometry.dispose();
      av.mesh.material.dispose();
      av.skeleton.dispose();
    }
  }
  const [mh, mk] = mark.split(/\.(.*)/s), r = hairs.indexOf(mh), c = keys.indexOf(mk);
  if (!one && r >= 0 && c >= 0) {
    g.strokeStyle = '#c8102e';
    g.lineWidth = Math.max(3, SIZE * 0.03);
    g.strokeRect(left + c * cw + 2, pad + r * h + 2, cw - 4, h - 4);
  }
  return { hairs: hairs.length, keys: keys.length, worn };
}
