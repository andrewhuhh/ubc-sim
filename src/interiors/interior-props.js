import * as THREE from 'three';
import { rng } from '../buildings/buildkit.js';
import { settling } from './faces.js';

const WOOD = '#b98a5e';
const DARK = '#4a4f57';
const METAL = '#9aa1a8';
const WHITE = '#f2efe8';
const BOOKS = ['#8c2f2f', '#2f4f8c', '#3f7a4a', '#c9a24a', '#6b3f7a', '#d8d2c0', '#a0522d', '#2c6e7a', '#b8473a', '#44506b'];

/** A prop part: pushes a function that makes it, so propBuilding can make a prop's parts a few at a time. */
function part(list, geo, color, x, y, z, ry = 0) {
  list.push(() => made(geo, color, x, y, z, ry));
}

function made(geo, color, x, y, z, ry = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.userData.tex) g.deleteAttribute('uv');
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

const box = (L, w, h, d, x, y, z, color, ry) => L.push(() => made(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, ry));
const cyl = (L, r0, r1, h, x, y, z, color, seg = 8) => L.push(() => made(new THREE.CylinderGeometry(r0, r1, h, seg), color, x, y + h / 2, z));
/** Where untextured faces of a textured prop sample the prop texture: its white band (tools/bake-gen-textures.mjs). */
const WHITE_UV = [0.5, 0.02];
/** The share of the prop texture's height the white band takes, and the metres of shelf one repeat of the spine strip covers. */
const BAND = 0.125, STRIP_M = 1.7;

/**
 * A row of shelved books as one box whose front (+z) face wears the spine strip (assets/gen/spines-*.webp) from u0 on;
 * the other faces take color. The prop's mesh then draws with the textured prop material (Room.settle).
 */
const books = (L, w, h, d, x, y, z, color, u0 = 0) => L.push(() => {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), uv = g.attributes.uv;
  g.userData.tex = true;
  for (let i = 0; i < uv.count; i++) {
    if (i >= 24 && i < 30) uv.setXY(i, u0 + (uv.getX(i) * w) / STRIP_M, BAND + uv.getY(i) * (1 - BAND));
    else uv.setXY(i, WHITE_UV[0], WHITE_UV[1]);
  }
  made(g, color, x, y + h / 2, z);
  const col = g.attributes.color;
  for (let i = 24; i < 30; i++) col.setXYZ(i, 1, 1, 1);
  return g;
});
const blob = (L, r, x, y, z, color) => L.push(() => made(new THREE.IcosahedronGeometry(r, 0), color, x, y, z));

function merge(list) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const arr = new Float32Array(list.reduce((s, g) => s + g.attributes[name].array.length, 0));
    let o = 0;
    for (const g of list) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  if (list.some((g) => g.attributes.uv)) {
    const uv = new Float32Array(out.attributes.position.count * 2);
    let o = 0;
    for (const g of list) {
      const n = g.attributes.position.count;
      if (g.attributes.uv) uv.set(g.attributes.uv.array, o);
      else for (let i = 0; i < n; i++) { uv[o + i * 2] = WHITE_UV[0]; uv[o + i * 2 + 1] = WHITE_UV[1]; }
      o += n * 2;
    }
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  out.computeBoundingSphere();
  return out;
}

const legs = (L, w, d, h, color, t = 0.04) => {
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(L, t, h, t, x * (w / 2 - t), 0, z * (d / 2 - t), color);
};

function stall(L, a, b, sign) {
  box(L, 3.0, 1.0, 0.8, 0, 0, 0, a);
  box(L, 3.1, 0.05, 0.9, 0, 1.0, 0, '#ddd6c8');
  box(L, 3.0, 2.7, 0.1, 0, 0, -1.3, '#efe7da');
  for (const s of [-1, 1]) box(L, 0.1, 2.7, 1.4, s * 1.5, 0, -0.65, b);
  for (let i = 0; i < 4; i++) box(L, 0.8, 0.1, 1.0, -1.2 + i * 0.8, 2.3, -0.25, i % 2 ? b : a);
  box(L, 2.4, 0.5, 0.06, 0, 2.5, 0.22, sign);
  box(L, 1.6, 0.06, 0.04, 0, 2.72, 0.26, '#fff6dc');
  box(L, 2.6, 0.9, 0.04, 0, 1.2, -1.24, '#d9cfbf');
  for (let i = 0; i < 3; i++) box(L, 0.42, 0.14, 0.32, -0.8 + i * 0.8, 1.05, 0.05, ['#e2b04a', '#c8553d', '#7fae5a'][i]);
}

const DEFS = {
  block: (L) => box(L, 1, 1, 1, 0, 0, 0, '#ffffff'),
  chair: (L) => {
    box(L, 0.46, 0.06, 0.44, 0, 0.42, 0, '#3f6d9e');
    box(L, 0.46, 0.46, 0.05, 0, 0.48, -0.2, '#3f6d9e');
    legs(L, 0.46, 0.44, 0.42, DARK);
  },
  desk: (L) => {
    box(L, 1.2, 0.04, 0.6, 0, 0.72, 0, WOOD);
    for (const s of [-1, 1]) box(L, 0.04, 0.72, 0.56, s * 0.56, 0, 0, DARK);
    box(L, 1.1, 0.3, 0.02, 0, 0.42, -0.27, DARK);
  },
  officeDesk: (L) => {
    box(L, 1.3, 0.04, 0.65, 0, 0.72, 0, WOOD);
    for (const s of [-1, 1]) box(L, 0.04, 0.72, 0.6, s * 0.61, 0, 0, DARK);
    box(L, 0.06, 0.14, 0.06, 0, 0.76, -0.2, DARK);
    box(L, 0.56, 0.34, 0.03, 0, 0.88, -0.2, '#22272e');
    box(L, 0.5, 0.28, 0.01, 0, 0.91, -0.182, '#5b7d9c');
    box(L, 0.45, 0.02, 0.15, 0, 0.76, 0.05, '#d9dadc');
    box(L, 0.4, 0.5, 0.5, 0.35, 0, -0.05, DARK);
  },
  seat: (L) => {
    box(L, 0.52, 0.08, 0.46, 0, 0.4, 0, '#2f5f8f');
    box(L, 0.52, 0.55, 0.07, 0, 0.44, -0.22, '#2f5f8f');
    box(L, 0.08, 0.4, 0.08, 0, 0, 0, DARK);
    box(L, 0.05, 0.05, 0.4, 0.28, 0.62, -0.02, DARK);
  },
  roundTable: (L) => {
    cyl(L, 0.55, 0.55, 0.04, 0, 0.72, 0, WHITE, 14);
    cyl(L, 0.05, 0.05, 0.72, 0, 0, 0, METAL, 6);
    cyl(L, 0.3, 0.3, 0.03, 0, 0, 0, METAL, 10);
  },
  studyTable: (L) => {
    box(L, 2.0, 0.05, 1.0, 0, 0.72, 0, '#8a6142');
    legs(L, 2.0, 1.0, 0.72, '#5b3f2c', 0.06);
    box(L, 1.9, 0.26, 0.03, 0, 0.77, 0, '#6f4d34');
    for (const s of [-1, 1]) {
      cyl(L, 0.02, 0.02, 0.28, s * 0.6, 0.77, 0.25, '#c9a24a', 5);
      box(L, 0.3, 0.09, 0.14, s * 0.6, 1.02, 0.25, '#2f6b4c');
    }
  },
  stack: (L) => {
    const r = rng(4242);
    box(L, 0.04, 2.2, 0.7, -0.48, 0, 0, '#7a5c43');
    box(L, 1.0, 0.04, 0.7, 0, 2.16, 0, '#7a5c43');
    box(L, 0.96, 2.1, 0.03, 0, 0.06, 0, '#6a4e38');
    for (let l = 0; l < 5; l++) {
      const y = 0.06 + l * 0.42;
      box(L, 0.96, 0.03, 0.68, 0, y, 0, '#8d6c50');
      for (const f of [-1, 1]) {
        const w = 0.35 + r() * 0.25;
        box(L, w - 0.01, 0.24 + r() * 0.1, 0.25, -0.46 + w / 2, y + 0.03, f * 0.17, BOOKS[Math.floor(r() * BOOKS.length)]);
        box(L, 0.91 - w, 0.24 + r() * 0.1, 0.25, -0.45 + w + (0.91 - w) / 2, y + 0.03, f * 0.17, BOOKS[Math.floor(r() * BOOKS.length)]);
      }
    }
  },
  bed: (L) => {
    box(L, 1.0, 0.32, 2.05, 0, 0, 0, '#8b6a4c');
    box(L, 0.95, 0.18, 1.95, 0, 0.32, 0, WHITE);
    box(L, 0.98, 0.07, 1.35, 0, 0.47, 0.32, '#4f78a8');
    box(L, 0.6, 0.1, 0.34, 0, 0.5, -0.74, '#fbfaf6');
    box(L, 1.0, 0.75, 0.06, 0, 0, -1.0, '#7a5a3e');
  },
  wardrobe: (L) => {
    box(L, 0.95, 2.0, 0.58, 0, 0, 0, '#c4a07a');
    box(L, 0.02, 1.9, 0.01, 0, 0.05, 0.293, DARK);
    for (const s of [-1, 1]) box(L, 0.02, 0.18, 0.03, s * 0.06, 1.0, 0.3, METAL);
  },
  sofa: (L) => {
    box(L, 1.9, 0.42, 0.85, 0, 0, 0, '#4f7f86');
    box(L, 1.9, 0.48, 0.2, 0, 0.42, -0.33, '#47737a');
    for (const s of [-1, 1]) box(L, 0.2, 0.62, 0.85, s * 0.85, 0, 0, '#47737a');
    for (const s of [-1, 1]) box(L, 0.72, 0.1, 0.6, s * 0.38, 0.42, 0.05, '#5b8f96');
  },
  lectern: (L) => {
    box(L, 0.7, 1.0, 0.5, 0, 0, 0, '#8a6142');
    box(L, 0.78, 0.05, 0.56, 0, 1.0, 0.02, '#6f4d34');
    box(L, 0.04, 0.3, 0.04, 0.25, 1.05, -0.1, DARK);
  },
  whiteboard: (L) => {
    box(L, 2.5, 1.3, 0.02, 0, 0.9, 0, METAL);
    box(L, 2.4, 1.2, 0.02, 0, 0.95, 0.02, '#fbfbf8');
    box(L, 2.4, 0.04, 0.08, 0, 0.9, 0.05, METAL);
    box(L, 0.9, 0.04, 0.005, -0.5, 1.6, 0.032, '#3a69a8');
    box(L, 0.6, 0.04, 0.005, -0.6, 1.45, 0.032, '#3a69a8');
    box(L, 0.7, 0.04, 0.005, 0.4, 1.75, 0.032, '#b8473a');
  },
  plant: (L) => {
    cyl(L, 0.2, 0.16, 0.4, 0, 0, 0, '#b5653f', 8);
    blob(L, 0.42, 0, 0.82, 0, '#4f8a45');
    blob(L, 0.3, 0.12, 1.15, -0.05, '#5d9a4e');
  },
  tv: (L) => {
    box(L, 1.7, 0.5, 0.45, 0, 0, 0, '#6b5240');
    box(L, 1.4, 0.82, 0.06, 0, 0.75, -0.1, '#1d2126');
    box(L, 1.32, 0.74, 0.01, 0, 0.79, -0.065, '#2f4a66');
  },
  reception: (L) => {
    box(L, 2.6, 1.05, 0.7, 0, 0, 0, '#8a6142');
    box(L, 2.7, 0.05, 0.8, 0, 1.05, 0, '#e8e1d3');
    box(L, 2.62, 0.18, 0.02, 0, 0.7, 0.36, '#2f5d8a');
    box(L, 0.5, 0.32, 0.04, 0.6, 1.1, -0.15, '#22272e');
  },
  lift: (L) => {
    for (const s of [-1, 1]) box(L, 0.22, 2.3, 0.14, s * 0.71, 0, 0, '#aab2b9');
    box(L, 1.64, 0.24, 0.14, 0, 2.3, 0, '#aab2b9');
    for (const s of [-1, 1]) box(L, 0.3, 2.28, 0.04, s * 0.45, 0, -0.06, '#c9cfd4');
    box(L, 0.12, 0.28, 0.03, 0.98, 1.0, 0.07, '#30363c');
    box(L, 0.05, 0.05, 0.01, 0.98, 1.16, 0.09, '#ffd27a');
    box(L, 0.36, 0.12, 0.03, 0, 2.38, 0.08, '#22272e');
  },
  vending: (L) => {
    box(L, 0.9, 1.85, 0.8, 0, 0, 0, '#b8352b');
    box(L, 0.56, 1.2, 0.02, -0.1, 0.45, 0.4, '#d8e6ee');
    box(L, 0.18, 0.5, 0.02, 0.3, 0.9, 0.4, '#2a2f35');
  },
  counter: (L) => {
    box(L, 2.4, 0.9, 0.62, 0, 0, 0, '#d8d2c4');
    box(L, 2.44, 0.05, 0.66, 0, 0.9, 0, '#6b6f74');
    box(L, 0.5, 0.02, 0.36, -0.5, 0.95, 0, '#b9bec3');
    box(L, 0.7, 1.9, 0.68, 1.6, 0, 0, '#eceff0');
  },
  stallRed: (L) => stall(L, '#c8453a', '#f4ecd8', '#2f3a4a'),
  stallGreen: (L) => stall(L, '#2f8f6f', '#f2e6c2', '#3b2f2a'),
  stallGold: (L) => stall(L, '#e0a23c', '#3b4a6b', '#7a2e22'),
  stallBlue: (L) => stall(L, '#3a6ea8', '#f0e9da', '#c8453a'),
};

export const FOOT = {
  chair: [0.5, 0.5, 0], desk: [1.2, 0.6, 0.76], officeDesk: [1.3, 0.65, 0.76], seat: [0.55, 0.55, 0],
  roundTable: [1.1, 1.1, 0.76], studyTable: [2, 1, 0.77], stack: [1, 0.7, 2.2], bed: [1, 2.05, 0.62],
  wardrobe: [0.95, 0.6, 2], sofa: [1.9, 0.85, 0.9], lectern: [0.75, 0.55, 1.1], whiteboard: [2.5, 0.1, 0],
  plant: [0.6, 0.6, 0], tv: [1.7, 0.5, 1.6], reception: [2.7, 0.8, 1.1], lift: [1.7, 0.2, 0],
  vending: [0.9, 0.8, 1.85], counter: [3.2, 0.7, 1.9],
  stallRed: [3.2, 2.2, 2.7], stallGreen: [3.2, 2.2, 2.7], stallGold: [3.2, 2.2, 2.7], stallBlue: [3.2, 2.2, 2.7],
};

/** Add prop kinds from a kit: defs maps kind to a builder taking (list, { box, cyl, blob }), foot maps kind to [w, d, h]. */
/** Where a prop seats someone, by kind: y the seat's top over the prop's base, at the places [x, z] in the prop's own frame, facing its +z; or, for a table, top: its top's height (Room.tableSeats). */
export const SITS = {};

export function registerProps(defs, foot = {}, sits = {}) {
  for (const [kind, build] of Object.entries(defs)) DEFS[kind] = (L) => build(L, { box, cyl, blob, part, books });
  Object.assign(FOOT, foot);
  Object.assign(SITS, sits);
}

const cache = new Map();
export function propGeometry(kind) {
  if (!cache.has(kind)) for (const it = propBuilding(kind); !it.next().done; );
  return cache.get(kind);
}

/** Makes kind's geometry for propGeometry in steps, one part a step (nothing when it's made already). */
export function* propBuilding(kind) {
  if (cache.has(kind)) return;
  const list = [];
  DEFS[kind](list);
  for (let i = 0; i < list.length; i++) {
    if (typeof list[i] !== 'function') continue;
    list[i] = list[i]();
    yield;
  }
  yield* settling(list);
  if (!cache.has(kind)) cache.set(kind, merge(list));
}
