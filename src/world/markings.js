import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { QUALITY } from '../core/quality.js';
import { controllers } from './signals.js';

const TILE = 400;
const Y = 0.125;
const MIN_ROAD = 7;
const WHITE = new THREE.Color('#ecebe4');
const YELLOW = new THREE.Color('#dcb43c');
const DASH = 3, GAP = 6, LINE = 0.12;
const STRIPE = 0.5, PITCH = 1.0, MATCH = 7;
const SURFACE = new THREE.Color('#9b5a47');
const BIKE_LANE = 1.5, SYMBOL = 50;
// A bicycle in metres, x to the rider's right and y ahead: wheel centres, then the frame and the sharrow chevrons as segments.
const WHEELS = [[-0.42, 0.3], [0.42, 0.3]], RIM = 0.27;
const FRAME = [[-0.42, 0.3, 0, 0.3], [0, 0.3, -0.12, 0.72], [-0.12, 0.72, 0.32, 0.72], [0, 0.3, 0.32, 0.72], [0.32, 0.72, 0.42, 0.3], [-0.26, 0.8, 0.02, 0.8], [0.26, 0.86, 0.44, 0.86]];
const CHEVRONS = [[-0.4, 1.25, 0, 1.55], [0, 1.55, 0.4, 1.25], [-0.4, 1.6, 0, 1.9], [0, 1.9, 0.4, 1.6]];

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
 * minor approaches of junctions, yellow centre lines on two-lane roads, cycle lanes and sharrows, and bollard rows where a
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

  const osm = grid(20), W = data.ctl?.walk || [];
  for (let i = 0; i + 5 < W.length; i += 6) {
    const c = { x: W[i], z: W[i + 1], ux: W[i + 2], uz: W[i + 3], w: W[i + 4], m: W[i + 5] };
    osm.add(c.x, c.z, c.x, c.z, c);
  }
  const style = (x, z, ux, uz) => {
    let best = null, bd = MATCH;
    osm.near(x - MATCH, z - MATCH, x + MATCH, z + MATCH, (c) => {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < bd && Math.abs(c.ux * ux + c.uz * uz) > 0.8) { bd = d; best = c; }
    });
    return best ? best.m : 1;
  };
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
        walks.push({ r: s.r, x, z, ux, uz, w: s.r.w, depth, m: style(x, z, ux, uz) });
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

  for (let i = 0; i + 5 < W.length; i += 6) {
    const x = W[i], z = W[i + 1];
    if (W[i + 4] < MIN_ROAD || !W[i + 5] || walks.some((w) => Math.hypot(w.x - x, w.z - z) < 9)) continue;
    walks.push({ r: null, x, z, ux: W[i + 2], uz: W[i + 3], w: W[i + 4], depth: 3, m: W[i + 5] });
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
    if (w.m === 1 || w.m === 3) for (let o = -half + STRIPE / 2; o <= half - STRIPE / 2 + 1e-6; o += PITCH) quad(w.x + nx * o, w.z + nz * o, w.ux, w.uz, w.depth / 2 - (w.m === 3 ? 0.3 : 0), STRIPE / 2, WHITE);
    if (w.m === 4) quad(w.x, w.z, w.ux, w.uz, w.depth / 2, half, SURFACE);
    for (const s of [-1, 1]) {
      const cx = w.x + w.ux * s * (w.depth / 2), cz = w.z + w.uz * s * (w.depth / 2);
      if (w.m === 2 || w.m === 3) quad(cx, cz, w.ux, w.uz, 0.1, half, WHITE);
      if (w.m === 5) for (let o = -half + 0.3; o <= half - 0.3 + 1e-6; o += 1.2) quad(cx + nx * o, cz + nz * o, w.ux, w.uz, 0.1, 0.3, WHITE);
    }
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
      holds.push([node.x, node.z, major / 2 + 2]);
    }
  }
  const roadAt = (x, z) => {
    let best = null, bd = 8;
    segs.near(x - 8, z - 8, x + 8, z + 8, (s) => {
      const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - s.ax - dx * t, z - s.az - dz * t);
      if (d < bd) { bd = d; best = s.r; }
    });
    return best;
  };
  // A stop line (or a give-way row of triangles pointing at the traffic) across the lanes coming along (hx, hz), kept behind any crosswalk.
  const line = (x, z, hx, hz, w, one, give) => {
    const rx = -hz, rz = hx;
    for (const k of walks) {
      const a = (k.x - x) * hx + (k.z - z) * hz, lat = Math.abs((k.x - x) * rx + (k.z - z) * rz);
      if (lat < w && a > -(k.depth / 2 + 1) && a < k.depth / 2 + 1.5) { x += hx * (a - k.depth / 2 - 1); z += hz * (a - k.depth / 2 - 1); }
    }
    const inner = one ? -w / 2 + 0.25 : 0.2, outer = w / 2 - 0.25, mid = (inner + outer) / 2;
    holds.push([x, z, 2]);
    if (!give) return quad(x + rx * mid, z + rz * mid, hx, hz, 0.25, (outer - inner) / 2, WHITE);
    for (let o = inner + 0.3; o <= outer - 0.3 + 1e-6; o += 0.9) {
      const cx = x + rx * o, cz = z + rz * o;
      B(cx, cz).poly([[cx - rx * 0.3, Y, cz - rz * 0.3], [cx + rx * 0.3, Y, cz + rz * 0.3], [cx - hx * 0.6, Y, cz - hz * 0.6]], up, WHITE);
    }
  };
  const S = data.ctl?.stop || [], G = data.ctl?.give || [];
  for (let i = 0; i + 4 < S.length; i += 5) {
    const r = roadAt(S[i], S[i + 1]);
    if (r) line(S[i], S[i + 1], S[i + 2], S[i + 3], r.w, !!r.o, false);
  }
  for (let i = 0; i + 3 < G.length; i += 4) {
    const r = roadAt(G[i], G[i + 1]);
    if (r) line(G[i], G[i + 1], G[i + 2], G[i + 3], r.w, !!r.o, true);
  }
  for (const J of controllers(data.ctl)) {
    for (const [ax, az, ux, uz, w, inbound] of J.legs) {
      if (!inbound || w < MIN_ROAD) continue;
      const one = J.legs.some((o) => !o[5] && o[2] * ux + o[3] * uz > 0.9);
      const along = Math.max(J.ped ? 3 : 4, J.r - ((ax - J.x) * ux + (az - J.z) * uz));
      line(ax + ux * along, az + uz * along, -ux, -uz, w, one, false);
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

  // Cycle lanes (roads[].c, [left, right] of the line): a solid line BIKE_LANE in from the kerb and a bicycle every SYMBOL m,
  // or a sharrow in the middle of a shared lane, both facing the traffic on that side and gapped at junctions and crosswalks.
  const seg = (x, z, fx, fz, ax, ay, bx, by, stretch) => {
    const rx = -fz, rz = fx, px = x + rx * ax + fx * ay * stretch, pz = z + rz * ax + fz * ay * stretch;
    const qx = x + rx * bx + fx * by * stretch, qz = z + rz * bx + fz * by * stretch, l = Math.hypot(qx - px, qz - pz);
    if (l > 0.01) quad((px + qx) / 2, (pz + qz) / 2, (qx - px) / l, (qz - pz) / l, l / 2 + 0.04, 0.045, WHITE);
  };
  const bike = (x, z, fx, fz, shared) => {
    const st = 2;
    for (const [cx, cy] of WHEELS) {
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2, b = ((k + 1) / 10) * Math.PI * 2;
        seg(x, z, fx, fz, cx + Math.cos(a) * RIM, cy + (Math.sin(a) * RIM) / st, cx + Math.cos(b) * RIM, cy + (Math.sin(b) * RIM) / st, st);
      }
    }
    for (const s of FRAME) seg(x, z, fx, fz, ...s, st);
    if (shared) for (const s of CHEVRONS) seg(x, z, fx, fz, ...s, st);
  };
  for (const r of roads) {
    if (!r.c) continue;
    const sides = [[-1, r.c[0]], [1, r.c[1]]].filter(([, k]) => k);
    let s = 0;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az, len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const ux = dx / len, uz = dz / len, nx = -uz, nz = ux;
      for (const [side, kind] of sides) {
        const ahead = r.o ? r.o : side, fx = ux * ahead, fz = uz * ahead;
        if (kind === 1) {
          const o = side * (r.w / 2 - BIKE_LANE);
          for (let u = 0; u < len; u += 2) {
            const v = Math.min(len, u + 2), cx = ax + ux * (u + v) / 2 + nx * o, cz = az + uz * (u + v) / 2 + nz * o;
            if (calm(cx, cz)) quad(cx, cz, ux, uz, (v - u) / 2 + 0.02, 0.075, WHITE);
          }
        }
        const o = side * (kind === 1 ? r.w / 2 - BIKE_LANE / 2 : Math.max(1.2, r.w / 2 - 1.6));
        for (let u = (SYMBOL / 2 - (s % SYMBOL) + SYMBOL) % SYMBOL; u < len; u += SYMBOL) {
          const cx = ax + ux * u + nx * o, cz = az + uz * u + nz * o;
          if (calm(cx, cz) && calm(cx + fx * 4, cz + fz * 4) && calm(cx - fx * 2, cz - fz * 2)) bike(cx - fx, cz - fz, fx, fz, kind === 2);
        }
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
