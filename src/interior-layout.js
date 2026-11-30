import * as THREE from 'three';
import { obb } from './landmarks.js';
import { pointInRing } from './physics.js';
import { rng, GROUND } from './world.js';
import { FOOT } from './interior-props.js';

export const DOOR_W = 2.2;
export const DOOR_H = 2.7;
const CW = 1.2;
const PT = 0.12;
const LANE = 1.3;
const RISE = 0.3;
const STAIR_W = 2 * LANE + 3 * PT;
const HALF = Math.PI / 2;
const POSTERS = ['#d9534f', '#3a6ea8', '#e0a23c', '#2f8f6f', '#7a5a8c', '#f2e6c2'];
const RUGS = ['#7f97ab', '#a8755a', '#6f8f6a', '#8f6f9e', '#b9a06a'];

const THEMES = {
  academic: { floor: '#a3a9ad', wall: '#ece6da', ceil: '#f4f1ea', runner: '#b8ad99', hall: ['#3f5f86', '#4a6c94'], rail: '#8fa3ad' },
  library: { floor: '#9b7b5a', wall: '#efe6d4', ceil: '#f6f1e6', runner: '#7f6247', hall: ['#5d4a3a', '#6b5544'], rail: '#7c8f86' },
  food: { floor: '#d6cbb7', wall: '#f3ede2', ceil: '#f6f2ea', runner: '#bfb39b', hall: ['#8a5a44', '#9a6650'], rail: '#8fa3ad' },
  residence: { floor: '#ad8f6d', wall: '#efe9e0', ceil: '#f6f3ee', runner: '#8e979e', hall: ['#5f6f86', '#6a7a92'], rail: '#8fa3ad' },
};

export const abox = (s0, s1, t0, t1, y0, y1) => ({ s: (s0 + s1) / 2, t: (t0 + t1) / 2, hu: Math.abs(s1 - s0) / 2, hv: Math.abs(t1 - t0) / 2, ux: 1, uy: 0, y0, y1 });
const ring = (r) => [r.s0, r.t0, r.s1, r.t0, r.s1, r.t1, r.s0, r.t1];

class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; }

  tri(a, b, c, n, col) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    if ((uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0) [b, c] = [c, b];
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) { this.n.push(n[0], n[1], n[2]); this.c.push(col.r, col.g, col.b); }
  }

  quad(a, b, c, d, n, col) {
    this.tri(a, b, c, n, col);
    this.tri(a, c, d, n, col);
  }

  cuboid(b, col, bottom = false) {
    const P = (a, v, y) => [b.s + b.ux * a * b.hu - b.uy * v * b.hv, y, b.t + b.uy * a * b.hu + b.ux * v * b.hv];
    const { y0, y1 } = b;
    this.quad(P(1, -1, y0), P(1, 1, y0), P(1, 1, y1), P(1, -1, y1), [b.ux, 0, b.uy], col);
    this.quad(P(-1, -1, y0), P(-1, 1, y0), P(-1, 1, y1), P(-1, -1, y1), [-b.ux, 0, -b.uy], col);
    this.quad(P(-1, 1, y0), P(1, 1, y0), P(1, 1, y1), P(-1, 1, y1), [-b.uy, 0, b.ux], col);
    this.quad(P(-1, -1, y0), P(1, -1, y0), P(1, -1, y1), P(-1, -1, y1), [b.uy, 0, -b.ux], col);
    this.quad(P(-1, -1, y1), P(1, -1, y1), P(1, 1, y1), P(-1, 1, y1), [0, 1, 0], col);
    if (bottom) this.quad(P(-1, -1, y0), P(1, -1, y0), P(1, 1, y0), P(-1, 1, y0), [0, -1, 0], col);
  }

  fill(rings, holes, y, col, down = false) {
    const pts = (r) => { const out = []; for (let i = 0; i < r.length; i += 2) out.push(new THREE.Vector2(r[i], r[i + 1])); return out; };
    const contour = pts(rings[0]);
    const hs = [...rings.slice(1), ...holes].map(pts);
    const all = contour.concat(...hs);
    const n = down ? [0, -1, 0] : [0, 1, 0];
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, hs)) {
      this.tri([all[i].x, y, all[i].y], [all[j].x, y, all[j].y], [all[k].x, y, all[k].y], n, col);
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    return g;
  }
}

export class Plan {
  constructor({ rings, H, type, name, seed, doors }) {
    const o = obb(rings[0]);
    Object.assign(this, { type, name, H, seed, o, ca: Math.cos(o.a), sa: Math.sin(o.a), L: o.L, W: o.W, theme: THEMES[type] });
    this.rings = rings.map((r) => {
      const out = [];
      for (let i = 0; i < r.length; i += 2) out.push(...this.local(r[i], r[i + 1]));
      return out;
    });
    let levels = Math.max(1, Math.round(H / 3.7));
    while (levels > 1 && H / levels < 3.1) levels--;
    this.levels = levels;
    this.fh = H / levels;
    this.ys = Array.from({ length: levels }, (_, f) => (f ? f * this.fh : GROUND));
    this.doors = doors.map((d) => {
      const [s, t] = this.local(d.x, d.z), [is, it] = this.local(d.x - d.nx * 1.3, d.z - d.nz * 1.3);
      return { ...d, s, t, is, it };
    });
    this.boxes = [];
    this.ramps = [];
    this.rails = [];
    this.holes = Array.from({ length: levels }, () => []);
    this.keep = [];
    this.slots = [];
    this.corridor = null;
    this.core = null;
    this.hall = null;
    this.fillRings = this.rings.map((r) => this.inset(r, 0.28));
    this.perimeter();
    this.layout(rng(seed));
  }

  inset(r, d) {
    const n = r.length / 2, out = [];
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n, b = (i + 1) % n;
      const x = r[i * 2], y = r[i * 2 + 1];
      const e1 = Math.hypot(x - r[a * 2], y - r[a * 2 + 1]) || 1, e2 = Math.hypot(r[b * 2] - x, r[b * 2 + 1] - y) || 1;
      let bx = (x - r[a * 2]) / e1 - (r[b * 2] - x) / e2, by = (y - r[a * 2 + 1]) / e1 - (r[b * 2 + 1] - y) / e2;
      const l = Math.hypot(bx, by);
      if (l < 1e-6) { bx = -(y - r[a * 2 + 1]) / e1; by = (x - r[a * 2]) / e1; } else { bx /= l; by /= l; }
      const sgn = this.inside(x + bx * d, y + by * d) ? 1 : -1;
      out.push(x + bx * d * sgn, y + by * d * sgn);
    }
    return out;
  }

  local(x, z) {
    const dx = x - this.o.x, dz = z - this.o.z;
    return [dx * this.ca + dz * this.sa, -dx * this.sa + dz * this.ca];
  }

  world(s, t) {
    return [this.o.x + this.ca * s - this.sa * t, this.o.z + this.sa * s + this.ca * t];
  }

  inside(s, t) {
    let ins = false;
    for (const r of this.rings) if (pointInRing(r, s, t)) ins = !ins;
    return ins;
  }

  edgeDist(s, t) {
    let best = Infinity;
    for (const r of this.rings) {
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        const ax = r[j], az = r[j + 1], dx = r[i] - ax, dz = r[i + 1] - az;
        const k = Math.max(0, Math.min(1, ((s - ax) * dx + (t - az) * dz) / (dx * dx + dz * dz || 1e-9)));
        best = Math.min(best, (s - ax - k * dx) ** 2 + (t - az - k * dz) ** 2);
      }
    }
    return Math.sqrt(best);
  }

  ok(s, t, m = 0.3) {
    return this.inside(s, t) && this.edgeDist(s, t) >= m;
  }

  rectOk(s0, s1, t0, t1, m = 0.3, step = 0.9) {
    const ns = Math.max(1, Math.ceil(Math.abs(s1 - s0) / step)), nt = Math.max(1, Math.ceil(Math.abs(t1 - t0) / step));
    for (let i = 0; i <= ns; i++) for (let j = 0; j <= nt; j++) if (!this.ok(s0 + ((s1 - s0) * i) / ns, t0 + ((t1 - t0) * j) / nt, m)) return false;
    return true;
  }

  frac(s0, s1, t0, t1) {
    let n = 0, k = 0;
    for (let s = s0 + 0.5; s < s1; s += 1) for (let t = t0 + 0.5; t < t1; t += 1) { n++; if (this.ok(s, t, 0.2)) k++; }
    return n ? k / n : 0;
  }

  inHole(f, s, t) {
    return this.holes[f]?.some((h) => s > h.s0 && s < h.s1 && t > h.t0 && t < h.t1);
  }

  floorAt(y) {
    let f = 0;
    while (f + 1 < this.levels && this.ys[f + 1] <= y + 0.6) f++;
    return f;
  }

  kept(s, t, rad, f) {
    return this.keep.some((k) => (k.f === undefined || k.f === f) && s + rad > k.s0 && s - rad < k.s1 && t + rad > k.t0 && t - rad < k.t1);
  }

  perimeter() {
    this.edges = [];
    this.rings.forEach((r, ri) => {
      const n = r.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const a = [r[i * 2], r[i * 2 + 1]], dx = r[j * 2] - a[0], dy = r[j * 2 + 1] - a[1], len = Math.hypot(dx, dy);
        if (len < 0.05) continue;
        const ux = dx / len, uy = dy / len;
        let nx = -uy, ny = ux;
        const mx = a[0] + dx / 2, my = a[1] + dy / 2;
        if (!this.inside(mx + nx * 0.2, my + ny * 0.2)) { nx = -nx; ny = -ny; }
        const gaps = ri === 0 ? this.doors.filter((d) => d.edge === i).map((d) => [d.u - DOOR_W / 2, d.u + DOOR_W / 2]) : [];
        this.edges.push({ a, ux, uy, nx, ny, len, gaps });
      }
    });
    for (const e of this.edges) {
      for (const [u0, u1] of this.pieces(e)) this.boxes.push(this.edgeBox(e, u0, u1, 0, 0.36, -2, this.H));
      for (const [u0, u1] of e.gaps) this.boxes.push(this.edgeBox(e, u0, u1, 0, 0.36, GROUND + DOOR_H, this.H));
    }
  }

  pieces(e) {
    const out = [];
    let u = 0;
    for (const [g0, g1] of [...e.gaps].sort((a, b) => a[0] - b[0])) {
      if (g0 > u) out.push([u, g0]);
      u = Math.max(u, g1);
    }
    if (u < e.len) out.push([u, e.len]);
    return out;
  }

  edgeBox(e, u0, u1, o0, o1, y0, y1) {
    const um = (u0 + u1) / 2, om = (o0 + o1) / 2;
    return { s: e.a[0] + e.ux * um + e.nx * om, t: e.a[1] + e.uy * um + e.ny * om, hu: (u1 - u0) / 2, hv: (o1 - o0) / 2, ux: e.ux, uy: e.uy, y0, y1 };
  }

  layout(r) {
    this.sMin = -this.L / 2 + 0.35;
    this.sMax = this.L / 2 - 0.35;
    this.mode = this.type === 'library' ? 'open' : this.W >= 9.5 ? 'corridor' : 'enfilade';
    for (const d of this.doors) this.keep.push({ s0: d.is - 1.4, s1: d.is + 1.4, t0: d.it - 1.4, t1: d.it + 1.4, f: 0 });
    if (this.type === 'academic' && this.mode === 'corridor') this.placeHall();
    if (this.levels > 1) this.placeCore();
    if (this.mode !== 'open') this.makeSlots(r);
  }

  placeHall() {
    const hl = Math.min(18, Math.max(10, this.W * 0.85));
    if (this.L < hl + 8) return;
    const pref = this.doors.length ? this.doors[0].is : 0;
    const starts = [];
    for (let s0 = this.sMin; s0 + hl <= this.sMax + 0.01; s0 += 1.5) starts.push(s0);
    starts.sort((a, b) => Math.abs(b + hl / 2 - pref) - Math.abs(a + hl / 2 - pref));
    for (const s0 of starts) {
      const s1 = s0 + hl, dir = s0 + hl / 2 > pref ? 1 : -1;
      if (this.doors.some((d) => d.is > s0 - 1 && d.is < s1 + 1)) continue;
      for (let shrink = 0; shrink <= this.W / 2 - 5; shrink++) {
        const t0 = -this.W / 2 + 0.35 + shrink, t1 = this.W / 2 - 0.35 - shrink;
        if (!this.rectOk(s0, s1, t0, t1, 0.3)) continue;
        const dh = this.levels >= 2 ? 2 : 1;
        this.hall = { s0, s1, t0, t1, dir, front: dir > 0 ? s0 : s1, dh, top: dh < this.levels ? this.ys[dh] - 0.25 : this.H - 0.3 };
        if (dh === 2) this.holes[1].push({ s0, s1, t0, t1 });
        return;
      }
    }
  }

  placeCore() {
    const R = Math.round(this.fh * 16) / 10;
    const pref = this.doors.length ? this.doors[0].is : 0;
    const W2 = this.W / 2;
    const tOpts = this.mode === 'corridor' ? [-CW - STAIR_W, CW] : this.mode === 'enfilade' ? [-W2 + 0.4, W2 - 0.4 - STAIR_W] : [-W2 + 0.4, W2 - 0.4 - STAIR_W, -STAIR_W / 2];
    const cands = [];
    for (let s = this.sMin; s <= this.sMax; s += 1) cands.push(s);
    cands.sort((a, b) => Math.abs(a - pref) - Math.abs(b - pref));
    for (const elev of this.levels >= 3 ? [true, false] : [false]) {
      for (const c of cands) {
        for (const st0 of tOpts) {
          const ss0 = c - R / 2, cs0 = ss0 - 1.6 - (elev ? 2.3 : 0), cs1 = ss0 + R + 1.6;
          if (cs0 < this.sMin || cs1 > this.sMax) continue;
          if (this.hall && cs1 > Math.min(this.hall.s0, this.hall.s1) - 0.3 && cs0 < Math.max(this.hall.s0, this.hall.s1) + 0.3) continue;
          if (this.doors.some((d) => d.is > cs0 - 0.6 && d.is < cs1 + 0.6 && d.it > st0 - 1.6 && d.it < st0 + STAIR_W + 1.6)) continue;
          if (!this.rectOk(cs0, cs1, st0 - 0.1, st0 + STAIR_W + 0.1, 0.3)) continue;
          const tm = st0 + STAIR_W / 2;
          this.setCore(ss0, R, st0, elev ? { s0: cs0, s1: cs0 + 2.3, t0: tm - 1.15, t1: tm + 1.15 } : null, cs0, cs1);
          return;
        }
      }
    }
  }

  setCore(ss0, R, st0, elev, s0, s1) {
    const { levels, H } = this;
    this.core = { ss0, ss1: ss0 + R, st0, st1: st0 + STAIR_W, elev, s0, s1, band: st0 < 0 ? 0 : 1, walls: [] };
    for (const k of [0, 1, 2]) {
      const t = st0 + PT / 2 + k * (LANE + PT);
      const b = abox(ss0, ss0 + R, t - PT / 2, t + PT / 2, -1, H);
      this.core.walls.push(b);
      this.boxes.push(b);
    }
    for (let f = 1; f < levels; f++) this.holes[f].push({ s0: ss0, s1: ss0 + R, t0: st0, t1: st0 + STAIR_W });
    const y = (f) => (f < levels ? this.ys[f] : H);
    for (let f = 0; f < levels - 1; f++) {
      const t0 = st0 + PT + (f % 2) * (LANE + PT);
      this.ramps.push({ s0: ss0, s1: ss0 + R, t0, t1: t0 + LANE, ya: f % 2 ? y(f + 1) : y(f), yb: f % 2 ? y(f) : y(f + 1), f });
    }
    for (let f = 0; f < levels; f++) {
      for (const lane of [0, 1]) {
        const t0 = st0 + PT + lane * (LANE + PT);
        for (const end of [0, 1]) {
          const yf = this.ys[f];
          if (this.ramps.some((r) => r.t0 === t0 && Math.abs((end ? r.yb : r.ya) - yf) < 0.05)) continue;
          const s = end ? ss0 + R : ss0;
          const b = abox(end ? s - 0.08 : s, end ? s : s + 0.08, t0, t0 + LANE, yf, yf + 1.05);
          b.f = f;
          this.rails.push(b);
          this.boxes.push(b);
        }
      }
    }
    if (elev) {
      const { s0: e0, s1: e1, t0, t1 } = elev;
      const walls = [abox(e0, e0 + PT, t0, t1, -1, H), abox(e0, e1, t0, t0 + PT, -1, H), abox(e0, e1, t1 - PT, t1, -1, H), abox(e1 - PT, e1, t0, t0 + 0.55, -1, H), abox(e1 - PT, e1, t1 - 0.55, t1, -1, H)];
      this.core.walls.push(...walls);
      this.boxes.push(...walls);
    }
    this.keep.push({ s0: s0 - 0.3, s1: s1 + 0.3, t0: st0 - 0.5, t1: st0 + STAIR_W + 0.5 });
  }

  makeSlots(r) {
    const W2 = this.W / 2;
    const bands = this.mode === 'corridor' ? [{ t0: -W2, t1: -CW, side: -1 }, { t0: CW, t1: W2, side: 1 }] : [{ t0: -W2, t1: W2, side: 0 }];
    const res = this.type === 'residence';
    const widths = (side) => (res ? (side ? [3.4, 4.2] : [3.8, 5.2]) : side < 0 ? [3.6, 4.6] : side > 0 ? [7, 9.5] : [4, 6.5]);
    let lo = this.sMin, hi = this.sMax;
    if (this.hall) { if (this.hall.dir > 0) hi = this.hall.s0; else lo = this.hall.s1; }
    if (this.mode === 'corridor') this.corridor = { s0: lo, s1: hi, t0: -CW, t1: CW };
    bands.forEach((band, bi) => {
      const core = this.core && (this.mode !== 'corridor' || this.core.band === bi) ? this.core : null;
      const free = core ? [[lo, core.s0], [core.s1, hi]] : [[lo, hi]];
      if (core) this.slots.push({ s0: core.s0, s1: core.s1, t0: band.t0, t1: band.t1, band: bi, side: band.side, core: true, usable: true });
      const [wMin, wMax] = widths(band.side);
      for (const [a, b] of free) {
        let s = a;
        while (b - s > 0.6) {
          let e = s + wMin + r() * (wMax - wMin);
          for (const d of this.doors) {
            const onBand = band.side === 0 || (Math.sign(d.it) === band.side && Math.abs(d.it) > CW);
            if (onBand && Math.abs(e - d.is) < 1.6) e = d.is + 1.6;
          }
          if (b - e < wMin * 0.7) e = b;
          const slot = { s0: s, s1: e, t0: band.t0, t1: band.t1, band: bi, side: band.side };
          slot.usable = this.frac(s, e, band.t0, band.t1) > 0.55;
          this.slots.push(slot);
          s = e;
        }
      }
    });
    for (const d of this.doors) {
      const sl = this.slots.find((x) => d.is >= x.s0 && d.is <= x.s1 && d.it >= x.t0 && d.it <= x.t1);
      if (sl) { sl.lobby = true; sl.door = d; }
    }
  }

  clip(s0, t0, s1, t1, m = 0.2) {
    const len = Math.hypot(s1 - s0, t1 - t0), n = Math.max(2, Math.ceil(len / 0.2));
    const out = [];
    let start = null;
    for (let i = 0; i <= n; i++) {
      const k = i / n, u = k * len;
      const ok = this.ok(s0 + (s1 - s0) * k, t0 + (t1 - t0) * k, m);
      if (ok && start === null) start = u;
      if ((!ok || i === n) && start !== null) {
        const end = ok ? u : u - len / n;
        if (end - start > 0.3) out.push([Math.max(0, start - 0.1), Math.min(len, end + 0.1)]);
        start = null;
      }
    }
    return out;
  }

  wall(ctx, s0, t0, s1, t1, gaps = [], color = this.theme.wall) {
    const { G, out, y0, top } = ctx;
    const len = Math.hypot(s1 - s0, t1 - t0);
    if (len < 0.3) return;
    const ux = (s1 - s0) / len, uy = (t1 - t0) / len;
    const along = s1 !== s0 ? (v) => (v - s0) / ux : (v) => (v - t0) / uy;
    const gs = gaps.map(([a, b]) => [along(a), along(b)].sort((p, q) => p - q));
    const col = new THREE.Color(color);
    const seg = (u0, u1, ya, yb) => {
      const um = (u0 + u1) / 2;
      const b = { s: s0 + ux * um, t: t0 + uy * um, hu: (u1 - u0) / 2, hv: PT / 2, ux, uy, y0: ya, y1: yb };
      G.cuboid(b, col);
      out.boxes.push(b);
    };
    for (const [a, b] of this.clip(s0, t0, s1, t1)) {
      let u = a;
      for (const [g0, g1] of gs) {
        if (g1 <= u || g0 >= b) continue;
        if (g0 > u) seg(u, g0, y0, top);
        seg(Math.max(u, g0), Math.min(b, g1), y0 + 2.2, top);
        u = Math.min(b, g1);
      }
      if (b > u) seg(u, b, y0, top);
    }
  }

  place(ctx, k, s, t, rot, y, extra = {}) {
    const [w, d, h] = FOOT[k] || [extra.sx, extra.sz, extra.solid ? extra.sy : 0];
    const c = Math.cos(rot), sn = Math.sin(rot), hu = w / 2, hv = d / 2;
    for (const a of [-1, 1]) for (const b of [-1, 1]) if (!this.ok(s + c * a * hu + sn * b * hv, t - sn * a * hu + c * b * hv, 0.22)) return false;
    if (!extra.free && this.kept(s, t, Math.max(hu, hv) * 0.8, ctx.f)) return false;
    ctx.out.props.push({ k, s, y, t, rot, sx: extra.sx, sy: extra.sy, sz: extra.sz, color: extra.color });
    if (h > 0) ctx.out.boxes.push({ s, t, hu, hv, ux: c, uy: -sn, y0: y, y1: y + h });
    return true;
  }

  lights(ctx, s0, s1, t0, t1, y, step = 3.4) {
    const ns = Math.max(1, Math.round((s1 - s0) / step)), nt = Math.max(1, Math.round((t1 - t0) / step));
    for (let i = 0; i < ns; i++) {
      for (let j = 0; j < nt; j++) {
        const s = s0 + ((i + 0.5) * (s1 - s0)) / ns, t = t0 + ((j + 0.5) * (t1 - t0)) / nt;
        if (this.ok(s, t, 0.6)) ctx.out.lights.push({ s, t, y, w: 1.2, d: 0.5 });
      }
    }
  }

  build(f) {
    const th = this.theme, G = new Geo(), out = { props: [], lights: [], windows: [], boxes: [], rooms: [] };
    const y0 = this.ys[f], last = f + 1 >= this.levels, top = last ? this.H : this.ys[f + 1], ceil = last ? this.H - 0.3 : top - 0.25;
    const ctx = { G, out, f, y0, top, ceil, r: rng(this.seed * 7 + f * 1013 + 1) };
    const C = (h) => new THREE.Color(h);
    G.fill(this.fillRings, this.holes[f].map(ring), y0 + 0.01, C(th.floor));
    G.fill(this.fillRings, last ? [] : this.holes[f + 1].map(ring), ceil, C(th.ceil), true);
    for (const h of this.holes[f]) {
      for (const b of [abox(h.s0, h.s1, h.t0, h.t0 + 0.04, y0 - 0.25, y0 + 0.01), abox(h.s0, h.s1, h.t1 - 0.04, h.t1, y0 - 0.25, y0 + 0.01), abox(h.s0, h.s0 + 0.04, h.t0, h.t1, y0 - 0.25, y0 + 0.01), abox(h.s1 - 0.04, h.s1, h.t0, h.t1, y0 - 0.25, y0 + 0.01)]) G.cuboid(b, C(th.wall), true);
    }
    const wallC = C(th.wall);
    for (const e of this.edges) {
      const gaps = f === 0 ? e.gaps : [];
      for (const [u0, u1] of f === 0 ? this.pieces(e) : [[0, e.len]]) G.cuboid(this.edgeBox(e, u0, u1, 0.04, 0.3, y0, top), wallC);
      for (const [u0, u1] of gaps) G.cuboid(this.edgeBox(e, u0, u1, 0.04, 0.3, y0 + DOOR_H, top), wallC);
      const n = Math.floor((e.len - 0.6) / 2.6);
      for (let k = 0; k < n; k++) {
        const u = (e.len - n * 2.6) / 2 + 1.3 + k * 2.6;
        if (gaps.some(([g0, g1]) => u > g0 - 1 && u < g1 + 1)) continue;
        out.windows.push(this.edgeBox(e, u - 0.75, u + 0.75, 0.3, 0.325, y0 + 0.95, Math.min(top - 0.6, y0 + 2.6)));
      }
    }
    if (this.core) this.buildCore(ctx);
    if (this.hall && f < this.hall.dh) this.buildHall(ctx);
    if (this.type === 'library') this.buildLibrary(ctx);
    else if (this.type === 'food' && f === 0) this.buildFood(ctx);
    else this.buildCells(ctx);
    return { geo: G.geometry(), ...out };
  }

  buildCore(ctx) {
    const { G, out, f, y0, top, ceil } = ctx;
    const c = this.core, th = this.theme;
    const wall = new THREE.Color(th.wall), step = new THREE.Color('#c9c2b4'), rail = new THREE.Color(th.rail);
    for (const w of c.walls) G.cuboid({ ...w, y0, y1: top }, wall);
    for (const rp of this.ramps) {
      if (rp.f !== f) continue;
      const up = rp.yb > rp.ya, lo = Math.min(rp.ya, rp.yb), rise = Math.abs(rp.yb - rp.ya);
      const N = Math.max(8, Math.round(rise / 0.18)), run = (rp.s1 - rp.s0) / N;
      for (let i = 0; i < N; i++) {
        const sa = up ? rp.s0 + i * run : rp.s1 - (i + 1) * run;
        const yt = lo + ((i + 1) * rise) / N;
        G.cuboid(abox(sa, sa + run, rp.t0, rp.t1, yt - 0.42, yt), i % 2 ? step : new THREE.Color('#bdb6a8'), true);
      }
    }
    for (const b of this.rails) if (b.f === f) G.cuboid(b, rail);
    out.rooms.push({ s0: c.s0, s1: c.s1, t0: c.st0 - 0.3, t1: c.st1 + 0.3, label: 'Stairs' });
    out.lights.push({ s: (c.ss0 + c.ss1) / 2, t: (c.st0 + c.st1) / 2, y: ceil - 0.05, w: 1.6, d: 0.5 });
    if (c.elev) {
      const e = c.elev, tm = (e.t0 + e.t1) / 2;
      G.cuboid(abox(e.s1 - PT, e.s1, e.t0 + 0.55, e.t1 - 0.55, y0 + 2.4, top), wall);
      G.cuboid(abox(e.s0 + PT, e.s1 - PT, e.t0 + PT, e.t1 - PT, y0 + 0.01, y0 + 0.03), new THREE.Color('#8e959c'));
      out.props.push({ k: 'lift', s: e.s1 + 0.08, y: y0, t: tm, rot: HALF });
      out.lights.push({ s: (e.s0 + e.s1) / 2, t: tm, y: ceil - 0.05, w: 1.0, d: 1.0 });
      out.rooms.push({ s0: e.s0, s1: e.s1, t0: e.t0, t1: e.t1, label: 'Elevator' });
    }
  }

  buildHall(ctx) {
    const { G, out, f, y0 } = ctx;
    const h = this.hall, th = this.theme, dir = h.dir, front = h.front, W2 = this.W / 2, tm = (h.t0 + h.t1) / 2;
    const back = dir > 0 ? h.s1 : h.s0;
    const hctx = { ...ctx, top: f === 0 && h.dh === 2 ? this.ys[1] : ctx.top };
    this.wall(hctx, front, -W2, front, W2, f === 0 ? [[-1.0, 1.0]] : []);
    if (h.t0 > -W2 + 0.5) this.wall(hctx, h.s0, h.t0 - PT / 2, h.s1, h.t0 - PT / 2);
    if (h.t1 < W2 - 0.5) this.wall(hctx, h.s0, h.t1 + PT / 2, h.s1, h.t1 + PT / 2);
    if (f !== 0) return;
    out.rooms.push({ s0: h.s0, s1: h.s1, t0: h.t0, t1: h.t1, label: 'Lecture hall' });
    const depth = Math.abs(h.s1 - h.s0);
    const rows = Math.max(0, Math.min(Math.floor((depth - 4.4) / 0.95), Math.floor((h.top - y0 - 2.7) / RISE)));
    const cols = th.hall.map((c) => new THREE.Color(c));
    const rot = dir > 0 ? -HALF : HALF;
    const at = (d) => front + dir * d;
    G.cuboid(abox(Math.min(at(0.15), at(2.8)), Math.max(at(0.15), at(2.8)), h.t0 + 0.1, h.t1 - 0.1, y0, y0 + 0.18), new THREE.Color('#6b5544'));
    out.boxes.push(abox(Math.min(at(0.15), at(2.8)), Math.max(at(0.15), at(2.8)), h.t0 + 0.1, h.t1 - 0.1, y0, y0 + 0.18));
    for (let k = 1; k <= rows; k++) {
      const a = at(3.6 + (k - 1) * 0.95), b = k === rows ? back : at(3.6 + k * 0.95);
      const yk = y0 + k * RISE;
      const tier = abox(Math.min(a, b), Math.max(a, b), h.t0, h.t1, y0, yk);
      G.cuboid(tier, cols[k % 2]);
      out.boxes.push(tier);
      for (let t = h.t0 + 1.05; t <= h.t1 - 1.0; t += 0.6) {
        if (Math.abs(t - tm) < 0.7) continue;
        out.props.push({ k: 'seat', s: a + dir * 0.62, y: yk, t, rot });
      }
      for (const [ta, tb] of [[h.t0 + 0.95, tm - 0.7], [tm + 0.7, h.t1 - 0.95]]) {
        const d0 = Math.min(a + dir * 0.06, a + dir * 0.34), d1 = Math.max(a + dir * 0.06, a + dir * 0.34);
        out.props.push({ k: 'block', s: (d0 + d1) / 2, y: yk + 0.7, t: (ta + tb) / 2, rot: 0, sx: d1 - d0, sy: 0.04, sz: tb - ta, color: '#b98a5e' });
        out.props.push({ k: 'block', s: a + dir * 0.3, y: yk, t: (ta + tb) / 2, rot: 0, sx: 0.03, sy: 0.7, sz: tb - ta, color: '#8a6142' });
        out.boxes.push(abox(d0, d1, ta, tb, yk, yk + 0.74));
      }
    }
    const sTop = Math.min(h.top - 0.4, y0 + 5.8), sBot = Math.max(y0 + 2.5, sTop - 3.0);
    out.props.push({ k: 'block', s: at(0.1), y: sBot - 0.08, t: tm, rot: 0, sx: 0.05, sy: sTop - sBot + 0.16, sz: Math.min(6.2, h.t1 - h.t0 - 2) + 0.16, color: '#2c3036' });
    out.props.push({ k: 'block', s: at(0.13), y: sBot, t: tm, rot: 0, sx: 0.04, sy: sTop - sBot, sz: Math.min(6.2, h.t1 - h.t0 - 2), color: '#f1f3f4' });
    out.props.push({ k: 'block', s: at(0.15), y: sBot + (sTop - sBot) * 0.35, t: tm - 1.2, rot: 0, sx: 0.02, sy: 0.12, sz: 2.4, color: '#3a69a8' });
    out.props.push({ k: 'block', s: at(0.15), y: sBot + (sTop - sBot) * 0.55, t: tm - 0.4, rot: 0, sx: 0.02, sy: 0.4, sz: 1.6, color: '#d9a441' });
    for (const s of [-1, 1]) out.props.push({ k: 'whiteboard', s: at(0.06), y: y0 + 0.18, t: tm + s * Math.min(4.6, (h.t1 - h.t0) / 2 - 1.6), rot: dir > 0 ? HALF : -HALF });
    out.props.push({ k: 'lectern', s: at(1.6), y: y0 + 0.18, t: tm + Math.min(3, (h.t1 - h.t0) / 2 - 1.5), rot: dir > 0 ? HALF : -HALF });
    out.boxes.push(abox(at(1.6) - 0.35, at(1.6) + 0.35, tm + Math.min(3, (h.t1 - h.t0) / 2 - 1.5) - 0.3, tm + Math.min(3, (h.t1 - h.t0) / 2 - 1.5) + 0.3, y0, y0 + 1.2));
    this.lights(ctx, Math.min(h.s0, h.s1), Math.max(h.s0, h.s1), h.t0, h.t1, h.top - 0.05, 3.6);
  }

  buildCells(ctx) {
    const { out, f, y0, ceil, r } = ctx;
    const th = this.theme;
    if (this.corridor) {
      const c = this.corridor;
      out.rooms.push({ ...c, label: 'Corridor' });
      for (const [a, b] of this.clip(c.s0, 0, c.s1, 0, 1.3)) {
        out.props.push({ k: 'block', s: c.s0 + (a + b) / 2, y: y0, t: 0, rot: 0, sx: b - a, sy: 0.025, sz: 1.6, color: th.runner });
        for (let s = c.s0 + a + 2; s < c.s0 + b - 1; s += 4.2) out.lights.push({ s, t: 0, y: ceil - 0.05, w: 1.3, d: 0.45 });
      }
    }
    const gapT = this.mode === 'enfilade' && this.core ? (this.core.st0 < 0 ? (this.core.st1 + this.W / 2) / 2 : (this.core.st0 - this.W / 2) / 2) : 0;
    const seen = new Set();
    const hallFront = this.hall?.front;
    for (const sl of this.slots) {
      for (const s of [sl.s0, sl.s1]) {
        const key = sl.band + ':' + s.toFixed(2);
        if (seen.has(key) || s <= this.sMin + 0.01 || s >= this.sMax - 0.01 || (hallFront != null && Math.abs(s - hallFront) < 0.01)) continue;
        seen.add(key);
        this.wall(ctx, s, sl.t0, s, sl.t1, this.mode === 'enfilade' ? [[gapT - 0.55, gapT + 0.55]] : []);
      }
      const open = sl.core || (f === 0 && sl.lobby);
      const gap = sl.s1 - sl.s0 > 6 ? [sl.s0 + 0.8, sl.s0 + 1.8] : [sl.s0 + 0.4, sl.s0 + 1.4];
      if (this.mode === 'corridor' && !open) {
        const t = sl.side < 0 ? -CW : CW;
        this.wall(ctx, sl.s0, t, sl.s1, t, sl.usable ? [gap] : []);
        if (sl.usable && sl.s1 - sl.s0 > 3.2) {
          out.props.push({ k: 'block', s: gap[1] + 0.7, y: y0 + 1.25, t: t - sl.side * (PT / 2 + 0.01), rot: 0, sx: 0.6, sy: 0.8, sz: 0.02, color: POSTERS[Math.floor(r() * POSTERS.length)] });
        }
      }
      if (sl.core || !sl.usable) continue;
      this.furnish(ctx, sl, this.kindFor(sl, f, r), gap);
    }
  }

  kindFor(sl, f, r) {
    const w = sl.s1 - sl.s0;
    if (f === 0 && sl.lobby) return 'lobby';
    if (this.type === 'residence') {
      if (this.mode === 'enfilade' && this.slots.length <= 4) return f === 0 ? (sl === this.slots.find((x) => !x.core) ? 'living' : 'kitchen') : 'dorm';
      return r() < (f === 0 ? 0.3 : 0.1) ? (w > 4 && r() < 0.5 ? 'study' : 'lounge') : 'dorm';
    }
    if (sl.side < 0) return r() < 0.14 ? 'lounge' : 'office';
    if (sl.side > 0) return w >= 6 ? (r() < 0.2 ? 'study' : 'classroom') : 'office';
    return w >= 5.5 ? 'classroom' : 'office';
  }

  furnish(ctx, sl, kind, gap) {
    const { out, y0, ceil, r } = ctx;
    const s0 = sl.s0 + 0.35, s1 = sl.s1 - 0.35, sm = (s0 + s1) / 2, inward = sl.side > 0 ? -1 : 1;
    const reach = (dir) => Math.min(...[s0 + 0.3, sm, s1 - 0.3].map((s) => {
      let t = (sl.t0 + sl.t1) / 2;
      while (Math.abs(t - (sl.t0 + sl.t1) / 2) < (sl.t1 - sl.t0) / 2 && this.ok(s, t + dir * 0.1, 0.32)) t += dir * 0.1;
      return Math.abs(t - (sl.t0 + sl.t1) / 2);
    }));
    const t0 = (sl.t0 + sl.t1) / 2 - Math.min(reach(-1), (sl.t1 - sl.t0) / 2 - 0.4), t1 = (sl.t0 + sl.t1) / 2 + Math.min(reach(1), (sl.t1 - sl.t0) / 2 - 0.4), tm = (t0 + t1) / 2;
    const outer = sl.side > 0 ? t1 : t0;
    const faceIn = inward > 0 ? 0 : Math.PI;
    const label = { classroom: 'Classroom', office: 'Office', lobby: 'Lobby', lounge: 'Lounge', dorm: 'Dorm room', study: 'Study room', living: 'Living room', kitchen: 'Kitchen' }[kind];
    out.rooms.push({ s0: sl.s0, s1: sl.s1, t0: sl.t0, t1: sl.t1, label });
    const P = (k, s, t, rot, extra) => this.place(ctx, k, s, t, rot, y0, extra);
    const rug = (w, d, color) => this.place(ctx, 'block', sm, tm, 0, y0, { sx: w, sy: 0.02, sz: d, color, free: true });
    if (kind === 'classroom') {
      P('whiteboard', s1 - 0.06, tm, -HALF);
      P('desk', s1 - 1.3, tm + 1.2, HALF);
      for (let s = s1 - 3.0; s > s0 + 0.5; s -= 1.5) {
        for (let t = t0 + 0.8; t < t1 - 0.6; t += 1.55) {
          if (this.mode === 'corridor' && Math.abs(t - (sl.side > 0 ? t0 : t1)) < 1.0 && s < gap[1] + 0.6) continue;
          if (P('desk', s, t, -HALF)) { P('chair', s - 0.55, t - 0.3, HALF); P('chair', s - 0.55, t + 0.3, HALF); }
        }
      }
      P('plant', s0 + 0.3, outer + inward * 0.3, 0);
    } else if (kind === 'office') {
      if (P('officeDesk', sm, outer + inward * 0.45, faceIn)) P('chair', sm, outer + inward * 1.1, faceIn + Math.PI);
      P('stack', s0 + 0.35, tm, HALF);
      P('plant', s1 - 0.3, outer + inward * 0.3, 0);
      rug(Math.min(2.4, s1 - s0 - 0.6), Math.min(1.8, t1 - t0 - 0.6), RUGS[Math.floor(r() * RUGS.length)]);
    } else if (kind === 'dorm') {
      if (!P('bed', s0 + 0.55, outer + inward * 1.05, faceIn)) P('bed', s1 - 0.55, outer + inward * 1.05, faceIn);
      if (P('desk', s1 - 0.65, outer + inward * 0.3, faceIn)) P('chair', s1 - 0.65, outer + inward * 0.85, faceIn + Math.PI);
      P('wardrobe', s1 - 0.5, outer + inward * (t1 - t0 - 0.3), faceIn + Math.PI);
      rug(1.4, 1.0, RUGS[Math.floor(r() * RUGS.length)]);
      P('plant', s1 - 0.3, outer + inward * 1.25, 0);
    } else if (kind === 'lounge' || kind === 'living') {
      P('tv', s1 - 0.25, tm, -HALF);
      P('sofa', s1 - 2.6, tm, HALF);
      P('sofa', s1 - 1.6, tm - 1.4, 0);
      this.place(ctx, 'block', s1 - 1.55, tm, 0, y0, { sx: 0.6, sy: 0.4, sz: 1.0, color: '#7a5a3e', solid: true });
      rug(2.6, 2.2, RUGS[Math.floor(r() * RUGS.length)]);
      if (s1 - s0 > 5 && P('roundTable', s0 + 1.3, tm, 0)) for (const [ds, dt, ro] of [[0.8, 0, -HALF], [-0.8, 0, HALF], [0, 0.8, Math.PI], [0, -0.8, 0]]) P('chair', s0 + 1.3 + ds, tm + dt, ro);
      P('plant', s0 + 0.3, outer + inward * 0.3, 0);
      if (kind === 'lounge') P('vending', s0 + 0.5, outer + inward * (t1 - t0 - 0.4), faceIn + Math.PI);
    } else if (kind === 'kitchen') {
      P('counter', sm, outer + inward * 0.35, faceIn);
      if (P('roundTable', sm, tm + inward * 0.6, 0)) for (const [ds, dt, ro] of [[0.8, 0, -HALF], [-0.8, 0, HALF]]) P('chair', sm + ds, tm + inward * 0.6 + dt, ro);
    } else if (kind === 'study') {
      for (let s = s0 + 1.3; s < s1 - 1.0; s += 2.8) {
        for (let t = t0 + 1.1; t < t1 - 0.9; t += 2.4) {
          if (P('studyTable', s, t, 0)) for (const [ds, dt, ro] of [[-0.5, 0.75, Math.PI], [0.5, 0.75, Math.PI], [-0.5, -0.75, 0], [0.5, -0.75, 0]]) P('chair', s + ds, t + dt, ro);
        }
      }
    } else if (kind === 'lobby') {
      const d = sl.door;
      if (d) {
        const ds = d.is - d.s, dt = d.it - d.t, l = Math.hypot(ds, dt) || 1;
        const rs = d.is + (ds / l) * 2.2, rt = d.it + (dt / l) * 2.2;
        this.place(ctx, 'reception', rs, rt, Math.atan2(-ds / l, -dt / l), y0, { free: true });
      }
      P('sofa', s0 + 1.1, outer + inward * 0.5, faceIn);
      P('plant', s0 + 0.3, outer + inward * 0.3, 0);
      P('plant', s1 - 0.3, outer + inward * 0.3, 0);
      P('whiteboard', s1 - 0.06, tm, -HALF);
      P('vending', s1 - 0.5, outer + inward * 1.6, -HALF);
      rug(Math.min(3.4, s1 - s0 - 0.6), Math.min(2.4, t1 - t0 - 0.6), '#8a3b3b');
    }
    this.lights(ctx, sl.s0, sl.s1, sl.t0, sl.t1, ceil - 0.05);
  }

  buildLibrary(ctx) {
    const { out, f, y0, ceil, r } = ctx;
    const W2 = this.W / 2;
    let s = this.sMin + 0.6, study = r() < 0.5;
    while (s < this.sMax - 1.5) {
      const w = Math.min(this.sMax - 0.4 - s, study ? 7 : 10.5);
      const e = s + w;
      out.rooms.push({ s0: s, s1: e, t0: -W2, t1: W2, label: study ? 'Study area' : 'Stacks' });
      if (study) {
        for (let ss = s + 1.4; ss < e - 1.0; ss += 3.0) {
          for (let t = -W2 + 1.6; t < W2 - 1.2; t += 2.6) {
            if (this.place(ctx, 'studyTable', ss, t, 0, y0)) for (const [ds, dt, ro] of [[-0.5, 0.75, Math.PI], [0.5, 0.75, Math.PI], [-0.5, -0.75, 0], [0.5, -0.75, 0]]) this.place(ctx, 'chair', ss + ds, t + dt, ro, y0);
          }
        }
      } else {
        for (let ss = s + 0.7; ss < e - 0.5; ss += 1.9) {
          for (let t = -W2 + 1.7; t < W2 - 1.4; t += 1.0) {
            if (Math.abs(t) < 0.95) continue;
            this.place(ctx, 'stack', ss, t, HALF, y0);
          }
        }
      }
      s = e;
      study = !study;
    }
    if (f === 0 && this.doors.length) {
      const d = this.doors[0];
      const ds = d.is - d.s, dt = d.it - d.t, l = Math.hypot(ds, dt) || 1;
      this.place(ctx, 'reception', d.is + (ds / l) * 2.2, d.it + (dt / l) * 2.2, Math.atan2(-ds / l, -dt / l), y0, { free: true });
      this.place(ctx, 'plant', d.is + (ds / l) * 1.2 + (dt / l) * 2.2, d.it + (dt / l) * 1.2 - (ds / l) * 2.2, 0, y0, { free: true });
    }
    this.lights(ctx, this.sMin, this.sMax, -W2, W2, ceil - 0.05, 3.6);
  }

  buildFood(ctx) {
    const { out, y0, ceil } = ctx;
    for (const d of this.doors) {
      const ds = d.is - d.s, dt = d.it - d.t, l = Math.hypot(ds, dt) || 1;
      this.place(ctx, 'reception', d.is + (ds / l) * 2.4, d.it + (dt / l) * 2.4, Math.atan2(-ds / l, -dt / l), y0, { free: true });
      for (const k of [-1, 1]) this.place(ctx, 'sofa', d.is + (ds / l) * 4.6 + (dt / l) * k * 2.4, d.it + (dt / l) * 4.6 - (ds / l) * k * 2.4, Math.atan2(-k * dt / l, k * ds / l), y0, { free: true });
    }
    const W2 = this.W / 2;
    out.rooms.push({ s0: this.sMin, s1: this.sMax, t0: -W2, t1: W2, label: 'Food court' });
    const kinds = ['stallRed', 'stallGreen', 'stallGold', 'stallBlue'];
    const stalls = [];
    for (const e of this.edges.filter((x) => !x.gaps.length && x.len >= 4).sort((a, b) => b.len - a.len)) {
      for (let u = 2; u <= e.len - 2 && stalls.length < 12; u += 3.3) {
        const s = e.a[0] + e.ux * u + e.nx * 1.75, t = e.a[1] + e.uy * u + e.ny * 1.75;
        const rot = Math.atan2(e.nx, e.ny), c = Math.cos(rot), sn = Math.sin(rot);
        const fits = [[-1.6, -1.4], [1.6, -1.4], [1.6, 0.5], [-1.6, 0.5]].every(([a, b]) => this.ok(s + c * a + sn * b, t - sn * a + c * b, 0.2));
        if (!fits || this.kept(s, t, 1.6, 0) || stalls.some(([x, z]) => Math.hypot(x - s, z - t) < 3.25)) continue;
        out.props.push({ k: kinds[stalls.length % kinds.length], s, y: y0, t, rot });
        out.boxes.push({ s: s - sn * 0.45, t: t - c * 0.45, hu: 1.55, hv: 0.95, ux: c, uy: -sn, y0, y1: y0 + 2.7 });
        stalls.push([s, t]);
      }
    }
    const spots = [];
    for (let s = Math.ceil(this.sMin / 3.1) * 3.1; s < this.sMax; s += 3.1) for (let t = Math.ceil(-W2 / 3.1) * 3.1; t < W2; t += 3.1) spots.push([s, t]);
    const [cs, ct] = stalls.length ? stalls.reduce(([a, b], [x, z]) => [a + x / stalls.length, b + z / stalls.length], [0, 0]) : [0, 0];
    spots.sort((a, b) => Math.hypot(a[0] - cs, a[1] - ct) - Math.hypot(b[0] - cs, b[1] - ct));
    let tables = 0;
    for (const [s, t] of spots) {
      if (tables >= 48) break;
      if (stalls.some(([x, z]) => Math.hypot(x - s, z - t) < 4.2)) continue;
      if (!this.place(ctx, 'roundTable', s, t, 0, y0)) continue;
      tables++;
      for (const [ds, dt, ro] of [[0.8, 0, -HALF], [-0.8, 0, HALF], [0, 0.8, Math.PI], [0, -0.8, 0]]) this.place(ctx, 'chair', s + ds, t + dt, ro, y0);
      if (tables % 9 === 4) this.place(ctx, 'plant', s + 1.55, t + 1.55, 0, y0);
    }
    this.lights(ctx, this.sMin, this.sMax, -W2, W2, ceil - 0.05, 3.4);
  }
}
