import * as THREE from 'three';
import { registerProps } from '../interior-props.js';

export function registerKit(kit) {
  const defs = {}, foot = {};
  for (const [kind, { build, foot: f }] of Object.entries(kit)) { defs[kind] = build; foot[kind] = f; }
  registerProps(defs, foot);
}

function tint(g, color) {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

function add(L, geo, color, x, y, z, { rx = 0, ry = 0, rz = 0 } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  L.push(tint(g, color));
}

export const box = (L, w, h, d, x, y, z, color, ry = 0) => add(L, new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, { ry });
export const tilt = (L, w, h, d, x, y, z, color, rx = 0, ry = 0) => add(L, new THREE.BoxGeometry(w, h, d), color, x, y, z, { rx, ry });
export const cyl = (L, r0, r1, h, x, y, z, color, seg = 8) => add(L, new THREE.CylinderGeometry(r0, r1, h, seg), color, x, y + h / 2, z);
export const disc = (L, r, th, x, y, z, color, axis = 'x', seg = 12) => add(L, new THREE.CylinderGeometry(r, r, th, seg), color, x, y, z, axis === 'x' ? { rz: Math.PI / 2 } : axis === 'z' ? { rx: Math.PI / 2 } : {});
export const rod = (L, r, len, x, y, z, color, axis = 'x', seg = 6) => disc(L, r, len, x, y, z, color, axis, seg);
export const blob = (L, r, x, y, z, color, sy = 1, detail = 0) => {
  const g = new THREE.IcosahedronGeometry(r, detail);
  if (sy !== 1) g.scale(1, sy, 1);
  add(L, g, color, x, y, z);
};

export function legs(L, w, d, h, color, t = 0.04, y = 0) {
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(L, t, h, t, x * (w / 2 - t), y, z * (d / 2 - t), color);
}

export function curve(L, R, h, d, a0, a1, n, y, color) {
  const step = (a1 - a0) / n, w = 2 * R * Math.sin(step / 2) + 0.02;
  for (let i = 0; i < n; i++) {
    const a = a0 + step * (i + 0.5);
    box(L, w, h, d, Math.sin(a) * R, y, Math.cos(a) * R, color, a);
  }
}

export function merge(list) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const arr = new Float32Array(list.reduce((s, g) => s + g.attributes[name].array.length, 0));
    let o = 0;
    for (const g of list) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  out.computeBoundingSphere();
  return out;
}
