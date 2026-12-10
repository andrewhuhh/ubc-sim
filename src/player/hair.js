// Hair geometry: one builder per style in player/hairdata.js HAIR, and the rule that tucks a style under headwear.
// Everything happens when a look is built (player/look.js buildBody), never per frame: a covered style comes out as
// its under-hat shape, with no vertex above the headwear's cut and the hair that met the crown gathered inside it.
import * as THREE from 'three';
import { HEAD_Y, TUCK } from './hairdata.js';

const hy = HEAD_Y;
const cyl = (rt, rb, h, seg, x, y, z) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, false).translate(x, y, z);
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const ball = (r, ws, hs, x, y, z) => new THREE.SphereGeometry(r, ws, hs).translate(x, y, z);
const shell = (r, ws, hs, arc, tilt, zs) => new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, Math.PI * arc).scale(1, 1.08, zs).rotateX(tilt).translate(0, hy, 0);

/** Each style as a list of geometries in body space, on the head bone. */
export const HAIR_BUILD = {
  none: () => [],
  buzz: () => [shell(0.147, 10, 4, 0.42, -0.45, 1.05)],
  short: () => [shell(0.151, 10, 5, 0.5, -0.55, 1.05)],
  ponytail: () => [shell(0.151, 10, 5, 0.5, -0.55, 1.05), ball(0.04, 6, 4, 0, hy + 0.05, -0.15), cyl(0.038, 0.015, 0.24, 6, 0, hy - 0.08, -0.17)],
  long: () => [shell(0.151, 10, 5, 0.5, -0.55, 1.05), box(0.29, 0.38, 0.07, 0, hy - 0.12, -0.11), ...[-1, 1].map((sx) => box(0.04, 0.27, 0.16, sx * 0.146, hy - 0.06, -0.025))],
  bun: () => [shell(0.151, 10, 5, 0.5, -0.55, 1.05), ball(0.085, 8, 6, 0, hy + 0.16, -0.09)],
  curly: () => {
    const out = [];
    for (let k = 0; k < 14; k++) {
      const el = k < 8 ? 0.35 : k < 13 ? 0.95 : 1.5;
      const az = k < 8 ? 0.9 + (k / 7) * (Math.PI * 2 - 1.8) : k < 13 ? ((k - 8) / 5) * Math.PI * 2 + 0.3 : 0;
      const r = k < 8 ? 0.072 : 0.078;
      out.push(new THREE.IcosahedronGeometry(r, 0).translate(Math.sin(az) * Math.cos(el) * 0.137, hy + Math.sin(el) * 0.15, Math.cos(az) * Math.cos(el) * 0.137 - 0.01));
    }
    return out;
  },
};

/**
 * One hair part under a cover ({ cut, r } from hairdata.js coverOf): vertices above the cut drop to it and gather
 * inside the radius, and triangles that end up wholly at the cut are dropped with their vertices. Returns the part
 * untouched when nothing reaches the cut, and null when all of it was above.
 */
export function tuck(geo, cover) {
  const pos = geo.attributes.position, n = pos.count, top = hy + cover.cut, moved = new Uint8Array(n);
  let any = 0;
  for (let i = 0; i < n; i++) if (pos.getY(i) > top) any += moved[i] = 1;
  if (!any) return geo;
  if (any === n) return null;
  const src = geo.index ? geo.index.array : null, tris = (src ? src.length : n) / 3, at = (k) => (src ? src[k] : k);
  const keep = [], remap = new Int32Array(n).fill(-1);
  let count = 0;
  for (let t = 0; t < tris; t++) {
    const a = at(t * 3), b = at(t * 3 + 1), c = at(t * 3 + 2);
    if (moved[a] && moved[b] && moved[c]) continue;
    for (const v of [a, b, c]) {
      if (remap[v] < 0) remap[v] = count++;
      keep.push(remap[v]);
    }
  }
  if (!keep.length) return null;
  const P = new Float32Array(count * 3), N = new Float32Array(count * 3), nor = geo.attributes.normal;
  for (let i = 0; i < n; i++) {
    const j = remap[i];
    if (j < 0) continue;
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (moved[i]) {
      const d = Math.hypot(x, z / TUCK.deep);
      if (d > cover.r) { x *= cover.r / d; z *= cover.r / d; }
      y = top;
    }
    P.set([x, y, z], j * 3);
    N.set([nor.getX(i), nor.getY(i), nor.getZ(i)], j * 3);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setIndex(keep);
  return out;
}

/** A style's parts as the look wears them: whole, or tucked under `cover` (null for bare or open headwear). */
export function buildHair(id, cover) {
  const parts = (HAIR_BUILD[id] || HAIR_BUILD.none)();
  return cover ? parts.map((g) => tuck(g, cover)).filter(Boolean) : parts;
}
