import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { clearNear, nearestPath, reserve } from './clear.js';
import { colliders, ARCH, POST } from './colliders.js';
import { pointInRing } from './physics.js';
import { bake } from './furniture.js';
import { TOUCH } from '../core/quality.js';
import { KINDS, addAnchor } from './anchors.js';

const TILE = 512;
const GROUP = 'amenities';
const NEAR = TOUCH ? 110 : 240, FAR = TOUCH ? 260 : 520;
const C = {
  hydrant: new THREE.Color('#d9b520'), cap: new THREE.Color('#2f5f9e'), steel: new THREE.Color('#8b9298'), dark: new THREE.Color('#2e3337'),
  mobi: new THREE.Color('#2f7fc1'), mobiLight: new THREE.Color('#9fc9e6'), tyre: new THREE.Color('#1f2225'),
  kiosk: new THREE.Color('#5d6f69'), roof: new THREE.Color('#3f4a47'), door: new THREE.Color('#44524e'), sign: new THREE.Color('#2a5ca8'),
  mast: new THREE.Color('#9aa0a3'), lamp: new THREE.Color('#f1eedd'), panel: new THREE.Color('#d8dadb'),
  mulch: new THREE.Color('#7a5a44'), red: new THREE.Color('#c8463b'), green: new THREE.Color('#4f9a4a'), yellow: new THREE.Color('#e3b93a'), blue: new THREE.Color('#3f78c4'),
};

const hash = (x, z, k) => {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0, r1, h, n = 8) => new THREE.CylinderGeometry(r0, r1, h, n);

/** Places parts in a local frame: x across, z forward (the facing), y up from the ground at the origin. */
function framer(parts, x, z, h, y = heightAt(x, z)) {
  const c = Math.cos(h), s = Math.sin(h);
  const world = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  const put = (geo, lx, ly, lz, color, rx = 0, ry = 0, rz = 0) => {
    const [wx, wz] = world(lx, lz);
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, h + ry, rz, 'YXZ')).setPosition(wx, y + ly, wz);
    parts.push([geo, m, color]);
  };
  return { put, world, y };
}

function hydrant(parts, x, z, h) {
  const { put, y } = framer(parts, x, z, h);
  put(cyl(0.17, 0.19, 0.08, 10), 0, 0.04, 0, C.hydrant);
  put(cyl(0.12, 0.13, 0.52, 10), 0, 0.33, 0, C.hydrant);
  put(cyl(0.15, 0.15, 0.05, 10), 0, 0.6, 0, C.hydrant);
  put(cyl(0.05, 0.13, 0.12, 10), 0, 0.68, 0, C.cap);
  put(cyl(0.03, 0.03, 0.05, 6), 0, 0.76, 0, C.cap);
  put(cyl(0.055, 0.055, 0.34, 8), 0, 0.42, 0, C.hydrant, 0, 0, Math.PI / 2);
  put(cyl(0.065, 0.065, 0.12, 8), 0, 0.4, 0.13, C.cap, Math.PI / 2);
  colliders.cyl(x, z, 0.2, y - 0.1, y + 0.8, POST, GROUP);
}

function mobi(parts, x, z, h, cap) {
  const { put, world, y } = framer(parts, x, z, h);
  const n = Math.max(6, Math.min(14, cap || 10)), span = (n - 1) * 0.8;
  put(box(0.4, 1.7, 0.34), -span / 2 - 1.1, 0.85, 0, C.dark);
  put(box(0.42, 0.55, 0.05), -span / 2 - 1.1, 1.3, 0.18, C.mobi);
  put(box(0.3, 0.3, 0.02), -span / 2 - 1.1, 1.0, 0.19, C.mobiLight);
  put(box(span + 0.4, 0.06, 0.24), 0, 0.03, 0, C.steel);
  for (let i = 0; i < n; i++) {
    const lx = -span / 2 + i * 0.8;
    put(box(0.12, 0.8, 0.16), lx, 0.4, 0, C.dark);
    put(box(0.13, 0.08, 0.17), lx, 0.82, 0, C.mobi);
    if (hash(x + i, z, 1) > 0.62) continue;
    put(cyl(0.33, 0.33, 0.04, 12), lx, 0.35, 0.55, C.tyre, 0, 0, Math.PI / 2);
    put(cyl(0.33, 0.33, 0.04, 12), lx, 0.35, 1.6, C.tyre, 0, 0, Math.PI / 2);
    put(box(0.07, 0.08, 1.05), lx, 0.55, 1.08, C.mobi, -0.08);
    put(box(0.06, 0.45, 0.06), lx, 0.7, 1.25, C.mobi, 0.25);
    put(box(0.24, 0.06, 0.1), lx, 0.95, 1.3, C.dark);
    put(box(0.5, 0.04, 0.05), lx, 1.0, 0.62, C.dark);
    put(box(0.3, 0.2, 0.26), lx, 0.82, 0.42, C.mobiLight);
  }
  const [ax, az] = world(-span / 2 - 1.1, 0);
  colliders.cyl(ax, az, 0.3, y - 0.1, y + 1.7, POST, GROUP);
  const [cx, cz] = world(0, 0.7);
  colliders.obb(cx, cz, Math.cos(h), -Math.sin(h), span / 2 + 0.3, 1.0, y - 0.1, y + 1.0, POST, GROUP);
}

function toilets(parts, x, z, h) {
  const { put, y } = framer(parts, x, z, h);
  put(box(2.4, 2.6, 2.2), 0, 1.3, 0, C.kiosk);
  put(box(2.7, 0.14, 2.5), 0, 2.67, 0, C.roof);
  put(box(0.95, 2.05, 0.06), -0.45, 1.05, 1.11, C.door);
  put(box(0.3, 0.3, 0.03), 0.65, 1.75, 1.12, C.sign);
  put(box(2.4, 0.2, 0.04), 0, 2.45, 1.11, C.roof);
  colliders.obb(x, z, Math.cos(h), -Math.sin(h), 1.25, 1.15, y - 0.2, y + 2.75, ARCH, GROUP);
}

function mast(parts, x, z, height) {
  const { put, y } = framer(parts, x, z, hash(x, z, 3) * Math.PI);
  if (height <= 30) {
    put(cyl(0.36, 0.44, 0.5, 10), 0, 0.25, 0, C.steel);
    put(cyl(0.12, 0.24, height, 10), 0, height / 2, 0, C.mast);
    put(box(2.2, 0.12, 0.12), 0, height - 0.1, 0, C.mast);
    put(box(2.2, 0.12, 0.12), 0, height + 0.75, 0, C.mast);
    for (let i = 0; i < 4; i++) {
      put(box(0.48, 0.34, 0.2), -0.78 + i * 0.52, height + 0.35, 0.12, C.dark, 0.35);
      put(box(0.4, 0.26, 0.02), -0.78 + i * 0.52, height + 0.3, 0.23, C.lamp, 0.35);
    }
    colliders.cyl(x, z, 0.45, y - 0.2, y + height, POST, GROUP);
    return;
  }
  const base = 2.2, top = 0.6;
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2, bx = Math.sin(a) * base, bz = Math.cos(a) * base, tx = Math.sin(a) * top, tz = Math.cos(a) * top;
    const len = Math.hypot(height, bx - tx, bz - tz), lean = Math.atan2(Math.hypot(bx - tx, bz - tz), height);
    put(cyl(0.09, 0.14, len, 6), (bx + tx) / 2, height / 2, (bz + tz) / 2, C.mast, -Math.cos(a) * lean, 0, Math.sin(a) * lean);
  }
  for (let ly = 6; ly < height; ly += 6) {
    const r = base + (top - base) * (ly / height), side = r * Math.sqrt(3);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + Math.PI / 3;
      put(box(side, 0.08, 0.08), Math.sin(a) * r * 0.5, ly, Math.cos(a) * r * 0.5, C.mast, 0, a + Math.PI / 2);
    }
  }
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    put(box(0.35, 1.6, 0.12), Math.sin(a) * 0.9, height - 2, Math.cos(a) * 0.9, C.panel, 0, a);
  }
  put(cyl(0.04, 0.04, 4, 6), 0, height + 2, 0, C.mast);
  colliders.cyl(x, z, base + 0.2, y - 0.2, y + 3, POST, GROUP);
}

function playground(parts, x, z, size, inside) {
  const h = hash(x, z, 5) * Math.PI * 2, r = Math.max(4, Math.min(size * 0.32, 12));
  const { put, world } = framer(parts, x, z, h);
  put(cyl(r * 0.55, r * 0.55, 0.06, 20), 0, 0.03, 0, C.mulch);
  const pieces = [];
  const spot = (lx, lz, rad) => {
    const [px, pz] = world(lx, lz);
    if (!inside(px, pz)) return null;
    pieces.push([px, pz, rad]);
    return [px, pz];
  };
  const sw = spot(-r * 0.45, 0, 2.2);
  if (sw) {
    const { put: p, y: sy } = framer(parts, sw[0], sw[1], h);
    for (const lx of [-1.6, 1.6]) for (const lz of [-0.7, 0.7]) p(cyl(0.05, 0.05, 2.6, 6), lx, 1.25, lz * 0.6, C.blue, lz > 0 ? -0.27 : 0.27);
    p(cyl(0.06, 0.06, 3.4, 8), 0, 2.45, 0, C.blue, 0, 0, Math.PI / 2);
    for (const lx of [-0.7, 0.7]) {
      p(box(0.02, 1.85, 0.02), lx - 0.2, 1.5, 0, C.steel);
      p(box(0.02, 1.85, 0.02), lx + 0.2, 1.5, 0, C.steel);
      p(box(0.5, 0.05, 0.2), lx, 0.57, 0, C.dark);
    }
    colliders.obb(sw[0], sw[1], Math.cos(h), -Math.sin(h), 1.8, 0.6, sy - 0.1, sy + 2.5, POST, GROUP);
  }
  const sl = spot(r * 0.35, -r * 0.1, 2.6);
  if (sl) {
    const { put: p, y: ly } = framer(parts, sl[0], sl[1], h + Math.PI / 2);
    for (const lx of [-0.6, 0.6]) for (const lz of [-0.6, 0.6]) p(cyl(0.06, 0.06, 2.4, 6), lx, 1.2, lz, C.yellow);
    p(box(1.4, 0.08, 1.4), 0, 1.3, 0, C.green);
    p(box(1.4, 0.06, 0.06), 0, 2.4, -0.68, C.yellow);
    p(box(1.4, 0.6, 0.04), 0, 1.65, 0.7, C.red);
    p(box(0.7, 0.05, 2.9), 0, 0.68, 1.85, C.red, -0.45);
    for (const lx of [-0.35, 0.35]) p(box(0.05, 0.25, 2.9), lx, 0.8, 1.85, C.red, -0.45);
    for (let k = 0; k < 4; k++) p(box(0.6, 0.05, 0.12), 0, 0.3 + k * 0.3, -0.95 - k * 0.08, C.steel);
    for (const lx of [-0.32, 0.32]) p(box(0.05, 1.4, 0.05), lx, 0.65, -1.05, C.steel, 0.2);
    colliders.obb(sl[0], sl[1], Math.cos(h), -Math.sin(h), 0.75, 0.75, ly - 0.1, ly + 1.35, ARCH, GROUP);
  }
  for (const [k, lx, lz, col] of [[0, r * 0.1, r * 0.4, C.green], [1, r * 0.3, -r * 0.45, C.yellow]]) {
    const sp = spot(lx, lz, 0.8);
    if (!sp) continue;
    const { put: p, y: py } = framer(parts, sp[0], sp[1], h + k * 1.3);
    p(cyl(0.12, 0.12, 0.45, 8), 0, 0.22, 0, C.steel);
    p(box(0.32, 0.36, 0.85), 0, 0.62, 0, col);
    p(box(0.26, 0.3, 0.26), 0, 0.92, 0.36, col);
    p(cyl(0.02, 0.02, 0.5, 6), 0, 0.92, 0.2, C.dark, 0, 0, Math.PI / 2);
    colliders.cyl(sp[0], sp[1], 0.4, py - 0.1, py + 1.0, POST, GROUP);
  }
  return pieces;
}

/**
 * Campus amenities from OSM points in data.furniture: fire hydrants, Mobi bike-share docks, public toilet kiosks,
 * lighting and communication masts, and play equipment on playgrounds. One merged mesh per 512 m tile, drawn while
 * one of its pieces is in range.
 */
export function* amenitySteps({ data, group, paint }) {
  const f = data.furniture || {};
  const own = { objects: [], reserves: [], colliders: GROUP, anchors: [] };
  const tiles = new Map();
  const tileAt = (x, z) => {
    const k = Math.floor(x / TILE) + '_' + Math.floor(z / TILE);
    if (!tiles.has(k)) tiles.set(k, { parts: [], at: [] });
    return tiles.get(k);
  };
  function* each(kind, fn) {
    const a = f[kind] || [];
    for (let i = 0; i + 3 < a.length; i += 4) {
      yield;
      fn(a[i], a[i + 1], a[i + 2], a[i + 3]);
    }
  }
  const facing = (x, z, deg) => {
    if (deg >= 0) return Math.PI - (deg * Math.PI) / 180;
    const p = nearestPath(x, z, 30);
    return p ? Math.atan2(p.px - x, p.pz - z) : hash(x, z, 4) * Math.PI * 2;
  };
  const keep = (x, z, r) => {
    reserve(x, z, r);
    own.reserves.push([x, z, r]);
  };
  const boxes = data.buildings.map((b) => {
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let i = 0; i < b.p.length; i += 2) {
      minx = Math.min(minx, b.p[i]); maxx = Math.max(maxx, b.p[i]);
      minz = Math.min(minz, b.p[i + 1]); maxz = Math.max(maxz, b.p[i + 1]);
    }
    return { p: b.p, minx, minz, maxx, maxz };
  });
  const inBuilding = (x, z) => boxes.some((b) => x > b.minx && x < b.maxx && z > b.minz && z < b.maxz && pointInRing(b.p, x, z));

  yield* each('hydrant', (x0, z0, deg) => {
    const s = clearNear(x0, z0, 0.35, 4);
    if (!s) return;
    const [x, z] = s, t = tileAt(x, z);
    hydrant(t.parts, x, z, facing(x, z, deg));
    t.at.push([x, z, NEAR * 0.6]);
    keep(x, z, 0.6);
  });
  yield* each('mobi', (x0, z0, deg, cap) => {
    const s = clearNear(x0, z0, 2.2, 8);
    if (!s) return;
    const [x, z] = s, t = tileAt(x, z);
    mobi(t.parts, x, z, facing(x, z, deg), cap);
    t.at.push([x, z, NEAR]);
    keep(x, z, Math.max(3, (Math.min(14, cap || 10) * 0.8) / 2 + 1.5));
  });
  const placed = [];
  yield* each('toilets', (x0, z0, deg) => {
    if (placed.some(([px, pz]) => Math.hypot(px - x0, pz - z0) < 12)) return;
    placed.push([x0, z0]);
    const s = clearNear(x0, z0, 1.9, 8);
    if (!s || inBuilding(s[0], s[1])) return;
    const [x, z] = s, t = tileAt(x, z);
    toilets(t.parts, x, z, facing(x, z, deg));
    t.at.push([x, z, NEAR]);
    keep(x, z, 2.2);
  });
  yield* each('mast', (x, z, deg, height) => {
    if (inBuilding(x, z)) return;
    const t = tileAt(x, z);
    mast(t.parts, x, z, height || KINDS.mast.h);
    own.anchors.push(addAnchor('mast', x, heightAt(x, z), z, height || KINDS.mast.h));
    t.at.push([x, z, FAR]);
    keep(x, z, height > 30 ? 3 : 1);
  });
  yield* each('playground', (x, z, deg, size) => {
    const t = tileAt(x, z);
    for (const [px, pz, r] of playground(t.parts, x, z, size, (px, pz) => !inBuilding(px, pz))) {
      t.at.push([px, pz, NEAR]);
      keep(px, pz, r);
    }
  });

  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
  const meshes = [];
  for (const t of tiles.values()) {
    if (!t.parts.length) continue;
    yield;
    const m = new THREE.Mesh(bake(t.parts), mat);
    m.name = 'amenities';
    m.receiveShadow = true;
    m.visible = false;
    m.userData.at = t.at;
    group.add(m);
    own.objects.push(m);
    meshes.push(m);
  }
  let fx = Infinity, fz = Infinity;
  return {
    ...own,
    update(focus) {
      if (!focus || Math.abs(focus.x - fx) + Math.abs(focus.z - fz) < 10) return;
      fx = focus.x;
      fz = focus.z;
      for (const m of meshes) m.visible = m.userData.at.some(([x, z, r]) => Math.hypot(x - fx, z - fz) < r);
    },
  };
}
