import * as THREE from 'three';
import { HUB } from '../../interiors/hubdata.js';

// The way out of a hub realm: over each of the hub's doors, inside, a lit green EXIT sign, and a dark walk-off mat on the
// floor in front of it, so the doors read as the way out without a hint. Drawn with the interiors' unlit glow material
// (vertex colours, warmed at boot): one merged mesh a hub, built once.

const C = { sign: '#16804a', letter: '#f2fff6', rim: '#1c2a22', mat: '#2a2d30' };
/** The sign (m): width, height, depth, its bottom over Level 1, and how far in from the door's plane. */
const SIGN = { w: 0.74, h: 0.28, d: 0.06, y: 2.78, in: 0.62 };
/** The mat (m): depth into the hub, and how far in from the door's plane it starts. */
const MAT = { d: 1.8, in: 0.3 };
/** EXIT in a 5 by 7 pixel font, one string a row, top first. */
const GLYPHS = {
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  I: ['111', '010', '010', '010', '010', '010', '111'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
};

/** A box (w across the door, h up, d along its inward normal) at (u across, y up, v in) in the door's frame. */
function box(list, color, w, h, d, u, y, v) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  list.push(g.translate(u, y, v));
}

/** The letters' boxes, each pixel row's runs one box, on the sign's inward face. */
function letters(list, word, h, y, v) {
  const px = h / 7, gap = px, width = [...word].reduce((t, ch) => t + GLYPHS[ch][0].length * px, 0) + gap * (word.length - 1);
  let u = -width / 2;
  for (const ch of word) {
    const rows = GLYPHS[ch];
    rows.forEach((row, r) => {
      for (const m of row.matchAll(/1+/g)) box(list, C.letter, m[0].length * px, px, 0.01, u + (m.index + m[0].length / 2) * px, y + (6 - r + 0.5) * px, v);
    });
    u += rows[0].length * px + gap;
  }
}

/** One door's sign and mat, in the door's frame: u across, y over Level 1, v into the hub. */
function door(list, d) {
  const v = SIGN.in;
  box(list, C.rim, SIGN.w + 0.04, SIGN.h + 0.04, SIGN.d - 0.01, 0, SIGN.y + SIGN.h / 2, v + 0.005);
  box(list, C.sign, SIGN.w, SIGN.h, SIGN.d, 0, SIGN.y + SIGN.h / 2, v);
  box(list, C.rim, 0.03, 0.5, 0.03, 0, SIGN.y + SIGN.h + 0.25, v);
  letters(list, 'EXIT', SIGN.h * 0.58, SIGN.y + SIGN.h * 0.21, v + SIGN.d / 2 + 0.005);
  box(list, C.mat, Math.max(1.4, d.w - 0.2), 0.012, MAT.d, 0, 0.006, MAT.in + MAT.d / 2);
}

/** The exit signs and mats of a hub, in the realm (Level 1's floor at HUB.realmY), as one mesh on `glow`. */
export function hubExits(hub, glow) {
  const parts = [];
  for (const d of hub.doors) {
    const list = [];
    door(list, d);
    const ry = Math.atan2(-d.nx, -d.nz), m = new THREE.Matrix4().makeRotationY(ry).setPosition(d.x, HUB.realmY, d.z);
    for (const g of list) parts.push(g.applyMatrix4(m));
  }
  const geo = new THREE.BufferGeometry();
  for (const name of ['position', 'color']) {
    const arr = new Float32Array(parts.reduce((t, g) => t + g.attributes[name].array.length, 0));
    let o = 0;
    for (const g of parts) {
      arr.set(g.attributes[name].array, o);
      o += g.attributes[name].array.length;
    }
    geo.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  for (const g of parts) g.dispose();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, glow);
  mesh.name = 'hub exits';
  return mesh;
}
