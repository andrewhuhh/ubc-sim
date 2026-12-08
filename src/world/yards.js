import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { QUALITY } from '../core/quality.js';
import { heightAt } from './terrain.js';
import { colliders, POST } from './colliders.js';
import { tag } from './props.js';
import { addHedge } from './vegetation.js';
import { uploadOnce } from '../render/canvasart.js';
import { claimUpload, takeTurn, until } from '../core/framebudget.js';

const SLABS = ['#a29e96', '#918e88', '#6a6c6f', '#b2ab9f', '#7d7a75'].map((c) => new THREE.Color(c));
const LIFT = 0.09, VERGE = 1.8, PANEL = 2.4, CELL = 64, ROWS = 8, TEX = 1024, PAD = 6 / TEX;
/** Yard cells built a frame in play (ms); a cell's fences show once built, when their upload fits the frame's allowance. */
const BUILD_MS = 1, STEP = 4;
const ROW = { picket: 0, iron: 1, boards: 2, stone: 3, solid: 5 };
const tints = (list) => list.map((c) => new THREE.Color(c));
const STYLES = {
  picket: { h: 1.05, row: ROW.picket, cut: true, post: 0.09, kind: 'fence', tints: tints(['#f4f2ec', '#efe9dc', '#e6e2d6', '#dfe6e4']) },
  iron: { h: 1.3, row: ROW.iron, cut: true, post: 0.06, kind: null, tints: tints(['#24262a', '#1d2a24', '#2c2622']) },
  privacy: { h: 1.8, row: ROW.boards, thick: 0.05, post: 0.1, kind: 'fence', tints: tints(['#9a7b5a', '#7d6a55', '#b39270', '#8c8f8a', '#6e5a48']) },
  stone: { h: 0.85, row: ROW.stone, thick: 0.36, kind: null, tints: tints(['#b7afa2', '#a39b90', '#c4bba9', '#9a8f84']) },
  hedge: { h: 1.5, thick: 0.8, tints: tints(['#b7afa2']) },
};
const OSM_FENCES = ['privacy', 'picket', 'iron'];
const vOf = (row, t) => 1 - (row + 1) / ROWS + PAD + t * (1 / ROWS - 2 * PAD);
const SOLID_UV = [0.5, vOf(ROW.solid, 0.5)];

function atlas() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = TEX;
  const g = cv.getContext('2d'), R = TEX / ROWS;
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const y0 = (row) => row * R;
  for (let i = 0; i < 16; i++) {
    const x = i * 64 + 18, w = 28, top = y0(ROW.picket) + 8;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(x, top + 14);
    g.lineTo(x + w / 2, top);
    g.lineTo(x + w, top + 14);
    g.lineTo(x + w, y0(ROW.picket) + R - 4);
    g.lineTo(x, y0(ROW.picket) + R - 4);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.08)';
    g.fillRect(x + w - 5, top + 14, 5, R - 26);
  }
  g.fillStyle = '#ffffff';
  for (const f of [0.32, 0.78]) g.fillRect(0, y0(ROW.picket) + R * f, TEX, 9);
  for (let x = 6; x < TEX; x += 32) {
    g.fillRect(x, y0(ROW.iron) + 16, 6, R - 22);
    g.beginPath();
    g.moveTo(x - 4, y0(ROW.iron) + 18);
    g.lineTo(x + 3, y0(ROW.iron) + 4);
    g.lineTo(x + 10, y0(ROW.iron) + 18);
    g.fill();
  }
  for (const f of [0.2, 0.88]) g.fillRect(0, y0(ROW.iron) + R * f, TEX, 7);
  g.fillStyle = '#d8d8d8';
  g.fillRect(0, y0(ROW.boards), TEX, R);
  for (let x = 0; x < TEX; x += 43) {
    g.fillStyle = 'rgba(255,255,255,' + (0.1 + rnd() * 0.25) + ')';
    g.fillRect(x + 2, y0(ROW.boards), 39, R);
    g.fillStyle = 'rgba(40,30,20,0.5)';
    g.fillRect(x, y0(ROW.boards), 2, R);
  }
  for (let k = 0; k < 400; k++) {
    g.fillStyle = 'rgba(60,40,20,0.08)';
    g.fillRect(rnd() * TEX, y0(ROW.boards) + rnd() * R, 1, 6 + rnd() * 20);
  }
  g.fillStyle = '#8a8580';
  g.fillRect(0, y0(ROW.stone), TEX, R);
  for (let row = 0, y = y0(ROW.stone) + 2; y < y0(ROW.stone) + R - 8; y += 30, row++) {
    for (let x = -(row % 2) * 30; x < TEX; ) {
      const w = 40 + rnd() * 40, v = 200 + rnd() * 50;
      g.fillStyle = 'rgb(' + v + ',' + (v - 4) + ',' + (v - 10) + ')';
      g.fillRect(x + 3, y + 3, w - 6, 24);
      x += w;
    }
  }
  g.fillStyle = '#ffffff';
  g.fillRect(0, y0(ROW.solid), TEX, R);
  const t = uploadOnce(new THREE.CanvasTexture(cv));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

class Mesher {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; }
  get count() { return this.pos.length / 3; }
  tri(a, b, c, n, ua, ub, uc, col) {
    for (const [p, u] of [[a, ua], [b, ub], [c, uc]]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(n[0], n[1], n[2]);
      this.uv.push(u[0], u[1]);
      this.col.push(col.r, col.g, col.b);
    }
  }
  quad(a, b, c, d, n, ua, ub, uc, ud, col) {
    this.tri(a, b, c, n, ua, ub, uc, col);
    this.tri(a, c, d, n, ua, uc, ud, col);
  }
  /** A slab from a to b (ground heights ya, yb) of height h and thickness t, its long faces textured from row. */
  slab(a, b, ya, yb, h, t, row, col, top = row, uLen = 1) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, nx = uz * t / 2, nz = -ux * t / 2;
    const P = (p, s, y) => [p[0] + nx * s, y, p[1] + nz * s];
    const v0 = vOf(row, 0), v1 = vOf(row, 1);
    for (const s of [1, -1]) this.quad(P(a, s, ya), P(b, s, yb), P(b, s, yb + h), P(a, s, ya + h), [uz * s, 0, -ux * s], [0, v0], [uLen, v0], [uLen, v1], [0, v1], col);
    const tv = vOf(top, 0.5), tc = top === ROW.solid ? col.clone().multiplyScalar(1.08) : col;
    this.quad(P(a, 1, ya + h), P(b, 1, yb + h), P(b, -1, yb + h), P(a, -1, ya + h), [0, 1, 0], [0, tv], [uLen, tv], [uLen, tv], [0, tv], tc);
  }
  post(p, y, h, w, col) {
    const a = [p[0] - w / 2, p[1]], b = [p[0] + w / 2, p[1]];
    this.slab(a, b, y - 0.1, y - 0.1, h + 0.1, w, ROW.solid, col, ROW.solid, 0);
    for (const s of [-1, 1]) {
      const x = p[0] + (s * w) / 2;
      this.quad([x, y - 0.1, p[1] - w / 2], [x, y - 0.1, p[1] + w / 2], [x, y + h, p[1] + w / 2], [x, y + h, p[1] - w / 2], [s, 0, 0], SOLID_UV, SOLID_UV, SOLID_UV, SOLID_UV, col);
    }
  }
  /** The attributes as typed arrays, one a step. */
  *arrays() {
    const out = {};
    for (const [name, a] of [['position', this.pos], ['normal', this.nor], ['uv', this.uv], ['color', this.col]]) {
      out[name] = new Float32Array(a);
      yield;
    }
    return out;
  }
}

/**
 * Lot dressing from data/lots.json: driveways (one merged mesh) and property gating, the back-yard fences, gates and
 * the OSM fences and walls in residential zones (OSM hedges are world/vegetation.js's). Fences are built per 64 m cell
 * near the focus, a mesh each; picket and privacy panels are breakable (world/propdata.js fence), iron and
 * stone are hard. Hedge lots plant soft hedges through addHedge. Gates stand open, so they are walk-through.
 */
export function addYards({ lots, group }) {
  const pos = [], col = [];
  const vert = (x, z, c) => { pos.push(x, heightAt(x, z) + LIFT, z); col.push(c.r, c.g, c.b); };
  lots.list.forEach((lot, i) => {
    const d = lot.drive;
    if (!d) return;
    const c = SLABS[(i * 7 + lot.ring.length) % SLABS.length], p = d.p.slice(), hw = d.w / 2;
    const L0 = Math.hypot(p[2] - p[0], p[3] - p[1]) || 1;
    p[0] -= ((p[2] - p[0]) / L0) * VERGE;
    p[1] -= ((p[3] - p[1]) / L0) * VERGE;
    for (let k = 0; k + 3 < p.length; k += 2) {
      const ax = p[k], az = p[k + 1], L = Math.hypot(p[k + 2] - ax, p[k + 3] - az);
      if (L < 0.05) continue;
      const ux = (p[k + 2] - ax) / L, uz = (p[k + 3] - az) / L, nx = -uz * hw, nz = ux * hw, n = Math.ceil(L / 2);
      for (let s = 0; s < n; s++) {
        const x0 = ax + ux * (L * s) / n, z0 = az + uz * (L * s) / n, x1 = ax + ux * (L * (s + 1)) / n, z1 = az + uz * (L * (s + 1)) / n;
        for (const [x, z] of [[x0 - nx, z0 - nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz], [x0 + nx, z0 + nz], [x1 + nx, z1 + nz]]) vert(x, z, c);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const drives = new THREE.Mesh(g, paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })));
  drives.receiveShadow = true;
  drives.name = 'driveways';
  group.add(drives);

  const runs = new Map(), put = (k, v) => (runs.get(k) || runs.set(k, []).get(k)).push(v);
  const cellOf = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
  const addRun = (p, style, tint) => {
    for (let k = 0; k + 3 < p.length; k += 2) {
      const ax = p[k], az = p[k + 1], bx = p[k + 2], bz = p[k + 3], L = Math.hypot(bx - ax, bz - az);
      if (L < 0.3) continue;
      const n = Math.ceil(L / PANEL);
      for (let s = 0; s < n; s++) {
        const a = [ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n], b = [ax + ((bx - ax) * (s + 1)) / n, az + ((bz - az) * (s + 1)) / n];
        put(cellOf((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), { a, b, style, tint, end: s === n - 1 && k + 4 >= p.length });
      }
    }
  };
  lots.list.forEach((lot, i) => {
    const S = STYLES[lot.style] || STYLES.privacy, tint = S.tints[(i * 13 + 5) % S.tints.length];
    for (const f of lot.fence) {
      if (lot.style === 'hedge') addHedge(f, { height: S.h, width: S.thick });
      else addRun(f, lot.style, tint);
    }
    for (const [x, z, ux, uz, w] of lot.gates) put(cellOf(x, z), { gate: true, x, z, ux, uz, w, style: lot.style, tint });
  });
  (lots.barriers || []).forEach((bar, i) => {
    if (bar.t === 'hedge') return;
    const style = bar.t === 'wall' ? 'stone' : OSM_FENCES[i % OSM_FENCES.length], S = STYLES[style];
    addRun(bar.p, style, S.tints[i % S.tints.length]);
  });

  const map = atlas();
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 }));
  const depth = new THREE.MeshDepthMaterial({ map, alphaTest: 0.5, depthPacking: THREE.RGBADepthPacking });
  const fences = new THREE.Group();
  fences.name = 'yard-fences';
  group.add(fences);
  /** Adds a fence mesh to the group. The first, left empty, is the one the boot warm-up draws, so the programs and atlas are on the GPU before a cell shows. */
  const cellMesh = (geo) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    m.customDepthMaterial = depth;
    m.frustumCulled = false;
    fences.add(m);
    return m;
  };
  cellMesh(new THREE.BufferGeometry());

  const built = new Map(), jobs = new Map(), shownCells = new Map(), downed = new Map();
  /** A cell's fence geometry and panels, in steps of STEP runs. */
  function* building(key) {
    const M = new Mesher(), panels = [], solids = [], list = runs.get(key) || [];
    for (let n = 0; n < list.length; n++) {
      if (n % STEP === STEP - 1) yield;
      const it = list[n], S = STYLES[it.style];
      if (it.gate) {
        const hx = it.x - it.ux * it.w / 2, hz = it.z - it.uz * it.w / 2, y = heightAt(it.x, it.z), a = 1.2;
        const dx = it.ux * Math.cos(a) - it.uz * Math.sin(a), dz = it.uz * Math.cos(a) + it.ux * Math.sin(a);
        const leaf = it.style === 'privacy' || it.style === 'picket' ? it.style : 'iron', L = STYLES[leaf];
        const tip = [hx + dx * it.w, hz + dz * it.w];
        if (L.cut) M.slab([hx, hz], tip, y + 0.05, y + 0.05, Math.min(L.h, 1.2), 0.001, L.row, it.tint, L.row, it.w / PANEL);
        else M.slab([hx, hz], tip, y + 0.05, y + 0.05, 1.5, L.thick, L.row, it.tint, ROW.solid, it.w / PANEL);
        for (const s of [-1, 1]) M.post([it.x + (s * it.ux * it.w) / 2, it.z + (s * it.uz * it.w) / 2], y, Math.max(1.2, Math.min(S.h, 1.6)) + 0.1, 0.12, it.style === 'hedge' || it.style === 'stone' ? STYLES.stone.tints[0] : it.tint);
        continue;
      }
      const { a, b } = it, ya = heightAt(a[0], a[1]), yb = heightAt(b[0], b[1]), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const v0 = M.count;
      if (S.cut) {
        M.slab(a, b, ya + 0.05, yb + 0.05, S.h, 0.001, S.row, it.tint, S.row, L / PANEL);
        M.post(a, ya, S.h + 0.1, S.post, it.tint);
        if (it.end) M.post(b, yb, S.h + 0.1, S.post, it.tint);
      } else {
        M.slab(a, b, ya - 0.1, yb - 0.1, S.h + 0.1, S.thick, S.row, it.tint, ROW.solid, L / PANEL);
        if (S.post) {
          M.post(a, ya, S.h + 0.08, S.post, it.tint.clone().multiplyScalar(0.85));
          if (it.end) M.post(b, yb, S.h + 0.08, S.post, it.tint.clone().multiplyScalar(0.85));
        }
      }
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, y = Math.min(ya, yb);
      const hw = Math.max(0.06, (S.thick || 0) / 2);
      const p = { v0, v1: M.count, mx, y, mz, ux, uz, L, h: S.h, hw };
      (S.kind === 'fence' ? panels : solids).push(p);
    }
    yield;
    return { arrays: yield* M.arrays(), panels, solids };
  }
  const setPanel = (key, i, on) => {
    const m = shownCells.get(key), p = built.get(key)?.panels[i];
    if (!m || !p) return;
    const attr = m.geometry.attributes.position, src = built.get(key).arrays.position;
    for (let v = p.v0; v < p.v1; v++) {
      if (on) attr.setXYZ(v, src[v * 3], src[v * 3 + 1], src[v * 3 + 2]);
      else attr.setXYZ(v, p.mx, p.y - 50, p.mz);
    }
    attr.needsUpdate = true;
  };
  const register = (key) => {
    const { panels, solids, arrays } = built.get(key), grp = 'yard:' + key;
    for (const s of solids) colliders.obb(s.mx, s.mz, s.ux, s.uz, s.L / 2, s.hw, s.y - 0.3, s.y + s.h, POST, grp);
    panels.forEach((p, i) => {
      const id = key + ':' + i;
      const shape = colliders.obb(p.mx, p.mz, p.ux, p.uz, p.L / 2, p.hw, p.y - 0.3, p.y + p.h, POST, grp);
      const down = downed.get(id);
      if (down) {
        down.shapes = [shape];
        shape.c = down;
        colliders.knock(shape);
        return;
      }
      const make = () => {
        const geo = new THREE.BufferGeometry();
        for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) {
          const a = arrays[name].slice(p.v0 * size, p.v1 * size);
          if (name === 'position') for (let k = 0; k < a.length; k += 3) { a[k] -= p.mx; a[k + 1] -= p.y; a[k + 2] -= p.mz; }
          geo.setAttribute(name, new THREE.BufferAttribute(a, size));
        }
        return new THREE.Mesh(geo, mat);
      };
      tag([shape], 'fence', {
        x: p.mx, y: p.y, z: p.mz, h: p.h, m: new THREE.Matrix4().makeTranslation(p.mx, p.y, p.mz), axis: [p.ux, p.uz], rest: Math.PI / 2 - 0.04, model: 'yard:' + id, make,
        drop: (obj) => obj.geometry.dispose(),
        hide: () => { downed.set(id, shape.c); setPanel(key, i, false); },
        show: () => { downed.delete(id); setPanel(key, i, true); },
      });
    });
  };
  const cellBytes = (k) => Object.values(built.get(k).arrays).reduce((n, a) => n + a.byteLength, 0);
  const show = (k) => {
    const { arrays } = built.get(k), geo = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) geo.setAttribute(name, new THREE.BufferAttribute(name === 'position' ? arrays.position.slice() : arrays[name], size));
    shownCells.set(k, cellMesh(geo));
    register(k);
    for (const id of downed.keys()) {
      const j = id.lastIndexOf(':');
      if (id.slice(0, j) === k) setPanel(k, Number(id.slice(j + 1)), false);
    }
  };
  const hide = (k) => {
    const m = shownCells.get(k);
    fences.remove(m);
    m.geometry.dispose();
    shownCells.delete(k);
    colliders.remove('yard:' + k);
  };

  let shown = null, going = null;
  const R = QUALITY.yardCells;
  return {
    drives,
    fences,
    update(focus) {
      if (!focus) return;
      const ix = Math.floor(focus.x / CELL), iz = Math.floor(focus.z / CELL), want = ix + ',' + iz;
      if (want === shown) return;
      if (want !== going && shown !== null && !takeTurn()) return;
      going = want;
      const keep = new Set();
      for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) if (runs.has(ix + i + ',' + (iz + j))) keep.add(ix + i + ',' + (iz + j));
      const end = shown === null ? Infinity : until(BUILD_MS);
      for (const k of keep) {
        if (built.has(k)) continue;
        if (!jobs.has(k)) jobs.set(k, building(k));
        for (let step; ;) {
          if (performance.now() > end) return;
          if ((step = jobs.get(k).next()).done) {
            built.set(k, step.value);
            jobs.delete(k);
            break;
          }
        }
      }
      for (const k of [...shownCells.keys()]) if (!keep.has(k)) hide(k);
      for (const k of keep) {
        if (shownCells.has(k)) continue;
        if (shown !== null && (performance.now() > end || !claimUpload(cellBytes(k)))) return;
        show(k);
      }
      shown = want;
      for (const map of [built, jobs]) {
        for (const k of map.keys()) {
          const [x, z] = k.split(',').map(Number);
          if (Math.abs(x - ix) > R + 3 || Math.abs(z - iz) > R + 3) map.delete(k);
        }
      }
    },
  };
}
