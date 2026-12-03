import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { colliders, POST } from './colliders.js';
import { pointInRing } from './physics.js';
import { bake } from './furniture.js';
import { QUALITY } from '../core/quality.js';

const TILE = 512;
const GROUP = 'parking';
const LINE = 0.124, LW = 0.1;
const BAY = 2.7, DEPTH = 5.2, PARALLEL = 6.4, PDEPTH = 2.4;
const C = {
  line: new THREE.Color('#e9e8e2'), stop: new THREE.Color('#a9a69e'), concrete: new THREE.Color('#a3a19b'), header: new THREE.Color('#8f8d88'),
  sign: new THREE.Color('#2a5ca8'), white: new THREE.Color('#f2f2ee'), bar: new THREE.Color('#e3b93a'), dark: new THREE.Color('#2e3337'), pole: new THREE.Color('#8b9298'),
};
const SHARE = [new THREE.Color('#5d7f8c'), new THREE.Color('#79b743'), new THREE.Color('#1f9ad6')];
const UP = [0, 1, 0];

const hash = (x, z, k) => {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};
const unit = (deg) => [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)];

/** Paint and parts for one tile, in a frame given per call by its centre, along axis (ux, uz) and across axis (bx, bz). */
function painter(T) {
  const quad = (cx, cz, ux, uz, bx, bz, hu, hb, col) => {
    const P = (su, sb) => [cx + ux * su + bx * sb, LINE, cz + uz * su + bz * sb];
    T.d.poly([P(-hu, -hb), P(hu, -hb), P(hu, hb), P(-hu, hb)], UP, col);
  };
  const part = (geo, x, y, z, yaw, col) => T.parts.push([geo, new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z), col]);
  return { quad, part };
}

/**
 * Parking lot paint and parkade fronts from OSM: bay lines and wheel stops on the stall runs the vehicle build laid out
 * (data.stalls, the same slots parked cars use), signed portals over parking entrances (furniture.parkade, clearance in
 * cm) and coloured car-share bays (furniture.carshare). One merged mesh per 512 m tile, shown near the player.
 */
export function addParking({ data, group, paint, drape }) {
  const own = { objects: [], colliders: GROUP };
  const tiles = new Map();
  const tileAt = (x, z) => {
    const k = Math.floor(x / TILE) + '_' + Math.floor(z / TILE);
    if (!tiles.has(k)) {
      const t = { p: [], n: [], c: [], parts: [], at: [] };
      t.d = drape(t);
      tiles.set(k, t);
    }
    return tiles.get(k);
  };
  const bays = [];
  const s = data.stalls || [];
  for (let i = 0; i + 5 < s.length; i += 6) {
    const [x0, z0, along, n, back, kind] = s.slice(i, i + 6);
    const [ux, uz] = unit(along), [bx, bz] = unit(back);
    const T = tileAt(x0 + (ux * BAY * n) / 2, z0 + (uz * BAY * n) / 2), { quad, part } = painter(T);
    const step = kind ? PARALLEL : BAY, depth = kind ? PDEPTH : DEPTH;
    T.at.push([x0 + (ux * step * (n - 1)) / 2, z0 + (uz * step * (n - 1)) / 2, (step * n) / 2]);
    for (let k = 0; k <= n; k++) {
      const cx = x0 + ux * step * (k - 0.5), cz = z0 + uz * step * (k - 0.5);
      if (kind) quad(cx, cz, ux, uz, bx, bz, LW / 2, depth / 2, C.line);
      else quad(cx, cz, bx, bz, ux, uz, depth / 2, LW / 2, C.line);
    }
    for (let k = 0; k < n; k++) {
      const x = x0 + ux * step * k, z = z0 + uz * step * k;
      bays.push({ x, z, ux, uz, bx, bz, T });
      if (kind || hash(x, z, 1) > 0.75) continue;
      const sx = x + bx * (depth / 2 - 0.55), sz = z + bz * (depth / 2 - 0.55);
      part(new THREE.BoxGeometry(1.8, 0.12, 0.16), sx, heightAt(sx, sz) + 0.06, sz, Math.atan2(bx, bz), C.stop);
    }
  }

  const roads = data.roads.filter((r) => r.t === 'road');
  const boxes = data.buildings.filter((b) => !(b.m > 2)).map((b) => {
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let i = 0; i < b.p.length; i += 2) {
      minx = Math.min(minx, b.p[i]); maxx = Math.max(maxx, b.p[i]);
      minz = Math.min(minz, b.p[i + 1]); maxz = Math.max(maxz, b.p[i + 1]);
    }
    return { p: b.p, minx, minz, maxx, maxz };
  });
  const inBuilding = (x, z, pad = 0) => boxes.some((b) => x > b.minx - pad && x < b.maxx + pad && z > b.minz - pad && z < b.maxz + pad && pointInRing(b.p, x, z));
  const nearestRoad = (x, z, reach) => {
    let best = null;
    for (const r of roads) for (let i = 0; i + 3 < r.p.length; i += 2) {
      const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az, l2 = dx * dx + dz * dz;
      if (l2 < 0.01 || Math.abs(ax - x) > reach + 200 || Math.abs(az - z) > reach + 200) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
      if (d < reach && (!best || d < best.d)) best = { d, px, pz, ux: dx / Math.sqrt(l2), uz: dz / Math.sqrt(l2), w: r.w };
    }
    return best;
  };

  const f = data.furniture || {};
  const each = (kind, fn) => { const a = f[kind] || []; for (let i = 0; i + 3 < a.length; i += 4) fn(a[i], a[i + 1], a[i + 3]); };
  const portals = [];
  each('parkade', (x0, z0, cm) => {
    const r = nearestRoad(x0, z0, 14);
    if (!r) return;
    let x = r.px, z = r.pz;
    for (let d = 0; d <= 16 && inBuilding(x, z, 0.6); d += 1) {
      const fx = r.px + r.ux * d, fz = r.pz + r.uz * d, bx = r.px - r.ux * d, bz = r.pz - r.uz * d;
      if (!inBuilding(fx, fz, 0.6)) { x = fx; z = fz; break; }
      if (!inBuilding(bx, bz, 0.6)) { x = bx; z = bz; break; }
    }
    if (inBuilding(x, z, 0.6) || portals.some(([px, pz]) => Math.hypot(px - x, pz - z) < 8)) return;
    portals.push([x, z]);
    const T = tileAt(x, z), { part } = painter(T), y = heightAt(x, z), clear = cm / 100;
    const yaw = Math.atan2(r.ux, r.uz), half = Math.max(2.6, r.w / 2 + 0.7), top = clear + 0.9, nx = r.uz, nz = -r.ux;
    T.at.push([x, z, 0]);
    for (const sd of [-1, 1]) {
      const cx = x + nx * half * sd, cz = z + nz * half * sd;
      part(new THREE.BoxGeometry(0.45, top + 0.6, 0.45), cx, heightAt(cx, cz) + (top + 0.6) / 2 - 0.3, cz, yaw, C.concrete);
      colliders.cyl(cx, cz, 0.3, heightAt(cx, cz) - 0.2, y + top + 0.3, POST, GROUP);
    }
    part(new THREE.BoxGeometry(half * 2 + 0.45, 0.7, 0.5), x, y + top + 0.05, z, yaw, C.header);
    colliders.obb(x, z, nx, nz, half + 0.25, 0.25, y + top - 0.3, y + top + 0.4, POST, GROUP);
    part(new THREE.BoxGeometry(half * 2 - 0.4, 0.14, 0.08), x, y + clear + 0.05, z, yaw, C.bar);
    for (let k = -2; k <= 2; k++) part(new THREE.BoxGeometry(0.3, 0.145, 0.085), x + nx * k * (half - 0.4) / 2.5, y + clear + 0.05, z + nz * k * (half - 0.4) / 2.5, yaw, C.dark);
    for (const fd of [-1, 1]) {
      const sx = x + r.ux * fd * 0.27 + nx * (half - 1.1), sz = z + r.uz * fd * 0.27 + nz * (half - 1.1), sy = y + top + 0.05;
      const o = (a, b) => [sx + nx * a + r.ux * fd * 0.02, sz + nz * a + r.uz * fd * 0.02, sy + b];
      part(new THREE.BoxGeometry(0.62, 0.62, 0.03), sx, sy, sz, yaw, C.sign);
      for (const [a, b, w, h] of [[-0.1, 0, 0.08, 0.42], [0.02, 0.17, 0.24, 0.07], [0.02, 0.0, 0.24, 0.07], [0.12, 0.085, 0.07, 0.2]]) {
        const [px, pz, py] = o(-a * fd, b);
        part(new THREE.BoxGeometry(w, h, 0.02), px, py, pz, yaw, C.white);
      }
    }
  });

  each('carshare', (x, z, op) => {
    let best = null;
    for (const b of bays) {
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < 9 && (!best || d < best.d)) best = { ...b, d };
    }
    if (!best) {
      const r = nearestRoad(x, z, 25);
      if (!r) return;
      const side = Math.sign((x - r.px) * r.uz - (z - r.pz) * r.ux) || 1, nx = r.uz * side, nz = -r.ux * side, off = r.w / 2 + DEPTH / 2 + 0.3;
      best = { x: r.px + nx * off, z: r.pz + nz * off, ux: r.ux, uz: r.uz, bx: nx, bz: nz, T: tileAt(x, z) };
    }
    const col = SHARE[op] || SHARE[0], { quad, part } = painter(best.T);
    best.T.at.push([best.x, best.z, 0]);
    quad(best.x, best.z, best.bx, best.bz, best.ux, best.uz, DEPTH / 2 - 0.15, BAY / 2 - 0.15, col);
    const px = best.x + best.bx * (DEPTH / 2 + 0.35), pz = best.z + best.bz * (DEPTH / 2 + 0.35), y = heightAt(px, pz), yaw = Math.atan2(-best.bx, -best.bz);
    part(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6), px, y + 1.2, pz, 0, C.pole);
    part(new THREE.BoxGeometry(0.45, 0.6, 0.03), px - best.bx * 0.05, y + 2.05, pz - best.bz * 0.05, yaw, col);
    part(new THREE.BoxGeometry(0.35, 0.08, 0.035), px - best.bx * 0.05, y + 2.15, pz - best.bz * 0.05, yaw, C.white);
    colliders.cyl(px, pz, 0.08, y - 0.1, y + 2.4, POST, GROUP);
  });

  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const meshes = [];
  for (const t of tiles.values()) {
    const props = t.parts.length ? bake(t.parts) : null;
    if (!t.p.length && !props) continue;
    const join = (arr, name) => (props ? [...arr, ...props.attributes[name].array] : arr);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(join(t.p, 'position'), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(join(t.n, 'normal'), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(join(t.c, 'color'), 3));
    g.computeBoundingSphere();
    props?.dispose();
    const m = new THREE.Mesh(g, mat);
    m.name = 'parking';
    m.receiveShadow = true;
    m.visible = false;
    m.userData.at = t.at;
    group.add(m);
    own.objects.push(m);
    meshes.push(m);
  }

  let fx = Infinity, fz = Infinity, rev = -1;
  return {
    ...own,
    update(focus) {
      if (!focus || (Math.abs(focus.x - fx) + Math.abs(focus.z - fz) < 10 && rev === QUALITY.rev)) return;
      fx = focus.x;
      fz = focus.z;
      rev = QUALITY.rev;
      const reach = QUALITY.markRange;
      for (const m of meshes) m.visible = m.userData.at.some(([x, z, r]) => Math.hypot(x - fx, z - fz) < reach + r);
    },
  };
}
