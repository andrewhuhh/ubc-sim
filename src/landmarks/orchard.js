import * as THREE from 'three';
import { baseOf, heightAt, GROUND } from '../world/terrain.js';
import { colliders, ARCH } from '../world/colliders.js';
import { reserve, LANDMARK } from '../world/clear.js';
import { skinnedMaterial } from '../buildings/materials.js';
import { SKIN } from '../buildings/materialdata.js';
import { paintedDoors } from '../buildings/doors.js';
import { roofParts } from '../buildings/buildkit.js';
import { tiled } from '../render/far.js';
import { inside, edges } from './shapes.js';

// Orchard Commons (Perkins+Will, 2016): Braeburn House and Bartlett House, two slab towers clad in white precast fins
// whose computed, twisting widths open and close the dark glazing slots between them, each with dark metal-panel ends
// and a dark core rising over the roof at its far end, over a low glazed commons podium (the Open Kitchen dining hall,
// its glulam columns behind the glass) that wraps Bartlett's base, the four-storey Vantage College block (grey frame,
// louvred glazing, a dark brick core, its upper floors overhanging a wood soffit) and a glazed link to Braeburn, round a
// lawn court with stepped seating (photos: Perkins+Will, Brett Ryan Studios, Wikimedia Commons "Orchard Commons at the
// University of British Columbia 2016"). The four OSM blocks are drawn here (shell) on the axes of Bartlett's longest
// wall, which every one of them follows; heights stay measured (tools/data/heights.json): the podium's 20.1 m is the
// Vantage block, and the rest of the podium stands at its interior's three levels (places/orchard-commons.js), which
// open at grade at its Agronomy Road door (b.door) rather than over the highest ground under the footprint.

const A = { storey: 2.9, sill: 0.55, lobby: 5.2, cap: 0.9, fin: 0.45, bay: 3.0, end: 3.2, core: 3.4, coreLen: 8, pod: 12.2, podCap: 0.6, wall: 0.6 };
const GROUP = 'landmark:orchard';
const PODIUM = { id: 1060, at: [-470.8, 20.4] }, LINK = { id: 6054, at: [-515.7, -29.7] };
// The Vantage College block in the frame of Bartlett's longest wall (u along it from its north end, v across, west):
// the podium's wing off Bartlett's south end on the court side, along Agronomy Road, with its dark brick core on the
// faces along u up to brick.
const VANTAGE = { u: [49.15, 67.15], v: [9.4, 48.05], brick: 55, ground: 6, soffit: 4.6, floors: [10.6, 15.2] };
const SEATS = { u: 49.1, v: [14, 34], steps: 4, rise: 0.45, tread: 1.2 };

const centre = (p) => { let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } return [(x * 2) / p.length, (z * 2) / p.length]; };
const near = (b, [x, z]) => { const [cx, cz] = centre(b.p); return Math.hypot(cx - x, cz - z) < 5; };
const xz = (p) => [p[0], p[2]];
const hash = (i) => { const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };

/** The frame of ring p's longest wall: origin at its start, u along it, v across. */
export function frameOf(p) {
  let e = null;
  for (const f of edges(p)) if (!e || f.len > e.len) e = f;
  const o = { x: e.mx - (e.ux * e.len) / 2, z: e.mz - (e.uz * e.len) / 2, a: Math.atan2(e.uz, e.ux) }, c = Math.cos(o.a), s = Math.sin(o.a);
  o.W = (u, v) => [o.x + c * u - s * v, o.z + s * u + c * v];
  o.L = (x, z) => [(x - o.x) * c + (z - o.z) * s, -(x - o.x) * s + (z - o.z) * c];
  return o;
}

/** Ring p's edges, each with its runs along it: [s0, s1, what stands outside] ('open' or the record next to it). */
function runs(p, others) {
  return edges(p).map((e) => {
    const out = [], ax = e.mx - (e.ux * e.len) / 2, az = e.mz - (e.uz * e.len) / 2, n = Math.max(1, Math.round(e.len / 0.5));
    for (let i = 0; i < n; i++) {
      const s = ((i + 0.5) * e.len) / n, x = ax + e.ux * s + e.nx * 0.6, z = az + e.uz * s + e.nz * 0.6;
      const by = others.find((b) => inside(b.p, x, z)) || 'open', last = out[out.length - 1];
      if (last && last[2] === by) last[1] = ((i + 1) * e.len) / n;
      else out.push([(i * e.len) / n, ((i + 1) * e.len) / n, by]);
    }
    return { ...e, ax, az, runs: out };
  });
}

/** [s0, s1] of wall w cut where f(x, z) changes along it: [[a, b, f], ...]. */
function splitBy(w, s0, s1, f) {
  const out = [];
  for (let s = s0; s < s1 - 1e-6; s = Math.min(s1, s + 0.1)) {
    const v = f(...xz(w.P(Math.min(s1, s + 0.05), 0, 0))), last = out[out.length - 1];
    if (last && last[2] === v) last[1] = Math.min(s1, s + 0.1);
    else out.push([s, Math.min(s1, s + 0.1), v]);
  }
  return out;
}

/** The widest w interval [w0, w1] of a tower's local frame inside ring p over every l in [l0, l1]. */
function across(t, p, l0, l1, w0, w1) {
  let best = null, cur = null;
  for (let w = w0; w <= w1 + 1e-6; w += 0.25) {
    let ok = true;
    for (let l = l0; l <= l1 + 1e-6 && ok; l += 0.5) ok = inside(p, ...t.W(Math.max(l0 + 0.15, Math.min(l, l1 - 0.15)), w));
    if (ok) cur = cur ? [cur[0], w] : [w, w];
    else cur = null;
    if (cur && (!best || cur[1] - cur[0] > best[1] - best[0])) best = cur;
  }
  return best;
}

/** A tower's plan: its frame, floors and the raised core at the end of it farthest from the other tower. */
function planTower(b, y, other, podTop, ground) {
  const t = frameOf(b.p);
  let l0 = Infinity, l1 = -Infinity, w0 = Infinity, w1 = -Infinity, gMax = -Infinity;
  for (let i = 0; i < b.p.length; i += 2) {
    const [l, w] = t.L(b.p[i], b.p[i + 1]);
    l0 = Math.min(l0, l); l1 = Math.max(l1, l); w0 = Math.min(w0, w); w1 = Math.max(w1, w);
    gMax = Math.max(gMax, ground(b.p[i], b.p[i + 1]));
  }
  const top = y + b.H, h0 = podTop ? podTop : Math.max(y + A.lobby, gMax + 3.2);
  const floors = Math.max(1, Math.round((top - h0 - A.sill) / A.storey)), st = (top - h0 - A.sill) / floors;
  const [ox, oz] = centre(other.p), far = t.L(ox, oz)[0] > (l0 + l1) / 2 ? -1 : 1;
  const span = far > 0 ? [l1 - A.coreLen, l1] : [l0, l0 + A.coreLen], ws = across(t, b.p, span[0], span[1], w0, w1);
  const core = ws && ws[1] - ws[0] > 3 ? { l: span, w: [ws[0] + A.wall, ws[1] - A.wall], top: top + A.core } : null;
  return { b, y, t, top, h0, floors, st, core, long: (e) => e.len >= 12 && Math.abs(e.ux * Math.cos(t.a) + e.uz * Math.sin(t.a)) > 0.9 };
}

/** Levels and frames for the four records standing at base(b) on ground(x, z); recs: { braeburn, bartlett, podium, link }. */
export function planOrchard(recs, ground = heightAt, base = baseOf) {
  const { braeburn, bartlett, podium, link } = recs, o = frameOf(bartlett.p), yp = base(podium), d = paintedDoors(podium)?.[0];
  const floor = d ? ground(d.x + d.nx * 0.7, d.z + d.nz * 0.7) + GROUND : yp + GROUND;
  const podTop = floor + A.pod, vTop = yp + podium.H, all = [braeburn, bartlett, podium, link];
  const corners = [[VANTAGE.u[0], VANTAGE.v[0]], [VANTAGE.u[1], VANTAGE.v[0]], [VANTAGE.u[1], VANTAGE.v[1]], [VANTAGE.u[0], VANTAGE.v[1]]];
  const gV = Math.max(...corners.map(([u, v]) => ground(...o.W(u, v))));
  const tops = new Map([[podium, podTop], [link, base(link) + link.H], [bartlett, base(bartlett) + bartlett.H], [braeburn, base(braeburn) + braeburn.H]]);
  return {
    o, ground, podTop, vTop, all, topOf: (r) => tops.get(r),
    towers: [planTower(bartlett, base(bartlett), braeburn, podTop, ground), planTower(braeburn, base(braeburn), bartlett, null, ground)],
    podium: { b: podium, y: yp, floor, vG: Math.max(yp + VANTAGE.ground, gV + VANTAGE.soffit) },
    link: { b: link, y: base(link) },
  };
}

export function prepareOrchard(data) {
  const find = (n) => data.buildings.find((r) => r.n === n);
  const recs = { braeburn: find('Braeburn House'), bartlett: find('Bartlett House'), podium: data.buildings.find((r) => r.id === PODIUM.id && near(r, PODIUM.at)), link: data.buildings.find((r) => r.id === LINK.id && near(r, LINK.at)) };
  if (!recs.braeburn || !recs.bartlett || !recs.podium || !recs.link) return null;
  const vH = recs.podium.H, plan = planOrchard(recs);
  for (const b of Object.values(recs)) b.shell = true;
  const { o, podium, podTop } = plan, [u0, u1] = VANTAGE.u, [v0, v1] = VANTAGE.v, H = podTop - podium.y;
  Object.assign(recs.podium, { H, door: podium.floor, roof: { top: vH, parts: [roofParts(o, [u0, u1, v0, v1], [[[u0, v0, vH], [u1, v0, vH], [u0, v1, vH]]], H)] } });

  return plan;
}

/** Vertex-coloured triangles per material, each quad turned to face along its normal. */
class Lists {
  constructor(paints) {
    this.paints = paints;
    this.lists = new Map();
    this.tint = Object.fromEntries(Object.entries(paints).map(([k, [, c]]) => [k, new THREE.Color(c)]));
  }

  tri(key, a, b, c, n) {
    const [mat, , skin] = this.paints[key], t = this.tint[key];
    if (!this.lists.has(mat)) this.lists.set(mat, { pos: [], col: [], skin: [] });
    const L = this.lists.get(mat);
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const f = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const q of f[0] * n[0] + f[1] * n[1] + f[2] * n[2] < 0 ? [a, c, b] : [a, b, c]) {
      L.pos.push(q[0], q[1], q[2]);
      L.col.push(t.r, t.g, t.b);
      L.skin.push(skin || 0);
    }
  }

  quad(key, a, b, c, d, n) {
    this.tri(key, a, b, c, n);
    this.tri(key, a, c, d, n);
  }

  /** A box in a wall's frame w: s along it, o out from it, h up. */
  box(key, w, s0, s1, o0, o1, h0, h1, skip = '') {
    const P = w.P, out = [w.nx, 0, w.nz], along = [w.ux, 0, w.uz];
    if (!skip.includes('o')) this.quad(key, P(s0, o1, h0), P(s1, o1, h0), P(s1, o1, h1), P(s0, o1, h1), out);
    if (!skip.includes('i')) this.quad(key, P(s0, o0, h0), P(s1, o0, h0), P(s1, o0, h1), P(s0, o0, h1), out.map((v) => -v));
    if (!skip.includes('t')) this.quad(key, P(s0, o0, h1), P(s1, o0, h1), P(s1, o1, h1), P(s0, o1, h1), [0, 1, 0]);
    if (!skip.includes('b')) this.quad(key, P(s0, o0, h0), P(s1, o0, h0), P(s1, o1, h0), P(s0, o1, h0), [0, -1, 0]);
    if (!skip.includes('l')) this.quad(key, P(s0, o0, h0), P(s0, o1, h0), P(s0, o1, h1), P(s0, o0, h1), along.map((v) => -v));
    if (!skip.includes('r')) this.quad(key, P(s1, o0, h0), P(s1, o1, h0), P(s1, o1, h1), P(s1, o0, h1), along);
  }

  /** A flat face over ring (world [x, z] pairs) at height h, facing up (or down). */
  ring(key, ring, h, up = true) {
    const pts = [];
    for (let i = 0; i < ring.length; i += 2) pts.push(new THREE.Vector2(ring[i], ring[i + 1]));
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts, [])) this.tri(key, [pts[i].x, h, pts[i].y], [pts[j].x, h, pts[j].y], [pts[k].x, h, pts[k].y], [0, up ? 1 : -1, 0]);
  }

  meshes(group) {
    for (const [mat, L] of this.lists) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(L.pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(L.col, 3));
      if (mat.userData.skinned) g.setAttribute('aSkin', new THREE.Float32BufferAttribute(L.skin, 1));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      for (const t of tiled(group, g, mat)) { t.castShadow = true; t.receiveShadow = true; }
    }
  }
}

/** A wall frame on edge e: P(s, o, h) is s along it from its start, o out from it, at height h. */
const wallOf = (e) => ({ ...e, P: (s, o, h) => [e.ax + e.ux * s + e.nx * o, h, e.az + e.uz * s + e.nz * o] });

/** The finned facade over [s0, s1] of wall w from h0 to the parapet: twisting white fins over a recessed glass slot per bay. */
function fins(D, w, s0, s1, plan, seed) {
  const { h0, floors, st, top } = plan, ht = top + A.cap, d = A.fin, n = Math.max(1, Math.round((s1 - s0) / A.bay)), bay = (s1 - s0) / n, K = 6;
  const hk = Array.from({ length: K + 1 }, (_, k) => h0 + ((ht - h0) * k) / K);
  const slot = (j, h) => 1.0 + 0.38 * Math.sin(seed + j * 2.3 + ((h - h0) / (ht - h0)) * 4.2);
  const mid = (j) => s0 + (j + 0.5) * bay;
  for (let j = 0; j <= n; j++) {
    const L = (k) => (j === 0 ? s0 : mid(j - 1) + slot(j - 1, hk[k]) / 2), R = (k) => (j === n ? s1 : mid(j) - slot(j, hk[k]) / 2);
    for (let k = 0; k < K; k++) {
      D.quad('fin', w.P(L(k), 0, hk[k]), w.P(R(k), 0, hk[k]), w.P(R(k + 1), 0, hk[k + 1]), w.P(L(k + 1), 0, hk[k + 1]), [w.nx, 0, w.nz]);
      if (j > 0) D.quad('fin', w.P(L(k), 0, hk[k]), w.P(L(k), -d, hk[k]), w.P(L(k + 1), -d, hk[k + 1]), w.P(L(k + 1), 0, hk[k + 1]), [-w.ux, 0, -w.uz]);
      if (j < n) D.quad('fin', w.P(R(k), 0, hk[k]), w.P(R(k), -d, hk[k]), w.P(R(k + 1), -d, hk[k + 1]), w.P(R(k + 1), 0, hk[k + 1]), [w.ux, 0, w.uz]);
    }
  }
  const back = -d;
  for (let f = 0; f < floors; f++) {
    const hf = h0 + f * st;
    D.quad('spandrel', w.P(s0, back + 0.01, hf), w.P(s1, back + 0.01, hf), w.P(s1, back + 0.01, hf + A.sill), w.P(s0, back + 0.01, hf + A.sill), [w.nx, 0, w.nz]);
    for (let j = 0; j < n; j++) {
      const lit = hash(seed * 97 + f * 31 + j) < 0.45 ? 'lit' : 'dark';
      D.quad(lit, w.P(mid(j) - 0.75, back, hf + A.sill), w.P(mid(j) + 0.75, back, hf + A.sill), w.P(mid(j) + 0.75, back, hf + st), w.P(mid(j) - 0.75, back, hf + st), [w.nx, 0, w.nz]);
    }
  }
  D.quad('spandrel', w.P(s0, back + 0.01, top), w.P(s1, back + 0.01, top), w.P(s1, back + 0.01, ht), w.P(s0, back + 0.01, ht), [w.nx, 0, w.nz]);
  D.quad('spandrel', w.P(s0, back, h0), w.P(s1, back, h0), w.P(s1, 0, h0), w.P(s0, 0, h0), [0, 1, 0]);
  D.quad('cap', w.P(s0, -A.wall, ht), w.P(s1, -A.wall, ht), w.P(s1, 0, ht), w.P(s0, 0, ht), [0, 1, 0]);
}

/** Glazing over [s0, s1] of wall w from h0 to h1 between mullions every bay, transoms at the heights in bands. */
function glazing(D, w, s0, s1, h0, h1, { bay = 1.6, mull = 'mullion', post = null, every = 2, bands = [], lit = 'lit' } = {}) {
  if (h1 - h0 < 0.2 || s1 - s0 < 0.2) return;
  D.quad(lit, w.P(s0, -0.04, h0), w.P(s1, -0.04, h0), w.P(s1, -0.04, h1), w.P(s0, -0.04, h1), [w.nx, 0, w.nz]);
  const n = Math.max(1, Math.round((s1 - s0) / bay));
  for (let i = 1; i < n; i++) {
    const s = s0 + ((s1 - s0) * i) / n, big = post && i % every === 0, hw = big ? 0.18 : 0.05;
    D.box(big ? post : mull, w, s - hw, s + hw, -0.04, big ? 0.07 : 0.05, h0, h1, big ? 'ibt' : 'ibtlr');
  }
  for (const [h, t] of bands) if (h > h0 && h < h1) D.box(mull, w, s0, s1, -0.04, 0.05, h - t / 2, Math.min(h1, h + t / 2), 'ilrb');
}

function addTower(D, plan, others, ground, topOf) {
  const { b, top, h0, core } = plan, ht = top + A.cap;
  const walls = runs(b.p, others).map(wallOf);
  let lobby = null;
  for (const [i, w] of walls.entries()) {
    const long = plan.long(w), seed = b.id * 0.37 + i * 1.7;
    for (const [s0, s1, by] of w.runs) {
      const g = by === 'open' ? Math.min(ground(...xz(w.P(s0, 0, 0))), ground(...xz(w.P(s1, 0, 0)))) - 0.4 : topOf(by);
      if (by === 'open' && (!lobby || s1 - s0 > lobby.s1 - lobby.s0)) lobby = { w, s0, s1 };
      if (g < h0) {
        glazing(D, w, s0, s1, g, h0 - 0.6, { bands: [[plan.y + 3.4, 0.14]] });
        D.box('panel', w, s0, s1, -0.04, 0, h0 - 0.6, h0, 'ilr');
      }
    }
    if (long) {
      const e0 = A.end, e1 = w.len - A.end;
      D.quad('panel', w.P(0, 0, h0), w.P(e0, 0, h0), w.P(e0, 0, ht), w.P(0, 0, ht), [w.nx, 0, w.nz]);
      D.quad('panel', w.P(e1, 0, h0), w.P(w.len, 0, h0), w.P(w.len, 0, ht), w.P(e1, 0, ht), [w.nx, 0, w.nz]);
      D.quad('cap', w.P(0, -A.wall, ht), w.P(e0, -A.wall, ht), w.P(e0, 0, ht), w.P(0, 0, ht), [0, 1, 0]);
      D.quad('cap', w.P(e1, -A.wall, ht), w.P(w.len, -A.wall, ht), w.P(w.len, 0, ht), w.P(e1, 0, ht), [0, 1, 0]);
      fins(D, w, e0, e1, plan, seed);
    } else {
      D.quad('panel', w.P(0, 0, h0), w.P(w.len, 0, h0), w.P(w.len, 0, ht), w.P(0, 0, ht), [w.nx, 0, w.nz]);
      D.quad('cap', w.P(0, -A.wall, ht), w.P(w.len, -A.wall, ht), w.P(w.len, 0, ht), w.P(0, 0, ht), [0, 1, 0]);
      if (w.len >= 5) for (let f = 0; f < plan.floors; f++) {
        const hf = h0 + f * plan.st;
        D.quad(hash(seed + f) < 0.45 ? 'lit' : 'dark', w.P(w.len - 2.4, 0.02, hf + A.sill), w.P(w.len - 1.0, 0.02, hf + A.sill), w.P(w.len - 1.0, 0.02, hf + plan.st), w.P(w.len - 2.4, 0.02, hf + plan.st), [w.nx, 0, w.nz]);
      }
    }
    D.quad('panel', w.P(0, -A.wall, top), w.P(w.len, -A.wall, top), w.P(w.len, -A.wall, ht), w.P(0, -A.wall, ht), [-w.nx, 0, -w.nz]);
    colliders.obb(w.mx - w.nx * A.wall / 2, w.mz - w.nz * A.wall / 2, w.ux, w.uz, w.len / 2, A.wall / 2, top - 0.05, ht, ARCH, GROUP);
  }
  D.ring('roof', b.p, top);
  if (lobby && !paintedDoors(b)) {
    const { w, s0, s1 } = lobby, [x, z] = xz(w.P((s0 + s1) / 2, 0, 0));
    addDoor(D, { x, z, nx: w.nx, nz: w.nz, w: 2.2, h: 2.6, leaves: 2 }, ground);
  }
  if (core) {
    const { t } = plan, [l0, l1] = core.l, [c0, c1] = core.w, Q = (l, w, h) => { const [x, z] = t.W(l, w); return [x, h, z]; };
    const c = Math.cos(t.a), s = Math.sin(t.a), U = [c, 0, s], V = [-s, 0, c];
    for (const [a, bb, n] of [[[l0, c0], [l1, c0], V.map((v) => -v)], [[l1, c1], [l0, c1], V], [[l0, c1], [l0, c0], U.map((v) => -v)], [[l1, c0], [l1, c1], U]]) {
      D.quad('panel', Q(...a, top), Q(...bb, top), Q(...bb, core.top), Q(...a, core.top), n);
    }
    D.quad('coreTop', Q(l0, c0, core.top), Q(l1, c0, core.top), Q(l1, c1, core.top), Q(l0, c1, core.top), [0, 1, 0]);
    for (let k = 0; k < 3; k++) D.quad('louver', Q(l0 + 1 + k * 2.2, c0 - 0.02, core.top - 2.2), Q(l0 + 2.6 + k * 2.2, c0 - 0.02, core.top - 2.2), Q(l0 + 2.6 + k * 2.2, c0 - 0.02, core.top - 0.6), Q(l0 + 1 + k * 2.2, c0 - 0.02, core.top - 0.6), V.map((v) => -v));
    const [x, z] = t.W((l0 + l1) / 2, (c0 + c1) / 2);
    colliders.obb(x, z, c, s, (l1 - l0) / 2, (c1 - c0) / 2, top - 0.05, core.top, ARCH, GROUP);
  }
}

/** The Vantage block's face over [s0, s1] of wall w from h0 to h1: brick core, or the grey frame over louvred glass. */
function vantageWall(D, plan, w, s0, s1, h0, h1, { brick, ends }) {
  const { podium, vTop } = plan, vG = podium.vG;
  if (brick) {
    D.box('brick', w, s0, s1, -0.3, 0, h0, h1, 'ilrb');
    return;
  }
  const fr = 0.9, a = ends[0] ? s0 + fr : s0, b = ends[1] ? s1 - fr : s1;
  if (ends[0]) D.box('frame', w, s0, a, -0.3, 0.05, Math.max(h0, vG), h1, 'ilb');
  if (ends[1]) D.box('frame', w, b, s1, -0.3, 0.05, Math.max(h0, vG), h1, 'irb');
  glazing(D, w, s0, s1, h0, Math.min(h1, vG), { bay: 1.5, bands: [[vG - 1.2, 0.1]] });
  if (h1 > vG && h0 < vG + 0.45) D.box('soffit', w, s0, s1, -0.3, 0.06, Math.max(h0, vG), Math.min(h1, vG + 0.45), 'i');
  const g0 = Math.max(h0, vG + 0.45), g1 = Math.min(h1, vTop - 0.9);
  if (g1 > g0) {
    glazing(D, w, a, b, g0, g1, { bay: 1.5, bands: VANTAGE.floors.map((f) => [podium.y + f, 0.35]), lit: 'dark' });
    for (let h = g0 + 0.5; h < g1 - 0.3; h += 0.55) if (Math.floor((h - g0) / 3.8) % 2 === 0) D.box('louver', w, a, b, 0.02, 0.09, h, h + 0.07, 'ilr');
  }
  if (h1 > vTop - 0.9) D.box('frame', w, s0, s1, -0.3, 0.05, Math.max(h0, vTop - 0.9), h1, 'i');
}

function addPodium(D, plan, ground) {
  const { o, podium, podTop, vTop, all } = plan, b = podium.b, bartlett = plan.towers[0].b;
  const inV = (x, z, pad = 0) => { const [u, v] = o.L(x, z); return u > VANTAGE.u[0] - pad && u < VANTAGE.u[1] + pad && v > VANTAGE.v[0] - pad && v < VANTAGE.v[1] + pad; };
  const brickAt = (w) => (x, z) => Math.abs(w.ux * Math.cos(o.a) + w.uz * Math.sin(o.a)) > 0.9 && o.L(x, z)[0] < VANTAGE.brick;
  const [u0, u1] = VANTAGE.u, [v0, v1] = VANTAGE.v, rect = [...o.W(u0, v0), ...o.W(u1, v0), ...o.W(u1, v1), ...o.W(u0, v1)];
  const corner = (w, s) => { const [x, z] = xz(w.P(s, 0, 0)); for (let i = 0; i < 8; i += 2) if (Math.hypot(rect[i] - x, rect[i + 1] - z) < 0.6) return true; return false; };
  const walls = runs(b.p, all.filter((r) => r !== b)).map(wallOf);
  for (const w of walls) {
    for (const [s0, s1, by] of w.runs) {
      if (by === bartlett || by === plan.towers[1].b) continue;
      const [xa, , za] = w.P(s0, 0, 0), [xb, , zb] = w.P(s1, 0, 0), g = Math.min(ground(xa, za), ground(xb, zb)) - A.wall;
      const [xm, , zm] = w.P((s0 + s1) / 2, -0.3, 0);
      if (inV(xm, zm, 0.3)) {
        for (const [a, c, brick] of splitBy(w, s0, s1, brickAt(w))) vantageWall(D, plan, w, a, c, g, podTop, { brick, ends: [corner(w, a), corner(w, c)] });
        continue;
      }
      if (s1 - s0 < 2.5) {
        D.box('white', w, s0, s1, -0.2, 0, g, podTop + A.podCap, 'ilrb');
        continue;
      }
      const y = podium.floor - 0.2;
      glazing(D, w, s0, s1, g, y + 4.2, { bay: 1.6, post: 'glulam', every: 2 });
      D.box('white', w, s0, s1, -0.2, 0.04, y + 4.2, y + 4.8, 'ilr');
      glazing(D, w, s0, s1, y + 4.8, podTop - 1.6, { bay: 1.6, post: 'glulam', every: 2 });
      D.box('white', w, s0, s1, -0.2, 0.04, podTop - 1.6, podTop + A.podCap, 'ilr');
      D.quad('white', w.P(s0, -0.3, podTop), w.P(s1, -0.3, podTop), w.P(s1, -0.3, podTop + A.podCap), w.P(s0, -0.3, podTop + A.podCap), [-w.nx, 0, -w.nz]);
      D.quad('white', w.P(s0, -0.3, podTop + A.podCap), w.P(s1, -0.3, podTop + A.podCap), w.P(s1, 0.04, podTop + A.podCap), w.P(s0, 0.04, podTop + A.podCap), [0, 1, 0]);
      const [cx, , cz] = w.P((s0 + s1) / 2, -0.15, 0);
      colliders.obb(cx, cz, w.ux, w.uz, (s1 - s0) / 2, 0.15, podTop - 0.05, podTop + A.podCap, ARCH, GROUP);
    }
  }
  D.ring('roof', b.p, podTop);

  // The Vantage block over the podium: the rect from the podium's roof up to its measured top, overhanging where the
  // footprint below steps in, the soffit under the overhang in wood.
  const top = vTop, cap = top + A.podCap;
  for (const w of runs(rect, [bartlett]).map(wallOf)) {
    for (const [s0, s1, by] of w.runs) {
      if (by !== 'open') continue;
      for (const [a, c, brick] of splitBy(w, s0, s1, brickAt(w))) vantageWall(D, plan, w, a, c, podTop, cap, { brick, ends: [corner(w, a), corner(w, c)] });
      for (let s = s0; s < s1 - 0.01; s += 0.25) {
        const [x, , z] = w.P(s + 0.125, 0, 0);
        let dIn = 0;
        while (dIn < 3 && !inside(b.p, x - w.nx * (dIn + 0.05), z - w.nz * (dIn + 0.05))) dIn += 0.1;
        if (dIn > 0.15 && dIn < 3) D.quad('soffit', w.P(s, 0, podTop), w.P(Math.min(s1, s + 0.25), 0, podTop), w.P(Math.min(s1, s + 0.25), -dIn, podTop), w.P(s, -dIn, podTop), [0, -1, 0]);
      }
      D.quad('frame', w.P(s0, -0.3, top), w.P(s1, -0.3, top), w.P(s1, -0.3, cap), w.P(s0, -0.3, cap), [-w.nx, 0, -w.nz]);
      const [cx, , cz] = w.P((s0 + s1) / 2, -0.15, 0);
      colliders.obb(cx, cz, w.ux, w.uz, (s1 - s0) / 2, 0.15, top - 0.05, cap, ARCH, GROUP);
    }
  }
  D.ring('roof', rect, top);
}

function addLink(D, plan, ground) {
  const { b, y } = plan.link, top = y + b.H;
  for (const w of runs(b.p, plan.all.filter((r) => r !== b)).map(wallOf)) {
    for (const [s0, s1, by] of w.runs) {
      if (by !== 'open') continue;
      const [xa, , za] = w.P(s0, 0, 0), [xb, , zb] = w.P(s1, 0, 0), g = Math.min(ground(xa, za), ground(xb, zb)) - A.wall;
      glazing(D, w, s0, s1, g, top - 0.7, { bay: 1.5 });
      D.box('panel', w, s0, s1, -0.2, 0.04, top - 0.7, top, 'i');
    }
  }
  D.ring('roof', b.p, top);
}

/** A door's frame and leaves on the wall it faces out of, its sill on the ground outside it. */
function addDoor(D, d, ground) {
  const g = ground(d.x + d.nx * 0.6, d.z + d.nz * 0.6), ux = -d.nz, uz = d.nx;
  const w = wallOf({ ax: d.x - (ux * d.w) / 2, az: d.z - (uz * d.w) / 2, ux, uz, nx: d.nx, nz: d.nz, len: d.w });
  D.box('mullion', w, -0.12, 0, -0.05, 0.1, g, g + d.h + 0.12, 'ib');
  D.box('mullion', w, d.w, d.w + 0.12, -0.05, 0.1, g, g + d.h + 0.12, 'ib');
  D.box('mullion', w, 0, d.w, -0.05, 0.1, g + d.h, g + d.h + 0.12, 'ib');
  D.quad('dark', w.P(0, 0.05, g), w.P(d.w, 0.05, g), w.P(d.w, 0.05, g + d.h), w.P(0, 0.05, g + d.h), [d.nx, 0, d.nz]);
  if ((d.leaves || 1) > 1) D.box('mullion', w, d.w / 2 - 0.03, d.w / 2 + 0.03, 0.05, 0.08, g, g + d.h, 'ib');
}

/** Stepped seats on the lawn court against the commons' court-side wing. */
function addSeats(D, plan, ground) {
  const { o } = plan, { u, v, steps, rise, tread } = SEATS;
  let g = -Infinity;
  for (let du = 0; du <= steps * tread; du += 1) for (let dv = v[0]; dv <= v[1]; dv += 2) g = Math.max(g, ground(...o.W(u - du, dv)));
  const c = Math.cos(o.a), s = Math.sin(o.a);
  const w = wallOf({ ax: o.W(u, v[0])[0], az: o.W(u, v[0])[1], ux: -s, uz: c, nx: -c, nz: -s, len: v[1] - v[0] });
  for (let k = 0; k < steps; k++) {
    const out = (steps - k) * tread, h = g + (k + 1) * rise;
    D.box('concrete', w, 0, w.len, 0, out, g - 0.6, h, 'i');
    const [x, , z] = w.P(w.len / 2, out / 2, 0);
    colliders.obb(x, z, w.ux, w.uz, w.len / 2, out / 2, g - 0.6, h, ARCH, GROUP);
  }
  for (let s = 0; s <= w.len; s += 3) reserve(...xz(w.P(s, (steps * tread) / 2, 0)), 3, LANDMARK);
}

export function addOrchard(plan, { group, M }) {
  const skinned = skinnedMaterial();
  skinned.userData.skinned = true;
  const glaze = M('#ffffff', { vertexColors: true, roughness: 0.3, metalness: 0.1, emissive: new THREE.Color('#ffd9a8'), emissiveIntensity: 0 });
  const dark = M('#ffffff', { vertexColors: true, roughness: 0.25, metalness: 0.3 });
  const D = new Lists({
    fin: [skinned, '#eceeec', SKIN['concrete-precast']], spandrel: [skinned, '#c9cdcc'], cap: [skinned, '#dfe1df', SKIN['concrete-precast']],
    panel: [skinned, '#4d5357', SKIN['metal-panel']], coreTop: [skinned, '#5d6266', SKIN['metal-seam']], louver: [skinned, '#c8ccce'],
    white: [skinned, '#e9ebea', SKIN['metal-panel']], frame: [skinned, '#7d858a', SKIN['metal-panel']], brick: [skinned, '#4b4a4c', SKIN['brick-red']],
    mullion: [skinned, '#3a3e42'], glulam: [skinned, '#b9824c', SKIN.wood], soffit: [skinned, '#a8743f', SKIN.wood],
    roof: [skinned, '#b7b9b6', SKIN['roof-membrane']], concrete: [skinned, '#bdb9b0', SKIN['concrete-board']],
    lit: [glaze, '#4a6470'], dark: [dark, '#2d3a44'],
  });
  const { ground, towers, all } = plan;
  for (const t of towers) addTower(D, t, all.filter((r) => r !== t.b), ground, plan.topOf);

  addPodium(D, plan, ground);
  addLink(D, plan, ground);
  for (const b of all) for (const d of paintedDoors(b) || []) addDoor(D, d, ground);
  addSeats(D, plan, ground);
  D.meshes(group);
  return { setGlow(v) { glaze.emissiveIntensity = v * 0.6; } };
}
