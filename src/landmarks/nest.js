import * as THREE from 'three';
import { heightAt, baseOf, GROUND } from '../world/terrain.js';
import { colliders, POST, ARCH } from '../world/colliders.js';
import { tiled } from '../render/far.js';
import { libraryMaterial } from '../buildings/materials.js';
import { joinRings } from '../interiors/clip.js';
import { fauxRoom } from '../render/fauxroom.js';

// AMS Student Nest (DIALOG + B+H, 2015), fitted to OSM parts and Esri z20 imagery. Local frame: origin at the west
// wing's north corner, u runs south-south-east along the west facade, v east-north-east across the building.
const O = [-432.1, -700.1], U = [0.472, 0.881], V = [0.881, -0.472];
const AREA = [-441, -700, -392, -736, -322, -620, -398, -612];
const TOP = 22, BOX = 3.6, FLOOR = 3.6, LIFT = 4.4;
/** Storey heights above the Level 1 doors, from the 2012 DIALOG + B+H permit set (sheet A500: L1 87.50, L2 93.60, L4
 *  102.20, roof deck 106.50 m): the overhang's soffit under Level 2, and the south-west block's roof, the Level 4 garden. */
const L2 = 6.1, L4 = 14.7;
/** Level 3 over the doors (interiors/hubdata.js levels), and the curtain walls' head transom, just over the doors. */
const L3 = 10.4, HEAD = 3.3;
/** The Great Hall (2404), the box over the vehicle drop-off: south of grid line 11 (u here), its soffit 92.2 and roof
 *  103.2 m against L1 87.50 (A400 east elevation, A501 section 3), its two columns in the drop-off planter (A201). */
const HALL = { u: 73.7, soffit: 4.7, roof: 15.7, cols: [[112.5, 39.8], [112.5, 43.6]] };
const WING = { u0: 3.9, u1: 53.1, v0: -1.8, v1: 26.6, teeth: 11, rise: 2.7 };
const MAIN = { u0: 4, u1: 69.5, v0: 27.5, v1: 44.5 };
const EDGE_V = 48;
const GARDEN = { u: 69.3, v: 10, ru: 13, rv: 8.5 };
const GROUP = 'nest';

const L = (u, v) => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
const mid = (p) => {
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; }
  return [(x * 2) / p.length, (z * 2) / p.length];
};

function inside(flat, x, z) {
  let s = false;
  for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
    const xi = flat[i], zi = flat[i + 1], xj = flat[j], zj = flat[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) s = !s;
  }
  return s;
}

/** The parts of ring p left and right of the line from a to b (Sutherland–Hodgman, for a line that crosses the outline twice). */
function halve(p, [ax, az], [bx, bz]) {
  const side = (x, z) => (bx - ax) * (z - az) - (bz - az) * (x - ax), out = [[], []];
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length, x0 = p[i], z0 = p[i + 1], x1 = p[j], z1 = p[j + 1], d0 = side(x0, z0), d1 = side(x1, z1);
    if (d0 >= 0) out[0].push(x0, z0);
    if (d0 <= 0) out[1].push(x0, z0);
    if ((d0 > 0 && d1 < 0) || (d0 < 0 && d1 > 0)) {
      const f = d0 / (d0 - d1), x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f;
      out[0].push(x, z);
      out[1].push(x, z);
    }
  }
  return out;
}

/** Picks the Nest's OSM parts by role and sets their heights so the base, the overhangs and the roof agree. */
export function prepareNest(data) {
  const parts = data.buildings.filter((b) => !b.n && b.k !== 'roof' && b.H >= 4 && inside(AREA, ...mid(b.p)));
  if (!parts.length) return null;
  const near = ([x, z], list) => list.slice().sort((a, b) => Math.hypot(...mid(a.p).map((v, i) => v - [x, z][i])) - Math.hypot(...mid(b.p).map((v, i) => v - [x, z][i])))[0];
  const upper = parts.find((b) => (b.m || 0) > 2) || null;
  const ground = parts.filter((b) => b !== upper);
  const main = near([-399, -675], ground), garden = ground.find((b) => b !== main && inside(b.p, ...L(GARDEN.u, GARDEN.v))) || null;
  if (!main) return null;
  const y = baseOf(main), top = y + TOP;
  Object.assign(main, { n: 'AMS Student Nest', H: TOP - 0.1, st: 'glass', lh: TOP + BOX + 3 });
  // The overhang's soffit sits a storey above the door floor (the highest ground under the main block, where the
  // interior's Level 1 goes), so the University Blvd doors under it open.
  let door = -Infinity;
  for (let i = 0; i < main.p.length; i += 2) door = Math.max(door, heightAt(main.p[i], main.p[i + 1]));
  const [mx, mz] = mid(main.p);
  for (let k = 0; k < 64; k++) {
    const x = mx + Math.cos(k * 2.4) * Math.sqrt(k) * 4.5, z = mz + Math.sin(k * 2.4) * Math.sqrt(k) * 4.5;
    if (inside(main.p, x, z)) door = Math.max(door, heightAt(x, z));
  }
  const gy = door + GROUND + L4;
  let hall = null, patio = null;
  if (upper) {
    // The upper floors' outline wraps the main block: the Great Hall's box south of grid line 11, a strip west of the
    // Knoll face (the Gallery patio, no interior), and the north and east strips (the Ubyssey, the East Lounge).
    const base = baseOf(upper), soffit = Math.max(upper.m || 0, door + GROUND + L2 - 0.35 - base);
    const along = (x, z) => (x - O[0]) * U[0] + (z - O[1]) * U[1], across = (x, z) => (x - O[0]) * V[0] + (z - O[1]) * V[1];
    const [a, b] = halve(upper.p, L(HALL.u, 0), L(HALL.u, 1)), [hp, rest] = along(...mid(a)) > HALL.u ? [a, b] : [b, a];
    const [c, d] = halve(rest, L(0, 0), L(1, 0)), [wp, sp] = across(...mid(c)) < 0 ? [c, d] : [d, c];
    Object.assign(upper, { p: sp, H: top - base, m: soffit, skip: true, wingOf: main });
    if (hp.length >= 6) data.buildings.push(hall = { p: hp, id: upper.id * 10 + 1, y: base, H: door + GROUND + HALL.roof - base, m: door + GROUND + HALL.soffit - base, l: 2, skip: true, wingOf: main });
    if (wp.length >= 6) data.buildings.push(patio = { p: wp, id: upper.id * 10 + 2, y: base, H: top - base, m: soffit, l: 4, skip: true });
  }
  if (garden) Object.assign(garden, { H: gy - baseOf(garden), st: 'modern', c: '#64605f', bare: true, wingOf: main });
  const wings = [garden, upper, hall].filter(Boolean);
  if (wings.length) Object.assign(main, { wings, ip: joinRings(main.p, ...wings.map((w) => w.p)) });
  return { main, upper, garden, hall, patio, y, top, gy };
}

const ringEdges = (p) => {
  let area = 0;
  const n = p.length / 2, out = [];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; }
  const sgn = area > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1], len = Math.hypot(bx - ax, bz - az);
    if (len < 0.5) continue;
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    out.push({ ax, az, bx, bz, len, ux, uz, nx: uz * sgn, nz: -ux * sgn });
  }
  return out;
};

function rng(seed) {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Builds the Nest into the landmark merges: dark panel boxes with staggered slot windows over a glazed ground floor,
 *  round columns under the overhangs, the sawtooth glulam roof over the west wing, the raised main box with its long
 *  atrium skylight, and the oval rooftop garden. */
export function addNest(N, { M, mats, merge, box, T, group }) {
  const side = THREE.DoubleSide;
  const solid = M('#ffffff', { vertexColors: true, roughness: 0.8, side });
  // The door level: the curtain walls' transoms sit on the real storeys from it, and the glass's faux interior on its
  // floor plates. The faux glass is its own material on clones of the glass meshes, kept out of the scene until the hubs
  // swap it in (activities/hubs/hubs.js), so nobody without hubs compiles it.
  const fl = N.gy - L4;
  const glazeOf = () => M('#ffffff', { vertexColors: true, roughness: 0.35, metalness: 0.05, emissive: new THREE.Color('#ffd49a'), emissiveIntensity: 0, side });
  const glaze = glazeOf(), faux = fauxRoom(glazeOf(), [fl - 4, fl, fl + L2, fl + L3, fl + L4], N.top);
  const clad = libraryMaterial('fibre-cement', { vertexColors: true });
  const paints = {
    panel: [clad, '#8a8385'], frame: [solid, '#eeede8'], roof: [solid, '#dcdcd6'], soffit: [solid, '#e4e0d8'], column: [solid, '#d9d6ce'],
    saw: [solid, '#efefea'], wood: [solid, '#b07a46'], lawn: [solid, '#5f7f3c'], mullion: [solid, '#4b5257'], chair: [solid, '#9cc43c'],
    win: [glaze, '#8fa8b4'], curtain: [glaze, '#6a8594'], green: [glaze, '#5f8f84'], sky: [glaze, '#a7c7bb'],
  };
  const m = Object.fromEntries(Object.keys(paints).map((k) => [k, k]));
  const lists = new Map([[solid, { pos: [], col: [] }], [glaze, { pos: [], col: [] }], [clad, { pos: [], col: [] }]]);
  const tint = Object.fromEntries(Object.entries(paints).map(([k, [, c]]) => [k, new THREE.Color(c)]));
  const tri = (key, ...pts) => {
    const L = lists.get(paints[key][0]), c = tint[key];
    for (const q of pts) { L.pos.push(q[0], q[1], q[2]); L.col.push(c.r, c.g, c.b); }
  };
  const put = (key, geo, mx) => {
    const g = (geo.index ? geo.toNonIndexed() : geo).applyMatrix4(mx), a = g.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) tri(key, [a[i], a[i + 1], a[i + 2]]);
  };
  const quad = (mat, a, b, c, d) => tri(mat, a, b, c, a, c, d);
  const P = (u, v, y) => { const [x, z] = L(u, v); return [x, y, z]; };
  const yaw = (ux, uz) => -Math.atan2(uz, ux);
  const { main, upper, garden, y, top } = N;

  const windows = (e, y0, y1, off, seed) => {
    const r = rng(seed);
    const cols = [];
    for (let s = 1.2 + r() * 0.8; s < e.len - 1.2; s += 1.3 + r() * 1.3) cols.push([s, [0.45, 0.55, 0.7, 0.95][Math.floor(r() * 4)]]);
    for (let f = y0 + 0.9; f + 2.3 < y1 - 0.3; f += FLOOR) {
      for (const [s0, w] of cols) {
        if (r() < 0.22) continue;
        const s = s0 + (r() - 0.5) * 0.5, h = 2.4 + r() * 0.4;
        const at = (ds, dy, o) => [e.ax + e.ux * (s + ds) + e.nx * o, f + dy, e.az + e.uz * (s + ds) + e.nz * o];
        const fw = w / 2 + 0.08;
        quad(m.frame, at(-fw, -0.08, off + 0.03), at(fw, -0.08, off + 0.03), at(fw, h + 0.08, off + 0.03), at(-fw, h + 0.08, off + 0.03));
        quad(m.win, at(-w / 2, 0, off + 0.06), at(w / 2, 0, off + 0.06), at(w / 2, h, off + 0.06), at(-w / 2, h, off + 0.06));
      }
    }
  };
  const wall = (mat, e, y0, y1, off) => {
    const a = [e.ax + e.nx * off, e.az + e.nz * off], b = [e.bx + e.nx * off, e.bz + e.nz * off];
    if (e.ux * e.nz - e.uz * e.nx > 0) quad(mat, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]);
    else quad(mat, [b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]]);
    if (off > 0.05) {
      quad(m.soffit, [e.ax, y0, e.az], [e.bx, y0, e.bz], [b[0], y0, b[1]], [a[0], y0, a[1]]);
      quad(m.roof, [e.ax, y1, e.az], [e.bx, y1, e.bz], [b[0], y1, b[1]], [a[0], y1, a[1]]);
    }
  };
  const curtain = (e, y0, y1, off) => {
    wall(m.curtain, e, y0, y1, off);
    const Mt = merge(mats.metal), G = merge(mats.glulam);
    for (let s = 0.75; s < e.len; s += 1.5) {
      const x = e.ax + e.ux * s + e.nx * (off + 0.06), z = e.az + e.uz * s + e.nz * (off + 0.06);
      Mt.add(box(0.08, y1 - y0, 0.1), T(x, (y0 + y1) / 2, z, yaw(e.ux, e.uz)));
      if (Math.round(s / 1.5) % 2) G.add(box(0.14, y1 - y0, 0.45), T(x + e.nx * 0.25, (y0 + y1) / 2, z + e.nz * 0.25, yaw(e.ux, e.uz)));
    }
    for (const f of [fl + HEAD - 4, fl + HEAD, fl + L2, fl + L3, fl + L4]) if (f > y0 + 0.5 && f < y1 - 0.5) Mt.add(box(e.len, 0.35, 0.12), T((e.ax + e.bx) / 2 + e.nx * (off + 0.06), f, (e.az + e.bz) / 2 + e.nz * (off + 0.06), yaw(e.ux, e.uz)));
  };
  const columns = (pts, y1) => {
    for (const [x, z] of pts) {
      const g = heightAt(x, z) - 0.2;
      put(m.column, new THREE.CylinderGeometry(0.34, 0.38, y1 - g, 12), T(x, (g + y1) / 2, z));
      colliders.cyl(x, z, 0.38, g, y1, POST, GROUP);
    }
  };
  const inMain = (x, z) => inside(main.p, x, z);

  // The upper floors' parts (the strips round the main block, the Gallery patio strip, the Great Hall's box), each from
  // its soffit to its own roof. Where two parts meet only the taller one's wall above the other shows.
  const parts = [upper, N.patio, N.hall].filter(Boolean).map((b) => ({ b, y0: baseOf(b) + (b.m || 0), y1: baseOf(b) + b.H }));
  for (const q of parts) {
    const { b, y0, y1 } = q, cols = [], hall = b === N.hall;
    for (const e of ringEdges(b.p)) {
      const cx = (e.ax + e.bx) / 2, cz = (e.az + e.bz) / 2, ox = cx + e.nx * 0.6, oz = cz + e.nz * 0.6;
      if (inMain(ox, oz)) continue;
      const o = parts.find((r) => r !== q && inside(r.b.p, ox, oz));
      const east = e.nx * V[0] + e.nz * V[1] > 0.7;
      for (const [a, c] of o ? [[y0, Math.min(y1, o.y0)], [Math.max(y0, o.y1), y1]] : [[y0, y1]]) {
        if (c - a < 0.05) continue;
        if (hall ? !east : east) curtain(e, a, c, 0);
        else if (!hall && cz > -650) {
          wall(m.green, e, a, c, 0);
          const Mt = merge(mats.metal);
          for (let s = 0.4; s < e.len; s += 0.8) Mt.add(box(0.06, c - a, 0.3), T(e.ax + e.ux * s + e.nx * 0.18, (a + c) / 2, e.az + e.uz * s + e.nz * 0.18, yaw(e.ux, e.uz)));
        } else {
          wall(m.panel, e, a, c, 0);
          windows(e, a + 0.4, c, 0, Math.round(e.ax * 13 + e.az * 7));
        }
      }
      if (o && o.y1 >= y1) continue;
      quad(m.frame, [e.ax, y1, e.az], [e.bx, y1, e.bz], [e.bx, y1 + 1.1, e.bz], [e.ax, y1 + 1.1, e.az]);
      colliders.obb(cx, cz, e.ux, e.uz, e.len / 2, 0.15, y1, y1 + 1.1, POST, GROUP);
      if (!hall && e.len > 6 && !inMain(cx - e.nx * 1.2, cz - e.nz * 1.2)) {
        for (let s = 3; s < e.len - 2; s += 8) cols.push([e.ax + e.ux * s - e.nx * 1.1, e.az + e.uz * s - e.nz * 1.1]);
      }
    }
    const flat = [];
    for (let i = 0; i < b.p.length; i += 2) flat.push(new THREE.Vector2(b.p[i], b.p[i + 1]));
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(flat, [])) {
      const v = [i, j, k].map((n) => flat[n]);
      tri(m.roof, ...v.map((p) => [p.x, y1 + 0.02, p.y]));
      tri(m.soffit, ...v.map((p) => [p.x, y0, p.y]));
    }
    columns(hall ? HALL.cols.map(([u, v]) => L(u, v)) : cols.filter(([x, z]) => !inMain(x, z) && !parts.some((r) => r !== q && inside(r.b.p, x, z))), y0);
  }

  if (garden) {
    const gy = N.gy, gb = baseOf(garden);
    for (const e of ringEdges(garden.p)) {
      const cx = (e.ax + e.bx) / 2, cz = (e.az + e.bz) / 2;
      if (e.len < 2 || inMain(cx + e.nx * 0.6, cz + e.nz * 0.6)) continue;
      wall(m.panel, e, gb + LIFT, gy + 0.05, 0.3);
      curtain(e, Math.min(gb, heightAt(cx, cz)) - 0.3, gb + LIFT, 0.12);
      windows(e, gb + LIFT + 0.3, gy, 0.3, Math.round(e.ax * 11 + e.az * 5));
      quad(m.frame, [e.ax, gy, e.az], [e.bx, gy, e.bz], [e.bx, gy + 1.1, e.bz], [e.ax, gy + 1.1, e.az]);
    }
    const ry = Math.atan2(U[0], U[1]);
    const [gx, gz] = L(GARDEN.u, GARDEN.v);
    put(m.lawn, new THREE.CylinderGeometry(1, 1, 0.45, 32), T(gx, gy + 0.22, gz, ry, 0, 0, GARDEN.rv, 1, GARDEN.ru));
    merge(mats.concrete).add(new THREE.CylinderGeometry(1, 1, 0.6, 32, 1, true), T(gx, gy + 0.3, gz, ry, 0, 0, GARDEN.rv + 0.3, 1, GARDEN.ru + 0.3));
    colliders.obb(gx, gz, U[0], U[1], GARDEN.ru, GARDEN.rv, gy, gy + 0.45, ARCH, GROUP);
    const H = merge(mats.hedge), S = merge(mats.soil);
    const r = rng(415);
    for (let k = -4; k <= 4; k++) {
      const du = k * 2.4, span = GARDEN.rv * Math.sqrt(Math.max(0, 1 - (du / GARDEN.ru) ** 2)) - 1.2;
      if (span < 1 || Math.abs(du - 4) < 2) continue;
      const [x, z] = L(GARDEN.u + du, GARDEN.v);
      S.add(box(span * 2, 0.25, 1.1), T(x, gy + 0.5, z, ry));
      for (let s = -span + 0.6; s < span - 0.4; s += 0.9 + r() * 0.6) {
        const [px, pz] = L(GARDEN.u + du + (r() - 0.5) * 0.4, GARDEN.v + s);
        H.add(new THREE.IcosahedronGeometry(0.32 + r() * 0.25, 0), T(px, gy + 0.75, pz, r() * 6));
      }
    }
    const [hx, hz] = L(GARDEN.u - 3.5, GARDEN.v + 1.9);
    merge(mats.glass).add(box(13.5, 2.4, 3.2), T(hx, gy + 1.65, hz, ry));
    merge(mats.darkMetal).add(box(13.7, 0.15, 0.15), T(hx, gy + 2.9, hz, ry));
    colliders.obb(hx, hz, V[0], V[1], 6.75, 1.6, gy + 0.45, gy + 2.85, ARCH, GROUP);
    for (let k = 0; k < 4; k++) {
      const [px, pz] = L(GARDEN.u + GARDEN.ru + 1.2, GARDEN.v - 4.5 + k * 3);
      merge(mats.wood).add(box(2.2, 0.6, 1.2), T(px, gy + 0.3, pz, ry));
    }
  }

  const ty = top + 0.02;
  const { u0, u1, v0, v1, teeth, rise } = WING, pitch = (u1 - u0) / teeth;
  for (let k = 0; k < teeth; k++) {
    const a = u0 + k * pitch, b = a + pitch, hi = ty + rise;
    quad(m.saw, P(a, v0, hi), P(a, v1, hi), P(b, v1, ty), P(b, v0, ty));
    quad(m.wood, P(a, v0, hi - 0.3), P(a, v1, hi - 0.3), P(b, v1, ty - 0.3), P(b, v0, ty - 0.3));
    quad(m.sky, P(a, 0, ty), P(a, v1 - 0.3, ty), P(a, v1 - 0.3, hi - 0.3), P(a, 0, hi - 0.3));
    for (const v of [0, v1 - 0.3]) tri(m.sky, P(a, v, ty), P(a, v, hi - 0.3), P(b, v, ty));
    for (const v of [v0, v1]) {
      quad(m.saw, P(a, v, hi), P(b, v, ty), P(b, v, ty - 0.3), P(a, v, hi - 0.3));
    }
    put(m.saw, box(0.12, rise, 0.12), T(...P(a, v1 - 0.3, ty + rise / 2)));
    colliders.obb(...L((a + b) / 2, (v0 + v1) / 2), U[0], U[1], pitch / 2, (v1 - v0) / 2, ty, ty + rise * 0.5, ARCH, GROUP);
  }
  const steps = merge(mats.concrete), [kx, kz] = L(WING.u1 - 4, -1.5);
  for (let k = 0; k < 5; k++) {
    const R = 4.5 + k * 2.3, n = Math.ceil(R * 1.6);
    for (let i = 0; i < n; i++) {
      const a0 = -1.15 + (2.3 * i) / n, a1 = -1.15 + (2.3 * (i + 1)) / n, am = (a0 + a1) / 2;
      const dir = (a) => [-V[0] * Math.cos(a) + U[0] * Math.sin(a), -V[1] * Math.cos(a) + U[1] * Math.sin(a)];
      const [dx, dz] = dir(am), x = kx + dx * R, z = kz + dz * R, gyk = heightAt(x, z), seg = R * (a1 - a0) + 0.05;
      if (inMain(x, z) || (garden && inside(garden.p, x, z))) continue;
      steps.add(box(seg, 0.5, 0.55), T(x, gyk + 0.05, z, Math.atan2(dx, dz)));
      colliders.obb(x, z, -dz, dx, seg / 2, 0.28, gyk - 0.2, gyk + 0.3, ARCH, GROUP);
    }
  }
  const PU = [-7.5, 11.5], PV = [-6.2, 0];
  let lo = Infinity, hi = -Infinity;
  for (const u of [PU[0], (PU[0] + PU[1]) / 2, PU[1]]) for (const v of PV) { const h = heightAt(...L(u, v)); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const deck = Math.max(hi + 0.15, y + 0.15), pyaw = Math.atan2(U[0], U[1]);
  const [pcx, pcz] = L((PU[0] + PU[1]) / 2, (PV[0] + PV[1]) / 2), plen = PU[1] - PU[0], pw = PV[1] - PV[0];
  if (deck - lo < 3.5) {
    merge(mats.concrete).add(box(pw, deck - lo + 0.4, plen), T(pcx, (deck + lo - 0.4) / 2, pcz, pyaw));
    colliders.obb(pcx, pcz, U[0], U[1], plen / 2, pw / 2, lo - 0.4, deck, ARCH, GROUP);
    for (let s = 0, n = Math.ceil((deck - lo) / 0.17); s < n; s++) {
      const [sx, sz] = L(PU[1] + 0.2 + s * 0.32, (PV[0] + PV[1]) / 2 - 0.4), top = deck - s * ((deck - lo) / n);
      if (top < heightAt(sx, sz) - 0.05) break;
      merge(mats.concrete).add(box(pw - 0.8, 0.2, 0.34), T(sx, top - 0.1, sz, pyaw));
      colliders.obb(sx, sz, U[0], U[1], 0.17, (pw - 0.8) / 2, top - 0.3, top, ARCH, GROUP);
    }
    const [gx, gz] = L((PU[0] + PU[1]) / 2, PV[0] + 0.05);
    merge(mats.glass).add(box(0.05, 1.05, plen - 0.2), T(gx, deck + 0.52, gz, pyaw));
    merge(mats.metal).add(box(0.07, 0.07, plen - 0.2), T(gx, deck + 1.05, gz, pyaw));
    colliders.obb(gx, gz, U[0], U[1], plen / 2, 0.05, deck, deck + 1.05, POST, GROUP);
    const [ex, ez] = L(PU[0] + 0.05, (PV[0] + PV[1]) / 2);
    merge(mats.glass).add(box(pw, 1.05, 0.05), T(ex, deck + 0.52, ez, pyaw));
    colliders.obb(ex, ez, U[0], U[1], 0.05, pw / 2, deck, deck + 1.05, POST, GROUP);
    for (let k = 0; k < 4; k++) {
      const [tx, tz] = L(PU[0] + 2.5 + k * 4.2, -3.2);
      put(m.frame, new THREE.CylinderGeometry(0.4, 0.4, 0.05, 10), T(tx, deck + 0.74, tz));
      put(m.mullion, new THREE.CylinderGeometry(0.04, 0.04, 0.72, 5), T(tx, deck + 0.36, tz));
      for (let c = 0; c < 4; c++) {
        const a = (c * Math.PI) / 2 + k, cx = tx + Math.cos(a) * 0.7, cz = tz + Math.sin(a) * 0.7;
        put(m.chair, box(0.42, 0.45, 0.42), T(cx, deck + 0.23, cz, -a));
        put(m.chair, box(0.42, 0.45, 0.06), T(cx + Math.cos(a) * 0.2, deck + 0.68, cz + Math.sin(a) * 0.2, -a + Math.PI / 2));
      }
    }
  }
  {
    // The west glass runs to the south-west wing, which stands out past it on the Knoll side.
    let ue = WING.u1 + 0.3;
    while (garden && ue > WING.u0 && inside(garden.p, ...L(ue, -0.6))) ue -= 0.1;
    const [ax, az] = L(WING.u0 - 3.9, 0), [bx, bz] = L(ue, 0), len = Math.hypot(bx - ax, bz - az);
    curtain({ ax, az, bx, bz, len, ux: U[0], uz: U[1], nx: -V[0], nz: -V[1] }, Math.min(heightAt(ax, az), heightAt(bx, bz)) - 0.3, ty - 0.05, 0.15);
  }
  const wcols = [];
  for (let u = u0 + 2.2; u < u1 - 1; u += 7.4) wcols.push(L(u, -1.2));
  columns(wcols.filter(([x, z]) => !(garden && inside(garden.p, x, z))), ty - 0.3);

  const mt = ty + BOX, ring = [[MAIN.u0, MAIN.v0], [MAIN.u1, MAIN.v0], [MAIN.u1, MAIN.v1], [MAIN.u0, MAIN.v1]];
  for (let i = 0; i < 4; i++) {
    const [ua, va] = ring[i], [ub, vb] = ring[(i + 1) % 4];
    const [ax, az] = L(ua, va), [bx, bz] = L(ub, vb), len = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / len, uz = (bz - az) / len, e = { ax, az, bx, bz, len, ux, uz, nx: -uz, nz: ux };
    const [cx, cz] = L((MAIN.u0 + MAIN.u1) / 2, (MAIN.v0 + MAIN.v1) / 2);
    if ((ax - cx) * e.nx + (az - cz) * e.nz < 0) { e.nx = -e.nx; e.nz = -e.nz; }
    wall(m.panel, e, ty, mt, 0);
    windows(e, ty - 0.5, mt, 0, Math.round(ax * 3 + az * 17));
    quad(m.frame, [ax, mt, az], [bx, mt, bz], [bx, mt + 0.7, bz], [ax, mt + 0.7, az]);
    colliders.obb((ax + bx) / 2, (az + bz) / 2, ux, uz, len / 2, 0.2, ty, mt + 0.7, ARCH, GROUP);
  }
  quad(m.roof, P(MAIN.u0, MAIN.v0, mt), P(MAIN.u1, MAIN.v0, mt), P(MAIN.u1, MAIN.v1, mt), P(MAIN.u0, MAIN.v1, mt));
  colliders.obb(...L((MAIN.u0 + MAIN.u1) / 2, (MAIN.v0 + MAIN.v1) / 2), U[0], U[1], (MAIN.u1 - MAIN.u0) / 2, (MAIN.v1 - MAIN.v0) / 2, mt - 0.3, mt, ARCH, GROUP);
  const units = merge(mats.metal);
  for (const [u, v, w, d] of [[50, 36, 6, 4], [22, 34, 2.5, 9], [60, 40, 2, 2]]) units.add(box(d, 1.6, w), T(...P(u, v, mt + 0.8), Math.atan2(U[0], U[1])));
  quad(m.sky, P(MAIN.u0, MAIN.v1, mt), P(MAIN.u1, MAIN.v1, mt), P(MAIN.u1, EDGE_V, ty), P(MAIN.u0, EDGE_V, ty));
  for (const u of [MAIN.u0, MAIN.u1]) tri(m.sky, P(u, MAIN.v1, mt), P(u, EDGE_V, ty), P(u, MAIN.v1, ty));
  for (let u = MAIN.u0; u <= MAIN.u1 + 0.01; u += 2.5) quad(m.mullion, P(u - 0.06, MAIN.v1, mt + 0.04), P(u + 0.06, MAIN.v1, mt + 0.04), P(u + 0.06, EDGE_V, ty + 0.04), P(u - 0.06, EDGE_V, ty + 0.04));

  const glass = [];
  for (const [mat, { pos, col }] of lists) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    for (const t of tiled(group, g, mat)) {
      t.castShadow = true;
      t.receiveShadow = true;
      if (mat === glaze) glass.push(t);
    }
  }
  const fauxes = glass.map((t) => {
    const f = t.clone();
    f.material = faux;
    f.layers = t.layers;
    return f;
  });
  return {
    setGlow(v) { glaze.emissiveIntensity = faux.emissiveIntensity = v * 0.7; },
    glass: { plain: glaze, faux, meshes: glass, fauxes },
  };
}
