import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { QUALITY } from '../core/quality.js';

const TILE = 400;
const Y = 0.125;
const MIN_ROAD = 7;
const WHITE = new THREE.Color('#ecebe4');
const YELLOW = new THREE.Color('#dcb43c');
const DASH = 3, GAP = 6, LINE = 0.12;
const STRIPE = 0.5, PITCH = 1.0;

const key = (x, z) => Math.round(x * 2) + ',' + Math.round(z * 2);

function grid(cell) {
  const cells = new Map();
  return {
    add(minx, minz, maxx, maxz, v) {
      for (let ix = Math.floor(minx / cell); ix <= Math.floor(maxx / cell); ix++) {
        for (let iz = Math.floor(minz / cell); iz <= Math.floor(maxz / cell); iz++) {
          const k = ix * 65536 + iz;
          let a = cells.get(k);
          if (!a) cells.set(k, (a = []));
          a.push(v);
        }
      }
    },
    near(minx, minz, maxx, maxz, fn) {
      const seen = new Set();
      for (let ix = Math.floor(minx / cell); ix <= Math.floor(maxx / cell); ix++) {
        for (let iz = Math.floor(minz / cell); iz <= Math.floor(maxz / cell); iz++) {
          for (const v of cells.get(ix * 65536 + iz) || []) if (!seen.has(v)) { seen.add(v); fn(v); }
        }
      }
    },
  };
}

function cross(ax, az, bx, bz, cx, cz, dx, dz) {
  const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz, den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((cx - ax) * sz - (cz - az) * sx) / den, u = ((cx - ax) * rz - (cz - az) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

/** Road junctions: every road vertex shared by three or more legs. */
function junctions(roads) {
  const nodes = new Map();
  for (const r of roads) {
    const n = r.p.length / 2;
    for (let i = 0; i < n; i++) {
      const k = key(r.p[i * 2], r.p[i * 2 + 1]);
      let node = nodes.get(k);
      if (!node) nodes.set(k, (node = { x: r.p[i * 2], z: r.p[i * 2 + 1], legs: [] }));
      if (i > 0) node.legs.push({ r, i, dir: -1 });
      if (i < n - 1) node.legs.push({ r, i, dir: 1 });
    }
  }
  for (const [k, node] of nodes) if (node.legs.length < 3) nodes.delete(k);
  return nodes;
}

/**
 * Road paint from the street data: zebra crosswalks where a footway crosses a road, stop bars on the
 * minor approaches of junctions, yellow centre lines on two-lane roads, and bollard rows where a
 * pedestrian mall meets a road (handed to furniture as extra items). Drawn as draped, merged meshes
 * in large tiles that show only near the player.
 */
export function addMarkings(data, group, drape) {
  const roads = data.roads.filter((r) => r.t === 'road');
  const wide = roads.filter((r) => r.w >= MIN_ROAD);
  const segs = grid(40);
  for (const r of wide) {
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const s = { r, ax: r.p[i], az: r.p[i + 1], bx: r.p[i + 2], bz: r.p[i + 3] };
      segs.add(Math.min(s.ax, s.bx), Math.min(s.az, s.bz), Math.max(s.ax, s.bx), Math.max(s.az, s.bz), s);
    }
  }

  const walks = [];
  const props = [];
  for (const p of data.roads) {
    if ((p.t !== 'path' && p.t !== 'steps') || p.w < 2.6) continue;
    for (let i = 0; i + 3 < p.p.length; i += 2) {
      const ax = p.p[i], az = p.p[i + 1], bx = p.p[i + 2], bz = p.p[i + 3];
      const pl = Math.hypot(bx - ax, bz - az);
      if (pl < 0.01) continue;
      segs.near(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), (s) => {
        const t = cross(ax, az, bx, bz, s.ax, s.az, s.bx, s.bz);
        if (t === null) return;
        const sl = Math.hypot(s.bx - s.ax, s.bz - s.az);
        if (sl < 0.01) return;
        const ux = (s.bx - s.ax) / sl, uz = (s.bz - s.az) / sl, px = (bx - ax) / pl, pz = (bz - az) / pl;
        const sin = Math.abs(ux * pz - uz * px);
        if (sin < 0.55) return;
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        if (walks.some((w) => w.r === s.r && Math.hypot(w.x - x, w.z - z) < 9)) return;
        const depth = Math.min(4.5, Math.max(3, p.w * 0.8));
        walks.push({ r: s.r, x, z, ux, uz, w: s.r.w, depth });
        if (p.t !== 'path' || p.w < 5) return;
        const reach = s.r.w / 2 / sin + 1.1, n = Math.max(2, Math.round(p.w / 1.7));
        for (const side of [-1, 1]) {
          const cx = x + px * reach * side, cz = z + pz * reach * side;
          for (let k = 0; k < n; k++) {
            const o = (k - (n - 1) / 2) * (p.w - 0.8) / Math.max(1, n - 1);
            props.push({ k: 'bollard', x: cx - pz * o, z: cz + px * o, h: Math.atan2(px, pz), n: 0, hand: 'mall' });
          }
        }
      });
    }
  }

  const tiles = new Map();
  const B = (x, z) => {
    const k = Math.floor(x / TILE) * 65536 + Math.floor(z / TILE);
    let t = tiles.get(k);
    if (!t) {
      t = { p: [], n: [], c: [], x: (Math.floor(x / TILE) + 0.5) * TILE, z: (Math.floor(z / TILE) + 0.5) * TILE };
      t.d = drape(t);
      tiles.set(k, t);
    }
    return t.d;
  };
  const up = [0, 1, 0];
  const quad = (cx, cz, ux, uz, hl, hw, col) => {
    const nx = -uz, nz = ux;
    B(cx, cz).poly([
      [cx - ux * hl - nx * hw, Y, cz - uz * hl - nz * hw],
      [cx + ux * hl - nx * hw, Y, cz + uz * hl - nz * hw],
      [cx + ux * hl + nx * hw, Y, cz + uz * hl + nz * hw],
      [cx - ux * hl + nx * hw, Y, cz - uz * hl + nz * hw],
    ], up, col);
  };

  for (const w of walks) {
    const nx = -w.uz, nz = w.ux, half = w.w / 2 - 0.35;
    for (let o = -half + STRIPE / 2; o <= half - STRIPE / 2 + 1e-6; o += PITCH) quad(w.x + nx * o, w.z + nz * o, w.ux, w.uz, w.depth / 2, STRIPE / 2, WHITE);
  }

  const nodes = junctions(roads);
  const holds = [];
  for (const node of nodes.values()) {
    for (const leg of node.legs) {
      const { r, i, dir } = leg;
      if (r.w < 6) continue;
      const others = node.legs.filter((l) => l.r !== r).map((l) => l.r.w);
      const major = Math.max(...others, 0);
      if (major < r.w) continue;
      const j = i + dir, ox = r.p[j * 2] - node.x, oz = r.p[j * 2 + 1] - node.z, len = Math.hypot(ox, oz);
      if (len < 0.01) continue;
      const ux = ox / len, uz = oz / len;
      let d = major / 2 + 1.5;
      for (const w of walks) {
        if (w.r !== r) continue;
        const along = (w.x - node.x) * ux + (w.z - node.z) * uz, off = Math.abs((w.x - node.x) * -uz + (w.z - node.z) * ux);
        if (along > 0 && along < d + w.depth + 4 && off < r.w) d = Math.max(d, along + w.depth / 2 + 1);
      }
      holds.push([node.x, node.z, major / 2 + 2]);
      if (d > len - 1) continue;
      const rx = uz, rz = -ux, inner = 0.2, outer = r.w / 2 - 0.25, mid = (inner + outer) / 2;
      quad(node.x + ux * d + rx * mid, node.z + uz * d + rz * mid, ux, uz, 0.25, (outer - inner) / 2, WHITE);
    }
  }
  const quiet = grid(30);
  for (const h of holds) quiet.add(h[0] - h[2], h[1] - h[2], h[0] + h[2], h[1] + h[2], h);
  for (const w of walks) quiet.add(w.x - 4, w.z - 4, w.x + 4, w.z + 4, [w.x, w.z, w.depth / 2 + 1.5]);
  const calm = (x, z) => {
    let hit = false;
    quiet.near(x, z, x, z, (h) => { if (!hit && Math.hypot(h[0] - x, h[1] - z) < h[2]) hit = true; });
    return !hit;
  };

  for (const r of wide) {
    const double = r.w >= 11;
    let s = 0;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az, len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const ux = dx / len, uz = dz / len;
      const step = double ? 2 : DASH + GAP, piece = double ? 2 : DASH;
      let u = (step - (s % step)) % step;
      for (; u + piece <= len; u += step) {
        const cx = ax + ux * (u + piece / 2), cz = az + uz * (u + piece / 2);
        if (!calm(cx, cz)) continue;
        if (double) for (const o of [-0.14, 0.14]) quad(cx - uz * o, cz + ux * o, ux, uz, piece / 2 + 0.02, LINE / 2, YELLOW);
        else quad(cx, cz, ux, uz, piece / 2, LINE / 2, YELLOW);
      }
      s += len;
    }
  }

  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const meshes = [];
  for (const t of tiles.values()) {
    if (!t.p.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(t.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(t.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(t.c, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    m.visible = false;
    m.name = 'markings';
    group.add(m);
    meshes.push({ m, x: t.x, z: t.z });
  }

  let fx = Infinity, fz = Infinity;
  let rev = -1;
  return {
    props,
    crosswalks: walks.length,
    update(focus) {
      if (!focus || (Math.abs(focus.x - fx) + Math.abs(focus.z - fz) < 10 && rev === QUALITY.rev)) return;
      fx = focus.x;
      fz = focus.z;
      rev = QUALITY.rev;
      const reach = QUALITY.markRange + TILE / 2;
      for (const t of meshes) t.m.visible = Math.abs(t.x - fx) < reach && Math.abs(t.z - fz) < reach;
    },
  };
}
