import * as THREE from 'three';
import { heightAt, WATER_LEVEL } from './terrain.js';
import { colliders, ARCH, POST } from './colliders.js';
import { kerbPark } from './clear.js';
import { bake, baking } from './bake.js';
import { DRIVE, PAINT, PAINTS } from './vehicledata.js';

const RANGE = 220;
const C = Object.fromEntries(Object.entries({ glass: '#26313b', tyre: '#1c1d1f', rim: '#8d9398', lamp: '#ece8d6', tail: '#a8221e', trim: '#2b2e31', white: '#eef1f3', navy: '#1f3d78', roof: '#c4c9cc', sign: '#f0b43a', bellows: '#3a3d40', plate: '#e4e6e0', dash: '#4a4e55', seat: '#565b63', liner: '#c9c5bb', floor: '#5c5f63', pole: '#d9b430', bseat: '#2f4a7a', wood: '#9b7650', plank: '#6e5236', winCar: '#3c5a6c', winBus: '#5f8aa3', winBox: '#4b5f6a', crate: '#3d4147', aero: '#555b62', ride: '#e8197f', hair: '#2a211c' }).map(([k, v]) => [k, new THREE.Color(v)]));

const GLASS = new Set([C.winCar, C.winBus, C.winBox]);
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), I = new THREE.Matrix4();
const at = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
/** How far a seated avatar's root sits below the seat surface (its hips rest on it), as on street furniture. */
const SIT = 0.45;
/** A seated avatar's head top above its hips, plus the roof's thickness; and the hips-to-head length it reclines about. */
const HEAD = 0.93, TORSO = 0.8;
const _p = new THREE.Vector3(), _r = new THREE.Quaternion(), _t = new THREE.Euler();

/** The matrix a vehicle is drawn with, from its position, heading, pitch and roll. */
const carMatrix = (it, out) => out.compose(_p.set(it.x, it.y - 0.04, it.z), _r.setFromEuler(_t.set(it.pitch, it.a, it.roll, 'YXZ')), _s);

/** Puts a seated avatar's root in `seat` of a vehicle drawn with matrix `m`: rigidly, position and orientation both, turned `turn` rad about the vertical (a rod cast from the seat). */
export function seatOn(m, seat, root, turn = 0) {
  root.position.set(seat.x, seat.y + 0.04, seat.z).applyMatrix4(m);
  root.quaternion.setFromRotationMatrix(m);
  if (turn) root.quaternion.premultiply(_r.setFromAxisAngle(UP, turn));
}
const pane = (w, h) => new THREE.PlaneGeometry(w, h);

function hull(pts) {
  const P = [], c = new THREE.Vector3(), pos = [], n = pts.length;
  for (const s of [1, -1]) for (const [z, y, w] of pts) P.push(new THREE.Vector3(s * w, y, z));
  for (const p of P) c.add(p);
  c.divideScalar(P.length);
  const tri = (a, b, d) => {
    if (_a.subVectors(b, a).cross(_b.subVectors(d, a)).dot(_c.copy(a).add(b).add(d).divideScalar(3).sub(c)) < 0) [b, d] = [d, b];
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
  };
  for (let i = 1; i < n - 1; i++) {
    tri(P[0], P[i], P[i + 1]);
    tri(P[n], P[n + i], P[n + i + 1]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(P[i], P[j], P[n + j]);
    tri(P[i], P[n + j], P[n + i]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function bar(a, b, t, d = t) {
  _a.fromArray(a);
  _b.fromArray(b).sub(_a);
  const len = _b.length();
  return [box(t, len, d), new THREE.Matrix4().compose(_v.copy(_a).addScaledVector(_b, 0.5), _q.setFromUnitVectors(UP, _b.normalize()), _s)];
}

function wheels(parts, x, r, zs, arch) {
  zs.forEach((z, i) => {
    const ax = Array.isArray(arch) ? arch[i] : arch;
    for (const s of [-1, 1]) {
      parts.push([new THREE.CylinderGeometry(r, r, 0.24, 8), at(s * x, r, z, 0, 0, Math.PI / 2), C.tyre]);
      parts.push([new THREE.CylinderGeometry(r * 0.6, r * 0.6, 0.02, 6), at(s * (x + 0.125), r, z, 0, 0, Math.PI / 2), C.rim]);
      parts.push([new THREE.CylinderGeometry(r + 0.07, r + 0.07, 0.006, 5, 1, false, 0, Math.PI), at(s * ax, r, z, 0, 0, Math.PI / 2), C.trim]);
    }
  });
}

const frame = (d) => {
  const truck = !!d.boxH, yb = d.y0 + (truck ? 0.75 : d.body), len = truck ? d.cabLen - 0.1 : d.cabLen, cz = truck ? d.L / 2 - d.cabLen / 2 - 0.05 : d.cabZ;
  const zf = cz + len / 2, zb = cz - len / 2, gw = d.W / 2 - (truck ? 0.1 : 0.07);
  return { truck, yb, yr: yb + (truck ? d.cabH : d.cab), zf, zb, zrf: zf - (truck ? 0.55 : d.front), zrb: zb + (truck ? 0.02 : d.back), gw, tw: gw * (truck ? 0.92 : 0.84), hw: d.W / 2 };
};

function greenhouse(parts, { yb, yr, zf, zb, zrf, zrb, gw, tw, truck }, paint, pillars) {
  parts.push([hull([[zf, yb - 0.01, gw], [zrf, yr, tw], [zrb, yr, tw], [zb, yb - 0.01, gw]]), I, truck ? C.winBox : C.winCar]);
  parts.push([hull([[zrf + 0.05, yr - 0.015, tw + 0.025], [zrf - 0.07, yr + 0.04, tw - 0.03], [zrb + 0.07, yr + 0.04, tw - 0.03], [zrb - 0.05, yr - 0.015, tw + 0.025]]), I, paint]);
  for (const s of [-1, 1]) for (const k of pillars) parts.push([...bar([s * gw, yb - 0.01, zf + (zb - zf) * k], [s * tw, yr, zrf + (zrb - zrf) * k], k ? 0.09 : 0.07), paint]);
}

const PAL = Object.fromEntries(Object.entries(PAINT).map(([k, v]) => [k, new THREE.Color(v)]));

function car(d) {
  const { L, y0, r, wz, wr = wz, pillars = [0, 0.48, 1], nose = 0.2, hood = 0.32, grille = true } = d, f = frame(d), { yb, zf, zb, hw } = f, ya = y0 + 0.08, Z = L / 2, c = Math.min(0.22, (zb + Z) * 0.6), tilt = Math.atan2(0.05, yb - ya);
  return (paint) => {
    const parts = [
      [hull([[zf, ya, hw], [Z - 0.22, ya, hw], [Z, ya + 0.16, hw - 0.03], [Z, yb - nose, hw - 0.05], [Z - hood, yb - 0.02, hw - 0.07], [zf, yb, hw - 0.05]]), I, paint],
      [hull([[zb, ya, hw], [-Z + c, ya, hw], [-Z, ya + 0.16, hw - 0.03], [-Z, yb - 0.18, hw - 0.05], [-Z + c, yb - 0.02, hw - 0.07], [zb, yb, hw - 0.05]]), I, paint],
      [box(d.W - 0.08, 0.16, 0.12), at(0, ya + 0.12, Z - 0.055), C.trim],
      [box(d.W - 0.08, 0.16, 0.12), at(0, ya + 0.12, -Z + 0.055), C.trim],
      [box(0.46, 0.11, 0.02), at(0, ya + 0.13, Z + 0.01), C.plate],
      [box(0.46, 0.11, 0.02), at(0, yb - 0.32, -Z - 0.005), C.plate],
    ];
    if (grille) parts.push([box(d.W - 1.25, 0.14, 0.04), at(0, yb - 0.27, Z - 0.005), C.trim]);
    greenhouse(parts, f, paint, pillars);
    for (const s of [-1, 1]) {
      parts.push([box(0.08, yb - ya, zf - zb), at(s * (hw - 0.065), (ya + yb) / 2, (zf + zb) / 2, 0, 0, s * tilt), paint]);
      parts.push([box(0.42, 0.12, 0.06), at(s * (hw - 0.3), yb - nose - 0.06, Z - 0.02, 0, -0.3), C.lamp]);
      parts.push([box(0.36, 0.13, 0.04), at(s * (hw - 0.26), yb - 0.25, -Z), C.tail]);
      parts.push([box(0.07, 0.1, 0.17), at(s * (hw + 0.035), yb + 0.08, zf - 0.22), paint]);
    }
    wheels(parts, hw - 0.115, r, [wz, -wr], hw - 0.003);
    return parts;
  };
}

const coupe = (d) => (paint) => {
  const parts = car(d)(paint);
  parts.push([box(d.W - 0.3, 0.05, 0.32), at(0, d.y0 + d.body + 0.2, -d.L / 2 + 0.2), C.trim]);
  for (const s of [-1, 1]) parts.push([box(0.06, 0.18, 0.06), at(s * (d.W / 2 - 0.4), d.y0 + d.body + 0.08, -d.L / 2 + 0.22), C.trim]);
  return parts;
};

const ev = (d) => (paint) => {
  const parts = car(d)(paint), { yr, zrf, zrb, tw, hw } = frame(d), r = d.r;
  parts.push([box(2 * tw - 0.16, 0.012, zrf - zrb - 0.1), at(0, yr + 0.047, (zrf + zrb) / 2), C.glass]);
  for (const z of [d.wz, -d.wz]) for (const s of [-1, 1]) parts.push([new THREE.CylinderGeometry(r * 0.86, r * 0.86, 0.02, 8), at(s * (hw + 0.02), r, z, 0, 0, Math.PI / 2), C.aero]);
  return parts;
};

const rideshare = (d) => (paint) => {
  const parts = car(d)(paint), { yb, yr, zf } = frame(d), [y, z, w, h] = topper(d);
  parts.push([box(w + 0.06, 0.04, 0.26), at(0, yr + 0.06, z), C.trim], [box(w, h, 0.16), at(0, y, z), C.white], [box(0.18, 0.05, 0.04), at(-0.3, yb + 0.06, zf - 0.2, 0, 0.5), C.ride]);
  return parts;
};

/** A rideshare's roof sign: centre height, z, width and height (world/traffic.js puts its lettering on both faces). */
const topper = (d) => {
  const { yr, zrf, zrb } = frame(d);
  return [yr + 0.08 + 0.09, (zrf + zrb) / 2 + 0.15, 0.5, 0.18];
};

const pickup = (d) => (paint) => {
  const parts = car(d)(paint), bedLen = d.L / 2 + d.cabZ - d.cabLen / 2 - 0.05, bz = -d.L / 2 + bedLen / 2, top = d.y0 + d.body;
  parts.push([box(d.W - 0.24, 0.03, bedLen - 0.12), at(0, top + 0.01, bz + 0.02), C.trim]);
  for (const s of [-1, 1]) parts.push([box(0.08, 0.3, bedLen), at(s * (d.W / 2 - 0.04), top + 0.15, bz), paint]);
  parts.push([box(d.W, 0.3, 0.08), at(0, top + 0.15, -d.L / 2 + 0.04), paint]);
  return parts;
};

const boxTruck = (d) => {
  const { L, W, y0, cabLen, boxLen, boxH, r, wz, wr } = d, f = frame(d), { yb, zf, hw } = f, ya = y0 + 0.05, Z = L / 2, zr = Z - cabLen, cw = hw - 0.06, bz = -Z + boxLen / 2, b0 = y0 + 0.2, top = b0 + boxH;
  return (paint) => {
    const parts = [
      [hull([[zr, ya, cw], [Z - 0.15, ya, cw], [Z, ya + 0.2, cw], [Z, yb - 0.1, cw - 0.02], [Z - 0.1, yb, cw - 0.04], [zr, yb, cw - 0.04]]), I, paint],
      [hull([[-hw, b0, boxLen / 2], [hw, b0, boxLen / 2], [hw, top - 0.08, boxLen / 2], [hw - 0.08, top, boxLen / 2], [-hw + 0.08, top, boxLen / 2], [-hw, top - 0.08, boxLen / 2]]), at(0, 0, bz, Math.PI / 2), PAL.cream],
      [box(W + 0.02, 0.22, boxLen + 0.02), at(0, top - 0.35, bz), paint],
      [box(W - 0.2, 0.3, L - 0.2), at(0, y0 + 0.05, 0), C.trim],
      [box(0.03, boxH - 0.25, 0.02), at(0, b0 + boxH / 2, -Z - 0.005), C.trim],
      [box(W - 0.1, 0.14, 0.1), at(0, y0 + 0.18, -Z + 0.04), C.trim],
      [box(W - 1.1, 0.34, 0.04), at(0, yb - 0.3, Z), C.trim],
      [box(W - 0.1, 0.2, 0.14), at(0, ya + 0.12, Z - 0.06), C.trim],
      [box(0.46, 0.11, 0.02), at(0, ya + 0.14, Z + 0.015), C.plate],
    ];
    greenhouse(parts, f, paint, [0, 1]);
    for (const s of [-1, 1]) {
      parts.push([box(0.32, 0.16, 0.06), at(s * (cw - 0.25), yb - 0.3, Z - 0.01), C.lamp]);
      parts.push([box(0.24, 0.3, 0.04), at(s * (hw - 0.2), y0 + 0.7, -Z - 0.01), C.tail]);
      parts.push([...bar([s * (cw - 0.02), yb + 0.2, zf - 0.15], [s * (hw + 0.1), yb + 0.26, zf - 0.15], 0.03), C.trim]);
      parts.push([box(0.05, 0.34, 0.16), at(s * (hw + 0.12), yb + 0.32, zf - 0.15), C.trim]);
    }
    wheels(parts, hw - 0.1, r, [wz, -wr], [cw + 0.004, hw + 0.006]);
    return parts;
  };
};

function busSection(parts, len, z, front, rear, w, h, y, stripe, doors) {
  const hw = w / 2, Z = z + len / 2, B = z - len / 2, wy = y + h * 0.64, wh = h * 0.37, band = len - 0.5, dh = h * 0.83 - 0.1;
  const wb = y + h * 0.455, wt = y + h * 0.825;
  parts.push([box(w - 0.02, 0.3, len), at(0, y + 0.15, z), C.white]);
  parts.push([hull([[-hw, wt, len / 2], [hw, wt, len / 2], [hw, y + h - 0.2, len / 2], [hw - 0.18, y + h, len / 2], [-hw + 0.18, y + h, len / 2], [-hw, y + h - 0.2, len / 2]]), at(0, 0, z, Math.PI / 2), C.white]);
  parts.push([box(w - 0.06, 0.04, len - 0.06), at(0, y + 0.28, z), C.floor]);
  for (const s of [-1, 1]) parts.push([box(0.04, wb - y - 0.3, len), at(s * (hw - 0.02), (y + 0.3 + wb) / 2, z), C.white]);
  if (front) {
    parts.push([box(w - 0.04, h * 0.32 - 0.3, 0.04), at(0, (y + 0.3 + y + h * 0.32) / 2, Z - 0.02), C.white]);
    parts.push([box(w - 0.04, h * 0.12, 0.04), at(0, y + h * 0.94, Z - 0.02), C.white]);
    for (const s of [-1, 1]) parts.push([box(0.1, h * 0.56, 0.04), at(s * (hw - 0.05), y + h * 0.6, Z - 0.02), C.white]);
  }
  if (rear) {
    parts.push([box(w - 0.04, h * 0.55 - 0.3, 0.04), at(0, (y + 0.3 + y + h * 0.55) / 2, B + 0.02), C.white]);
    parts.push([box(w - 0.04, h * 0.15, 0.04), at(0, y + h * 0.925, B + 0.02), C.white]);
    for (const s of [-1, 1]) parts.push([box(0.25, h * 0.3, 0.04), at(s * (hw - 0.125), y + h * 0.7, B + 0.02), C.white]);
  }
  parts.push([box(w * 0.59, 0.28, len * 0.4), at(0, y + h + 0.14, z), C.roof]);
  for (const s of [-1, 1]) {
    parts.push([pane(len, 0.5), at(s * (hw + 0.004), y + 0.28, z, s * Math.PI / 2), stripe]);
    parts.push([pane(band, wh), at(s * (hw + 0.004), wy, z - 0.1, s * Math.PI / 2), C.winBus]);
    const n = Math.max(2, Math.round(band / 1.3));
    for (let i = 0; i <= n; i++) {
      const pz = z - 0.1 - band / 2 + (i * band) / n;
      if (s < 0 && doors.some((d) => Math.abs(d - pz) < 0.6)) continue;
      parts.push([box(0.03, wh, i % n ? 0.09 : 0.05), at(s * (hw + 0.012), wy, pz), C.white]);
    }
  }
  for (const dz of doors) {
    parts.push([box(0.03, dh, 1.1), at(-hw - 0.012, y + 0.1 + dh / 2, dz), C.glass]);
    parts.push([box(0.035, dh, 0.05), at(-hw - 0.014, y + 0.1 + dh / 2, dz), C.trim]);
    parts.push([box(0.035, 0.05, 1.14), at(-hw - 0.014, y + 0.1 + dh, dz), C.trim]);
  }
  if (front) {
    parts.push([pane(w - 0.2, h * 0.56), at(0, y + h * 0.6, Z + 0.004), C.glass]);
    parts.push([box(0.05, h * 0.56, 0.03), at(0, y + h * 0.6, Z + 0.01), C.trim]);
    parts.push([pane(w * 0.67, h * 0.1), at(0, y + h * 0.94, Z + 0.004), C.sign]);
    parts.push([pane(w, 0.5), at(0, y + 0.28, Z + 0.004), stripe]);
    parts.push([pane(w * 0.4, 0.2), at(0, y + 0.62, Z + 0.006), C.trim]);
    parts.push([box(w - 0.04, 0.22, 0.12), at(0, y + 0.1, Z - 0.05), C.trim]);
    for (const s of [-1, 1]) {
      parts.push([pane(0.32, 0.15), at(s * (hw - 0.34), y + 0.52, Z + 0.008), C.lamp]);
      parts.push([...bar([s * (hw - 0.05), y + h * 0.88, Z - 0.1], [s * (hw + 0.12), y + h * 0.8, Z - 0.1], 0.035), C.trim]);
      parts.push([box(0.05, 0.36, 0.14), at(s * (hw + 0.12), y + h * 0.68, Z - 0.1), C.trim]);
    }
  }
  if (rear) {
    parts.push([pane(w - 0.5, h * 0.3), at(0, y + h * 0.7, B - 0.004, Math.PI), C.glass]);
    parts.push([pane(w, 0.5), at(0, y + 0.28, B - 0.004, Math.PI), stripe]);
    parts.push([pane(w * 0.6, 0.4), at(0, y + 0.8, B - 0.004, Math.PI), C.trim]);
    parts.push([box(w - 0.04, 0.22, 0.12), at(0, y + 0.1, B + 0.05), C.trim]);
    for (const s of [-1, 1]) parts.push([pane(0.24, 0.32), at(s * (hw - 0.23), y + 0.72, B - 0.008, Math.PI), C.tail]);
  }
}

const motorcycle = ({ r, wz, seatY, seatZ }) => (paint) => {
  const fork = [0, seatY + 0.12, wz - 0.2], parts = [
    [hull([[seatZ + 0.32, seatY - 0.02, 0.12], [seatZ + 0.42, seatY + 0.14, 0.15], [wz - 0.36, seatY + 0.17, 0.12], [wz - 0.26, seatY + 0.02, 0.09], [seatZ + 0.5, seatY - 0.12, 0.1]]), I, paint],
    [hull([[seatZ - 0.42, seatY - 0.04, 0.13], [seatZ + 0.36, seatY - 0.04, 0.14], [seatZ + 0.32, seatY + 0.06, 0.12], [seatZ - 0.38, seatY + 0.08, 0.11]]), I, C.trim],
    [hull([[seatZ - 0.42, seatY - 0.05, 0.1], [seatZ - 0.72, seatY + 0.04, 0.06], [seatZ - 0.76, seatY - 0.06, 0.05], [seatZ - 0.2, seatY - 0.24, 0.12]]), I, paint],
    [box(0.3, 0.3, 0.46), at(0, r + 0.16, 0.02), C.dash],
    [box(0.22, 0.16, 0.3), at(0, r + 0.38, -0.12), C.rim],
    [box(0.16, 0.1, 0.08), at(0, seatY + 0.06, wz - 0.12), C.lamp],
    [box(0.12, 0.06, 0.03), at(0, seatY - 0.02, seatZ - 0.78), C.tail],
    [box(0.18, 0.11, 0.015), at(0, seatY - 0.14, seatZ - 0.76, 0, -0.5), C.plate],
    [new THREE.CylinderGeometry(r + 0.04, r + 0.04, 0.14, 8, 1, true, -0.4, 1.9), at(0, r, wz, 0, 0, Math.PI / 2), paint],
    [...bar([-0.34, seatY + 0.26, wz - 0.3], [0.34, seatY + 0.26, wz - 0.3], 0.035), C.trim],
    [box(0.24, 0.14, 0.16), at(0, seatY + 0.32, wz - 0.18, 0, -0.4), C.dash],
    [box(0.28, 0.2, 0.012), at(0, seatY + 0.47, wz - 0.12, 0, -0.35), C.glass],
    [...bar([0.17, r + 0.2, -0.05], [0.19, r + 0.16, -0.95], 0.08), C.rim],
    [...bar([0, r, -wz], [0, seatY - 0.12, seatZ - 0.1], 0.07, 0.05), C.trim],
  ];
  for (const s of [-1, 1]) {
    parts.push([...bar([s * 0.09, r, wz], [s * 0.09, fork[1], fork[2]], 0.045), C.rim]);
    parts.push([box(0.16, 0.025, 0.07), at(s * 0.2, r + 0.08, -0.05), C.trim]);
  }
  for (const z of [wz, -wz]) {
    parts.push([new THREE.CylinderGeometry(r, r, 0.13, 10), at(0, r, z, 0, 0, Math.PI / 2), C.tyre]);
    parts.push([new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.15, 8), at(0, r, z, 0, 0, Math.PI / 2), C.rim]);
  }
  return parts;
};

function motoCockpit({ seatY, wz }) {
  const y = seatY + 0.4, z = wz - 0.26, parts = [
    [new THREE.CylinderGeometry(0.065, 0.065, 0.004, 12), at(-0.05, y, z, 0, -0.75), C.white],
    [box(0.006, 0.004, 0.05), at(-0.05, y + 0.006, z - 0.004, -0.6, -0.75), C.tail],
    [box(0.07, 0.035, 0.004), at(0.06, y - 0.01, z - 0.01, 0, -0.75), C.winBus],
  ];
  for (const s of [-1, 1]) parts.push([...bar([s * 0.28, y - 0.13, z - 0.04], [s * 0.32, y + 0.06, z], 0.015), C.trim], [box(0.11, 0.07, 0.015), at(s * 0.33, y + 0.1, z + 0.01), C.glass]);
  return { parts };
}

const scooter = ({ r, wz }) => (paint) => {
  const top = 1.06, parts = [
    [box(0.17, 0.04, 0.66), at(0, r + 0.03, -0.03), paint],
    [box(0.13, 0.015, 0.56), at(0, r + 0.058, -0.05), C.trim],
    [...bar([0, r + 0.04, wz - 0.06], [0, top, wz - 0.12], 0.05, 0.06), paint],
    [...bar([0, r, wz], [0, r + 0.2, wz - 0.05], 0.03), C.rim],
    [...bar([-0.25, top, wz - 0.12], [0.25, top, wz - 0.12], 0.03), C.trim],
    [box(0.09, 0.02, 0.07), at(0, top + 0.02, wz - 0.13), C.dash],
    [box(0.07, 0.05, 0.03), at(0, top - 0.12, wz - 0.08), C.lamp],
    [box(0.11, 0.025, 0.24), at(0, 2 * r + 0.03, -wz + 0.03, 0, 0.2), paint],
    [box(0.06, 0.025, 0.02), at(0, 2 * r + 0.02, -wz - 0.09), C.tail],
  ];
  for (const s of [-1, 1]) parts.push([box(0.04, 0.03, 0.11), at(s * 0.21, top, wz - 0.12), C.tyre]);
  for (const z of [wz, -wz]) {
    parts.push([new THREE.CylinderGeometry(r, r, 0.06, 10), at(0, r, z, 0, 0, Math.PI / 2), C.tyre]);
    parts.push([new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.07, 8), at(0, r, z, 0, 0, Math.PI / 2), C.rim]);
  }
  return parts;
};

function strakes(parts, sheer, y, h, t, color) {
  for (const s of [-1, 1]) for (let i = 0; i + 1 < sheer.length; i++) {
    const [z0, w0] = sheer[i], [z1, w1] = sheer[i + 1];
    parts.push([...bar([s * w0, y, z0], [s * w1, y, z1], t, h), color]);
  }
}

function shell(sheer, y0, y1, flare, lo = y0, hi = y1, out = 0) {
  const pos = [], n = sheer.length, w = (k, y) => Math.max(0.02, sheer[k][1] - (flare * (y1 - y)) / (y1 - y0) + out);
  const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d, ...a, ...c, ...b, ...a, ...d, ...c);
  for (const s of [-1, 1]) for (let i = 0; i + 1 < n; i++) {
    const z0 = sheer[i][0], z1 = sheer[i + 1][0];
    quad([s * w(i, lo), lo, z0], [s * w(i + 1, lo), lo, z1], [s * w(i + 1, hi), hi, z1], [s * w(i, hi), hi, z0]);
  }
  const z = sheer[n - 1][0];
  if (!out) quad([-w(n - 1, lo), lo, z], [w(n - 1, lo), lo, z], [w(n - 1, hi), hi, z], [-w(n - 1, hi), hi, z]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

const ROW_SHEER = [[1.8, 0.04], [1.4, 0.4], [0.8, 0.6], [0, 0.68], [-0.8, 0.66], [-1.4, 0.6], [-1.76, 0.52]];
const rowboat = () => (paint) => {
  const parts = [
    [hull([[1.8, 0.12, 0.02], [1.55, -0.08, 0.1], [1.0, -0.18, 0.26], [-1.2, -0.2, 0.3], [-1.74, -0.06, 0.34], [-1.76, 0.12, 0.38], [-0.6, 0.12, 0.53], [0.7, 0.12, 0.5]]), I, paint],
    [shell(ROW_SHEER, 0.12, 0.58, 0.14), I, paint],
    [box(0.8, 0.025, 2.4), at(0, 0.13, -0.3), C.plank],
    [box(1.2, 0.05, 0.24), at(0, 0.36, 0.15), C.wood],
    [box(1.02, 0.05, 0.34), at(0, 0.36, -1.3), C.wood],
    [box(0.74, 0.05, 0.22), at(0, 0.36, 1.2), C.wood],
  ];
  strakes(parts, ROW_SHEER, 0.595, 0.04, 0.09, C.wood);
  for (const s of [-1, 1]) {
    parts.push([new THREE.CylinderGeometry(0.025, 0.025, 0.12, 5), at(s * 0.68, 0.66, 0.15), C.trim]);
    parts.push([...bar([s * 0.4, 0.62, 0.45], [s * 1.75, 0.05, -0.2], 0.05), C.wood]);
    parts.push([...bar([s * 1.7, 0.08, -0.17], [s * 2.15, -0.06, -0.4], 0.03, 0.17), C.wood]);
  }
  return parts;
};

const rowCockpit = () => ({ parts: [[box(0.8, 0.025, 2.4), at(0, 0.135, -0.3), C.plank]] });

const MOTOR_SHEER = [[2.4, 0.05], [2.0, 0.5], [1.2, 0.86], [0, 0.96], [-1.2, 0.95], [-2.32, 0.88]];
const motorboat = () => (paint) => {
  const parts = [
    [hull([[2.4, 0.2, 0.02], [2.1, -0.1, 0.12], [1.2, -0.32, 0.06], [-2.3, -0.3, 0.06], [-2.32, 0, 0.68], [-2.32, 0.2, 0.78], [0, 0.2, 0.86], [1.6, 0.2, 0.62]]), I, paint],
    [shell(MOTOR_SHEER, 0.2, 0.78, 0.1), I, C.white],
    [shell(MOTOR_SHEER, 0.2, 0.78, 0.1, 0.58, 0.68, 0.012), I, paint],
    [hull([[2.44, 0.8, 0.05], [1.0, 0.8, 0.92], [1.0, 0.72, 0.92], [2.4, 0.72, 0.05]]), I, C.white],
    [box(1.7, 0.03, 3.3), at(0, 0.21, -0.65), C.floor],
    [box(0.55, 0.52, 0.4), at(0.42, 0.47, 0.55), C.white],
    [box(1.56, 0.34, 0.02), at(0, 0.98, 0.86, 0, -0.45), C.winCar],
    [box(1.6, 0.03, 0.03), at(0, 1.15, 0.79, 0, -0.45), C.trim],
    [box(0.5, 0.48, 0.3), at(-0.42, 0.45, 0.6), C.white],
    [box(1.6, 0.12, 0.5), at(0, 0.5, -1.65), C.seat],
    [box(1.6, 0.4, 0.08), at(0, 0.74, -1.92, 0, -0.12), C.seat],
    [box(0.38, 0.46, 0.5), at(0, 0.98, -2.58), C.trim],
    [box(0.36, 0.08, 0.48), at(0, 1.24, -2.58), C.dash],
    [box(0.11, 1.0, 0.13), at(0, 0.3, -2.6), C.trim],
    [box(0.13, 0.18, 0.4), at(0, -0.22, -2.56), C.trim],
    [box(0.02, 0.24, 0.18), at(0, -0.12, -2.8), C.rim],
  ];
  for (const s of [-1, 1]) parts.push([box(0.5, 0.1, 0.46), at(s * 0.42, 0.5, -0.15), C.seat], [box(0.5, 0.46, 0.08), at(s * 0.42, 0.76, -0.4, 0, -0.12), C.seat]);
  strakes(parts, MOTOR_SHEER, 0.795, 0.04, 0.1, C.trim);
  return parts;
};

const motorCockpit = () => ({ parts: [[box(0.55, 0.04, 0.4), at(0.42, 0.75, 0.55), C.dash]], wheel: [0.42, 0.9, 0.36, 0.5, 0.16] });

const PIER = { top: WATER_LEVEL + 0.6, w: 2.2, back: 1.5, posts: 3, post: 0.13 };

/** The boat launch piers: their parts, the deck's box ([x, z, ux, uz, hx, hz, y0, y1]) and each post ([x, z, y0, y1], PIER.post wide). */
export function piers(list) {
  const parts = [], shapes = [], posts = [];
  for (const { x, z, a, len } of list) {
    const r = (a * Math.PI) / 180, fx = Math.sin(r), fz = Math.cos(r), lx = Math.cos(r), lz = -Math.sin(r), mid = (len - PIER.back) / 2, run = len + PIER.back;
    const pt = (s, l) => [x + fx * s + lx * l, z + fz * s + lz * l];
    const [cx, cz] = pt(mid, 0);
    parts.push([box(PIER.w, 0.1, run), at(cx, PIER.top - 0.05, cz, r), C.wood]);
    for (let s = -PIER.back + 0.6; s < len; s += 0.6) {
      const [px, pz] = pt(s, 0);
      parts.push([box(PIER.w - 0.04, 0.012, 0.03), at(px, PIER.top + 0.001, pz, r), C.plank]);
    }
    let floor = Infinity;
    for (let s = PIER.posts / 2; s <= len; s += PIER.posts) for (const l of [-1, 1]) {
      const [px, pz] = pt(Math.min(s, len - 0.15), l * (PIER.w / 2 + 0.08)), bottom = heightAt(px, pz) - 0.3, top = PIER.top + 0.4;
      floor = Math.min(floor, bottom);
      parts.push([new THREE.CylinderGeometry(PIER.post, PIER.post, top - bottom, 7), at(px, (top + bottom) / 2, pz), C.plank]);
      posts.push([px, pz, bottom, top]);
    }
    for (const l of [-1, 1]) {
      const [px, pz] = pt(mid, l * (PIER.w / 2 - 0.1));
      parts.push([box(0.14, 0.22, run), at(px, PIER.top - 0.2, pz, r), C.plank]);
    }
    shapes.push([cx, cz, lx, lz, PIER.w / 2, run / 2, Math.min(floor, WATER_LEVEL - 1), PIER.top]);
  }
  return { parts, shapes, posts };
}

const scooterCockpit = ({ wz }) => ({ parts: [[box(0.07, 0.004, 0.05), at(0, 1.081, wz - 0.13), C.winBus]] });

function racks(spots) {
  const parts = [], green = new THREE.Color('#5cc93b');
  for (const { x, z, a, n } of spots) {
    const r = (a * Math.PI) / 180, w = n * 0.9 + 0.3, y = heightAt(x, z), ry = r + Math.PI / 2, fx = Math.sin(r), fz = Math.cos(r);
    const pt = (s, f, h) => [x + Math.cos(r) * s + fx * f, y + h, z - Math.sin(r) * s + fz * f];
    parts.push([box(w, 0.04, 1.3), at(x, y + 0.02, z, r), C.floor]);
    for (const s of [-1, 1]) parts.push([...bar(pt((s * w) / 2 - s * 0.05, 0.55, 0), pt((s * w) / 2 - s * 0.05, 0.55, 0.75), 0.06), green]);
    parts.push([...bar(pt(-w / 2 + 0.05, 0.55, 0.72), pt(w / 2 - 0.05, 0.55, 0.72), 0.05), green]);
    for (let i = 0; i < n; i++) parts.push([box(0.12, 0.22, 0.1), at(...pt((i - (n - 1) / 2) * 0.9, 0.55, 0.11), ry), C.trim]);
  }
  return parts;
}

const bus = ({ L, W, H, y, r, axles, tyres, secs }) => () => {
  const parts = [];
  for (const [len, z, f, b, doors] of secs) busSection(parts, len, z, f, b, W, H - y - 0.28, y, L < 8 ? C.sign : C.navy, doors);
  if (secs.length > 1) parts.push([box(2.35, 2.55, 0.66), at(0, 1.62, -2.48), C.bellows]);
  wheels(parts, W / 2 - 0.1, r, tyres ?? axles, W / 2 + 0.008);
  return parts;
};

function seatParts(seats) {
  const parts = [];
  for (const { x, z, cy, kind, pole } of seats) {
    if (kind === 'bench') {
      parts.push([box(0.86, 0.12, 0.44), at(x, cy, z), C.bseat], [box(0.86, 0.5, 0.08), at(x, cy + 0.3, z - 0.22, 0, -0.1), C.bseat]);
      if (pole) parts.push([box(0.04, pole[1], 0.04), at(pole[0], pole[2], pole[3]), C.pole]);
    } else if (kind === 'chair') {
      parts.push([box(0.5, 0.12, 0.48), at(x, cy, z), C.seat], [box(0.5, 0.7, 0.1), at(x, cy + 0.38, z - 0.3, 0, -0.12), C.seat]);
    } else if (kind === 'bed') {
      parts.push([box(0.6, 0.5, 0.5), at(x, cy - 0.28, z), C.crate], [box(0.54, 0.06, 0.48), at(x, cy, z), C.seat]);
    } else {
      parts.push([box(0.5, 0.12, 0.5), at(x, cy, z - 0.07), C.seat], [box(0.5, 0.66, 0.12), at(x, cy + 0.36, z - 0.4, 0, -0.12), C.seat], [box(0.26, 0.16, 0.1), at(x, cy + 0.78, z - 0.46), C.seat]);
    }
  }
  return parts;
}

const steering = (R) => [[new THREE.TorusGeometry(R, 0.028, 4, 14), I, C.tyre], [box(R * 2, 0.045, 0.025), I, C.trim], [box(0.045, R, 0.025), at(0, -R / 2, 0), C.trim], [box(0.11, 0.11, 0.05), I, C.tyre]];

function carCockpit(d, [ex, ey, ez]) {
  const { yb, yr, zf, zb, zrf, zrb, gw, tw, hw, truck } = frame(d), floor = truck ? yb : d.y0 + 0.14, top = truck ? ey - 0.34 : Math.max(yb + 0.04, ey - 0.3), dz = ez + 0.5;
  const parts = [
    [box(2 * hw - 0.2, 0.03, zf - zb), at(0, floor + 0.015, (zf + zb) / 2), C.floor],
    [box(2 * gw - 0.04, top - floor, zf - dz), at(0, (top + floor) / 2, (zf + dz) / 2), C.dash],
    [box(0.4, 0.06, 0.18), at(ex, top + 0.025, dz + 0.1), C.dash],
    [box(2 * tw - 0.04, 0.03, zrf - zrb), at(0, yr - 0.03, (zrf + zrb) / 2), C.liner],
    [box(0.22, 0.06, 0.03), at(0, yr - 0.11, zrf - 0.05), C.trim],
    [box(0.2, 0.045, 0.01), at(0, yr - 0.11, zrf - 0.067), C.roof],
    [...bar([0, yr - 0.1, zrf - 0.05], [0, yr - 0.02, zrf - 0.02], 0.02), C.dash],
    [...bar([ex, top - 0.12, dz - 0.05], [ex, top - 0.24, dz + 0.2], 0.06), C.dash],
  ];
  for (const s of [1, -1]) {
    if (!truck) parts.push([box(0.06, yb + 0.03 - floor, zf - zb - 0.1), at(s * (hw - 0.13), (yb + 0.03 + floor) / 2, (zf + zb) / 2), C.dash]);
  }
  if (!truck) parts.push([box(0.24, 0.26, 0.7), at(0, floor + 0.13, ez + 0.1), C.dash]);
  return { parts, wheel: [ex, top - 0.08, dz - 0.1, truck ? 0.9 : 0.35, truck ? 0.23 : 0.18] };
}

function busCockpit(d, [ex, ey, ez]) {
  const [len, z, , , doors] = d.secs[0], w = d.W, hw = w / 2, h = d.H - d.y - 0.28, y = d.y, F = y + 0.3, ceil = y + h - 0.08, Z = z + len / 2, B = z - len / 2;
  const wb = y + h * 0.455, wt = y + h * 0.825, ws = y + h * 0.88, top = ey - 0.42;
  const parts = [
    [box(w - 0.06, 0.04, len - 0.06), at(0, F - 0.02, z), C.floor],
    [box(w - 0.06, 0.04, len - 0.06), at(0, ceil + 0.02, z), C.liner],
    [box(w - 0.1, top - F, 0.7), at(0, (top + F) / 2, Z - 0.38), C.dash],
    [box(w - 0.06, ceil - ws, 0.05), at(0, (ceil + ws) / 2, Z - 0.04), C.liner],
    [box(w - 0.06, ceil - F, 0.05), at(0, (ceil + F) / 2, B + 0.04), d.secs.length > 1 ? C.bellows : C.liner],
    [...bar([ex, top - 0.05, ez + 0.52], [ex, F, ez + 0.75], 0.08), C.dash],
  ];
  for (const s of [-1, 1]) {
    parts.push([box(0.04, ceil - wt, len - 0.1), at(s * (hw - 0.04), (ceil + wt) / 2, z), C.liner]);
    parts.push([box(0.12, ws - top, 0.06), at(s * (hw - 0.06), (ws + top) / 2, Z - 0.05), C.liner]);
    parts.push([box(0.04, wt - wb, 0.15), at(s * (hw - 0.04), (wt + wb) / 2, B + 0.08), C.liner]);
    parts.push([box(0.03, 0.03, len - 2.4), at(s * (hw - 0.9), ceil - 0.25, z - 1), C.pole]);
    let a = B + 0.05;
    for (const c of [...(s < 0 ? doors.filter((dz) => dz > B && dz < Z).sort((p, q) => p - q) : []), Infinity]) {
      const e = Math.min(c - 0.6, Z - 0.05);
      if (e > a) parts.push([box(0.04, wb - F, e - a), at(s * (hw - 0.04), (wb + F) / 2, (a + e) / 2), C.liner]);
      a = c + 0.6;
    }
  }
  return { parts, wheel: [ex, top + 0.02, ez + 0.5, 1.15, 0.24] };
}

// One row per vehicle type: model, roll weight (per pool), paints, and handling. Mass in kg (curb weight), speeds in m/s, accelerations in m/s², steer in radians.
export const TYPES = [
  { kind: 'compact', cls: 'car', weight: 20, paints: PAINTS.compact, build: car, m: { L: 4.0, W: 1.78, y0: 0.24, body: 0.62, cab: 0.54, cabLen: 2.4, cabZ: -0.5, front: 0.75, back: 0.18, r: 0.31, wz: 1.26 },
    pax: [[-0.4, 0], [-0.42, -0.8], [0.42, -0.8]],
    drive: DRIVE.compact },
  { kind: 'sedan', cls: 'car', weight: 30, paints: PAINTS.sedan, build: car, m: { L: 4.6, W: 1.84, y0: 0.24, body: 0.62, cab: 0.5, cabLen: 2.5, cabZ: -0.25, front: 0.7, back: 0.45, r: 0.32, wz: 1.42 },
    pax: [[-0.4, 0], [0.42, -0.85], [0, -0.85], [-0.42, -0.85]],
    drive: DRIVE.sedan },
  { kind: 'suv', cls: 'car', weight: 17, paints: PAINTS.suv, build: car, m: { L: 4.75, W: 1.92, y0: 0.32, body: 0.74, cab: 0.6, cabLen: 3.0, cabZ: -0.45, front: 0.6, back: 0.16, r: 0.38, wz: 1.48 },
    pax: [[-0.4, 0], [0.45, -0.9], [0, -0.9], [-0.45, -0.9], [0.45, -1.65], [-0.45, -1.65]],
    drive: DRIVE.suv },
  { kind: 'pickup', cls: 'car', weight: 10, paints: PAINTS.pickup, build: pickup, m: { L: 5.35, W: 2.0, y0: 0.38, body: 0.72, cab: 0.64, cabLen: 2.3, cabZ: 0.62, front: 0.55, back: 0.08, r: 0.4, wz: 1.75, wr: 1.65 },
    pax: [[-0.4, 0]], bed: [[0.6, -1.6], [-0.6, -1.6]],
    drive: DRIVE.pickup },
  { kind: 'minivan', cls: 'car', weight: 11, paints: PAINTS.minivan, build: car, m: { L: 5.1, W: 1.98, y0: 0.28, body: 0.72, cab: 0.82, cabLen: 3.95, cabZ: -0.42, front: 0.95, back: 0.1, r: 0.34, wz: 1.55, pillars: [0, 0.38, 0.7, 1] },
    pax: [[-0.45, 0], [0.45, -0.85], [-0.45, -0.85], [0.5, -1.75], [0, -1.75], [-0.5, -1.75]],
    drive: DRIVE.minivan },
  { kind: 'coupe', cls: 'car', weight: 4, paints: PAINTS.coupe, build: coupe, m: { L: 4.4, W: 1.88, y0: 0.18, body: 0.52, cab: 0.4, cabLen: 2.0, cabZ: -0.35, front: 0.75, back: 0.6, r: 0.33, wz: 1.36, pillars: [0, 1] },
    pax: [[-0.4, 0]],
    drive: DRIVE.coupe },
  { kind: 'boxtruck', cls: 'car', weight: 5, paints: PAINTS.boxtruck, build: boxTruck, m: { L: 6.4, W: 2.2, y0: 0.35, cabLen: 1.9, cabH: 1.05, boxLen: 4.3, boxH: 2.45, r: 0.42, wz: 2.15, wr: 1.75 },
    pax: [[-0.45, 0]],
    drive: DRIVE.boxtruck },
  { kind: 'minibus', cls: 'bus', weight: 17.5, paints: PAINTS.minibus, build: bus, m: { L: 6.8, W: 2.2, H: 2.75, y: 0.4, r: 0.38, axles: [2.25, -1.75], secs: [[6.8, 0, 1, 1, [1.05]]] },
    drive: DRIVE.minibus },
  { kind: 'bus', cls: 'bus', weight: 65, paints: PAINTS.bus, build: bus, m: { L: 12.2, W: 2.56, H: 3.3, y: 0.32, r: 0.5, axles: [3.75, -2.75], secs: [[12.2, 0, 1, 1, [5.25, 0.1]]] },
    drive: DRIVE.bus },
  { kind: 'articulated', cls: 'bus', weight: 17.5, paints: PAINTS.articulated, build: bus, m: { L: 18.3, W: 2.56, H: 3.3, y: 0.32, r: 0.5, axles: [7.1, 0.9], wheels: [7.1, -7.3], tyres: [7.1, 0.9, -7.3], secs: [[11.4, 3.45, 1, 0, [8.3, -0.9]], [6.3, -6.0, 0, 1, [-4.1]]] },
    drive: DRIVE.articulated },
  { kind: 'motorcycle', cls: 'moto', weight: 0, paints: PAINTS.motorcycle, build: motorcycle, cockpit: motoCockpit, m: { L: 2.15, W: 0.8, H: 1.25, r: 0.32, wz: 0.72, seatY: 0.78, seatZ: -0.2 },
    seats: (d) => [
      { x: 0, z: d.seatZ + 0.05, y: -0.05, pose: 'ride', eye: [0, 1.52, d.seatZ + 0.22], board: [0.85, d.seatZ] },
      { x: 0, z: d.seatZ - 0.42, y: d.seatY + 0.08 - SIT, floor: 0.35 - (d.seatY + 0.08 - SIT), pose: 'sit', eye: [0, 1.78, d.seatZ - 0.36], board: [-0.85, d.seatZ - 0.42] },
    ],
    drive: DRIVE.motorcycle },
  { kind: 'scooter', cls: 'scooter', weight: 0, paints: PAINTS.scooter, build: scooter, cockpit: scooterCockpit, m: { L: 1.12, W: 0.5, H: 1.15, r: 0.11, wz: 0.42 },
    seats: (d) => [{ x: 0, z: -0.05, y: d.r + 0.09, pose: 'stand', eye: [0, 1.82, 0.05], board: [0.7, 0] }],
    drive: DRIVE.scooter },
  { kind: 'rowboat', cls: 'boat', weight: 0, paints: PAINTS.rowboat, build: rowboat, cockpit: rowCockpit, m: { L: 3.6, W: 1.4, H: 0.62, wz: 1.2 },
    seats: () => [0.15, -1.3, 1.2].map((z) => ({ x: 0, z, y: 0.385 - SIT, floor: 0.14 - (0.385 - SIT), pose: 'sit', eye: [0, 1.02, z + 0.1], board: [1.25, z] })),
    solids: () => [[0, 0, 0.66, 1.78, 0.62]],
    drive: DRIVE.rowboat },
  { kind: 'motorboat', cls: 'boat', weight: 0, paints: PAINTS.motorboat, build: motorboat, cockpit: motorCockpit, m: { L: 4.8, W: 1.95, H: 0.82, wz: 1.6 },
    seats: () => [[0.42, -0.15], [-0.42, -0.15], [0.42, -1.65], [-0.42, -1.65]].map(([x, z]) => ({ x, z, y: 0.555 - SIT, floor: 0.225 - (0.555 - SIT), pose: 'sit', eye: [x, 1.2, z + 0.1], board: [1.55, z + (x < 0 ? 0.5 : 0)] })),
    solids: () => [[0, -0.05, 0.94, 2.38, 0.8]],
    drive: DRIVE.motorboat },
  { kind: 'ev', cls: 'car', weight: 7, paints: PAINTS.ev, build: ev, m: { L: 4.7, W: 1.86, y0: 0.22, body: 0.6, cab: 0.54, cabLen: 2.75, cabZ: -0.3, front: 0.95, back: 0.72, r: 0.33, wz: 1.45, nose: 0.3, hood: 0.55, grille: false, pillars: [0, 0.45, 1] },
    pax: [[-0.4, 0], [0.42, -0.85], [0, -0.85], [-0.42, -0.85]],
    drive: DRIVE.ev },
  { kind: 'rideshare', cls: 'car', weight: 0, paints: PAINTS.rideshare, build: rideshare, topper, m: { L: 4.6, W: 1.84, y0: 0.24, body: 0.62, cab: 0.5, cabLen: 2.5, cabZ: -0.25, front: 0.7, back: 0.45, r: 0.32, wz: 1.42 },
    pax: [[-0.4, 0], [0.42, -0.85], [0, -0.85], [-0.42, -0.85]],
    drive: DRIVE.sedan },
].map((t) => {
  const d = t.m;
  if (t.seats) {
    const seats = t.seats(d), make = t.build(d), seat = [seats[0].x, seats[0].z, seats[0].y];
    return {
      kind: t.kind, cls: t.cls, weight: t.weight, mass: t.drive.mass, paints: t.paints.map((p) => PAL[p]), make, seats, L: d.L, W: d.W, H: d.H, z0: -d.L / 2, z1: d.L / 2, axles: [d.wz, -d.wz], track: 0.2, seat, eye: seats[0].eye,
      solids: t.solids?.(d) ?? [[0, 0, d.W / 2 - 0.08, d.L / 2, d.H - 0.25]], cockpit: () => t.cockpit(d),
      spec: { revAcc: t.drive.acc * 0.5, camDist: Math.max(3.2, 4 + d.L * 0.6), camH: Math.max(1.7, 0.9 + d.H * 0.6 + d.L * 0.1), geared: true, tilt: !!(t.drive.lean || t.drive.boat), ...t.drive },
    };
  }
  const bus = t.cls === 'bus', L = d.L, W = d.W;
  const H = d.H ?? (t.build === boxTruck ? d.y0 + 0.2 + d.boxH : d.y0 + d.body + d.cab);
  const axles = d.axles ?? [d.wz, -(d.wr ?? d.wz)];
  const solids = t.kind === 'articulated' ? [[0, 3.45, 1.28, 5.7, 3.05], [0, -5.35, 1.28, 6.95, 3.05]]
    : bus ? [[0, 0, W / 2, L / 2, H - 0.25]]
    : t.build === boxTruck ? [[0, L / 2 - d.cabLen / 2, W / 2 - 0.06, d.cabLen / 2, d.y0 + 0.75 + d.cabH], [0, -L / 2 + d.boxLen / 2, W / 2, d.boxLen / 2, H]]
    : [[0, 0, W / 2, L / 2, d.y0 + d.body + (t.build === pickup ? 0.3 : 0)], [0, d.cabZ, W / 2 - 0.1, d.cabLen / 2 - 0.2, H]];
  const seat = bus ? [W / 2 - 0.58, L / 2 - 1.25] : t.build === boxTruck ? [0.45, L / 2 - 1.05] : [0.4, d.cabZ + 0.05];
  const eye = bus ? [W / 2 - 0.6, d.y + 0.3 + (H - d.y - 0.28) * 0.45, d.secs[0][1] + d.secs[0][0] / 2 - 1.3] : [seat[0], t.build === boxTruck ? frame(d).yr - 0.3 : Math.min(frame(d).yr - 0.22, frame(d).yb + 0.45), seat[1] - 0.15];
  const f = bus ? null : frame(d), hip = bus ? d.y + 0.8 : Math.max(d.y0 + 0.18, Math.min(eye[1] - 0.64, f.yr - HEAD));
  const over = bus ? 0 : hip + HEAD - f.yr, lean = over > 0 ? Math.min(0.8, Math.acos(1 - over / TORSO)) : 0;
  const hw = W / 2, cy0 = hip - 0.08, ceil = bus ? H - 0.36 : 0, F = bus ? d.y + 0.3 : 0;
  seat.push(hip - 0.02 - SIT);
  const floor = (bus ? F : Math.min(f.truck ? f.yb : d.y0 + 0.14, hip - 0.18)) - seat[2];
  const doors = bus ? d.secs.flatMap((sc) => sc[4]) : [];
  const near = (z) => doors.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a));
  const seats = [{ x: seat[0], z: seat[1], cy: cy0, y: seat[2], floor, lean, kind: bus ? 'chair' : 'car', eye, board: [hw + 0.55, seat[1]] }];
  for (const [x, dz] of t.pax ?? []) seats.push({ x, z: seat[1] + dz, cy: cy0, y: seat[2], floor, lean, kind: 'car', eye: [x, eye[1], seat[1] + dz - 0.15], board: [(x > 0 ? 1 : -1) * (hw + 0.55), seat[1] + dz] });
  if (t.bed) {
    const bed = d.y0 + d.body;
    for (const [x, z] of t.bed) seats.push({ x, z, cy: bed + 0.5, y: bed + 0.53 - SIT, floor: SIT - 0.53, kind: 'bed', eye: [x, bed + 1.4, z - 0.15], board: [0, -L / 2 - 0.8] });
  }
  if (bus) {
    for (const [len, z, front, , sd] of d.secs) {
      const Z = z + len / 2, B = z - len / 2;
      for (const s of [-1, 1]) {
        let row = 0;
        for (let zz = front ? Z - 2.4 : Z - 0.9; zz > B + 0.5; zz -= 0.85) {
          if (s < 0 && sd.some((dz) => Math.abs(dz - zz) < 0.95)) continue;
          const x = s * (hw - 0.52), pole = row++ % 2 ? [s * (hw - 1.0), ceil - F, (ceil + F) / 2, zz + 0.3] : null;
          seats.push({ x, z: zz, cy: cy0, y: seat[2], floor, kind: 'bench', pole, eye: [x, eye[1], zz - 0.05], board: [-(hw + 0.55), near(zz)] });
        }
      }
    }
  }
  const make = t.build(d);
  return {
    kind: t.kind, cls: t.cls, weight: t.weight, mass: t.drive.mass, paints: t.paints.map((p) => PAL[p]), make: (paint) => [...make(paint), ...seatParts(seats)], seats, topper: t.topper?.(d), L, W, H, z0: -L / 2, z1: L / 2, axles, wheels: d.wheels, track: W - 0.32, seat, eye, solids, cockpit: () => (bus ? busCockpit : carCockpit)(d, eye),
    spec: {
      rev: bus ? 4 : 6, revAcc: t.drive.acc * 0.7, camDist: 4 + L * 0.6, camH: 0.9 + H * 0.6 + L * 0.1,
      engine: bus ? [30, 5] : [42, 7.5], horn: bus ? [262, 330] : [392, 494], label: bus ? 'Drive bus' : 'Drive', geared: !bus, ...t.drive,
    },
  };
});
export const KINDS = TYPES.map((T) => T.kind);
const POOL = { car: TYPES.filter((T) => T.cls === 'car' && T.weight), bus: TYPES.filter((T) => T.cls === 'bus') };
const BASE = { car: TYPES.find((T) => T.kind === 'sedan'), bus: TYPES.find((T) => T.kind === 'articulated') };

function hash(n) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function bag(pool, n) {
  const w = pool.reduce((s, T) => s + T.weight, 0), q = pool.map((T) => ({ T, c: Math.floor((n * T.weight) / w), r: ((n * T.weight) / w) % 1 }));
  let left = n - q.reduce((s, e) => s + e.c, 0);
  for (const e of [...q].sort((a, b) => b.r - a.r)) if (left-- > 0) e.c++;
  return q.flatMap((e) => Array(e.c).fill(e.T));
}

function footprints(buildings) {
  const cells = new Map(), S = 24, key = (i, j) => i * 65536 + j;
  for (const b of buildings) {
    if ((b.m || 0) >= 2 || b.k === 'roof') continue;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < b.p.length; i += 2) {
      x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]);
      z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]);
    }
    for (let i = Math.floor(x0 / S); i <= Math.floor(x1 / S); i++) for (let j = Math.floor(z0 / S); j <= Math.floor(z1 / S); j++) {
      const k = key(i, j);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(b.p);
    }
  }
  return (x, z) => {
    for (const p of cells.get(key(Math.floor(x / S), Math.floor(z / S))) || []) {
      let inside = false;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        if ((p[i + 1] > z) !== (p[j + 1] > z) && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  };
}

function overlap(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const [ax, az] of [[Math.cos(a.a), -Math.sin(a.a)], [Math.sin(a.a), Math.cos(a.a)], [Math.cos(b.a), -Math.sin(b.a)], [Math.sin(b.a), Math.cos(b.a)]]) {
    const ra = a.hx * Math.abs(Math.cos(a.a) * ax - Math.sin(a.a) * az) + a.hz * Math.abs(Math.sin(a.a) * ax + Math.cos(a.a) * az);
    const rb = b.hx * Math.abs(Math.cos(b.a) * ax - Math.sin(b.a) * az) + b.hz * Math.abs(Math.sin(b.a) * ax + Math.cos(b.a) * az);
    if (Math.abs(dx * ax + dz * az) >= ra + rb) return false;
  }
  return true;
}

const SKIN = ['#f1d2b6', '#d9a882', '#b07a52', '#7d5236', '#4f3423'].map((c) => new THREE.Color(c));
const SHIRT = ['#c8423a', '#3a6fc8', '#e8e4da', '#2b2e31', '#4f8a4a', '#d9a531', '#7a4a9a', '#5d6b74'].map((c) => new THREE.Color(c));

/**
 * Seated dummies for scheduled traffic, baked into the body (no extra draws): a torso, a head and hair per person.
 * `riders` is a list of [seat index, look] pairs; the look (an integer) picks the skin and shirt.
 */
export function riderParts(T, riders) {
  const parts = [];
  for (const [i, look] of riders) {
    const s = T.seats[i], hip = s.y + SIT + 0.02, lean = Math.min(0.3, s.lean || 0), c = Math.cos(lean), n = Math.sin(lean), shirt = SHIRT[look % SHIRT.length];
    const up = (h) => [s.x, hip + h * c, s.z - 0.06 - h * n];
    parts.push([box(0.4, 0.5, 0.24), at(...up(0.27), 0, -lean), shirt], [box(0.19, 0.22, 0.21), at(...up(0.66), 0, -lean), SKIN[Math.floor(look / SHIRT.length) % SKIN.length]], [box(0.2, 0.07, 0.22), at(...up(0.8), 0, -lean), C.hair]);
  }
  return parts;
}

/** A vehicle kind's merged body and glass geometry in one paint (scheduled traffic draws its own vehicles with it, plus `extra` parts such as riders). */
export function vehicleGeometry(T, paint, extra = []) {
  for (const it = vehicleBuilding(T, paint, extra); ;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

/** A kind's paint while its parts are made; every paint shares one set of parts, the paint swapped in where SLOT is. */
const SLOT = new THREE.Color();
const shapes = new Map();
const partsOf = (T) => {
  if (!shapes.has(T)) shapes.set(T, T.make(SLOT));
  return shapes.get(T);
};

/** Makes every kind's parts now (addVehicles does, at boot), so a parkade that opens after unlock only bakes its cars. */
export function vehicleShapes() {
  for (const T of TYPES) partsOf(T);
}

/** vehicleGeometry() in steps (parked cars in an interior). Makes no shapes when addVehicles made its kind's at boot. */
export function* vehicleBuilding(T, paint, extra = []) {
  const parts = [...partsOf(T).map(([g, m, c]) => [g, m, c === SLOT ? paint : c]), ...extra], pane = parts.filter((p) => GLASS.has(p[2]));
  yield;
  const geo = yield* baking(parts.filter((p) => !GLASS.has(p[2])));
  return { geo, glass: pane.length ? yield* baking(pane) : null };
}

/**
 * Makes \`batch\` draw \`from\`'s geometry, so a second material over the same instances costs no vertex memory. Three
 * (r187, vendor/) keeps a BatchedMesh's vertices in \`geometry\` and each added geometry's range in \`_geometryInfo\`
 * (\`_geometryCount\` of them, the free ids in \`_availableGeometryIds\`, the next free start in \`_nextVertexStart\` and
 * \`_nextIndexStart\`, \`_geometryInitialized\` once the buffers exist); instances only name a geometry id. Call it
 * after \`from\`'s last addGeometry and before \`batch\` gets any geometry of its own; then add instances by \`from\`'s ids.
 */
function shareGeometry(batch, from) {
  batch.geometry.dispose();
  Object.assign(batch, {
    geometry: from.geometry, _geometryInfo: from._geometryInfo, _geometryCount: from._geometryCount, _availableGeometryIds: from._availableGeometryIds,
    _nextVertexStart: from._nextVertexStart, _nextIndexStart: from._nextIndexStart, _maxVertexCount: from._maxVertexCount, _maxIndexCount: from._maxIndexCount, _geometryInitialized: from._geometryInitialized,
  });
}

export function addVehicles(data, group, paint, parking = {}) {
  const V = data.vehicles || { car: [], bus: [] };
  vehicleShapes();
  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 }));
  const glassMat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0.5, transparent: true, opacity: 0.38, depthWrite: false }), { snow: false });
  const cabMat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 }), { snow: false });
  const ghostMat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25, transparent: true, opacity: 0.28, depthWrite: false }), { snow: false });
  glassMat.userData.plain = cabMat.userData.plain = ghostMat.userData.plain = true;
  const cabins = new Map();
  let cab = null;
  const cabin = (T) => {
    if (cabins.has(T)) return cabins.get(T);
    const { parts, wheel: spec } = T.cockpit(), root = new THREE.Group(), body = new THREE.Mesh(bake(parts), cabMat);
    let wheel = null;
    if (spec) {
      const [x, y, z, tilt, R] = spec, pivot = new THREE.Group();
      wheel = new THREE.Mesh(bake(steering(R)), cabMat);
      pivot.position.set(x, y, z);
      pivot.rotation.x = tilt;
      pivot.add(wheel);
      root.add(pivot);
      wheel.receiveShadow = true;
    }
    root.add(body);
    root.matrixAutoUpdate = false;
    root.visible = false;
    body.receiveShadow = true;
    group.add(root);
    const c = { root, wheel };
    cabins.set(T, c);
    return c;
  };
  const row = (spots, gap) => spots.flatMap(({ x, z, a, n }) => {
    const r = (a * Math.PI) / 180, ux = Math.cos(r), uz = -Math.sin(r);
    return Array.from({ length: n }, (_, i) => ({ x: x + ux * (i - (n - 1) / 2) * gap, z: z + uz * (i - (n - 1) / 2) * gap, a: r, i }));
  });
  const loans = (parking.loan || []).map(({ kind, x, z, a }) => [TYPES.find((T) => T.kind === kind), { x, z, a: (a * Math.PI) / 180, loan: true }]);
  const docks = row(parking.scooter || [], 0.9), extra = [
    ...loans,
    ...row(parking.moto || [], 1.2).map((s) => [TYPES.find((T) => T.kind === 'motorcycle'), s]),
    ...docks.filter((s, k) => k % 4 !== 3).map((s) => [TYPES.find((T) => T.kind === 'scooter'), s]),
    ...(parking.boat || []).map(({ kind, x, z, a }) => [TYPES.find((T) => T.kind === kind), { x, z, a: (a * Math.PI) / 180 }]),
  ];
  if (docks.length) {
    const rack = new THREE.Mesh(bake(racks(parking.scooter)), mat);
    rack.castShadow = rack.receiveShadow = true;
    rack.name = 'scooter-racks';
    group.add(rack);
  }
  if (parking.pier?.length) {
    const { parts, shapes, posts } = piers(parking.pier), pier = new THREE.Mesh(bake(parts), mat);
    pier.castShadow = pier.receiveShadow = true;
    pier.name = 'piers';
    group.add(pier);
    for (const [x, z, ux, uz, hx, hz, y0, y1] of shapes) colliders.obb(x, z, ux, uz, hx, hz, y0, y1, ARCH);
    for (const [x, z, y0, y1] of posts) colliders.cyl(x, z, PIER.post, y0, y1, POST);
  }
  const geos = [], count = (V.car.length + V.bus.length) / 3 + extra.length;
  let verts = 0, gverts = 0;
  const geo = (key, T, paint) => {
    let g = geos.find((e) => e.key === key);
    if (!g) {
      g = { key, ...vehicleGeometry(T, paint) };
      verts += g.geo.attributes.position.count;
      gverts += g.glass?.attributes.position.count ?? 0;
      geos.push(g);
    }
    return g;
  };
  const list = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const make = (g, T, paint, x, z, a, slot, group = null) => {
    const c = Math.cos(a), s = Math.sin(a), boat = T.spec.boat, y = boat ? Math.max(WATER_LEVEL, heightAt(x, z) + boat.draft) : heightAt(x, z), L = T.L;
    const pitch = boat ? 0 : Math.atan2(heightAt(x - s * L * 0.45, z - c * L * 0.45) - heightAt(x + s * L * 0.45, z + c * L * 0.45), L * 0.9);
    const it = { slot, T, paint, g, x, z, y, a, pitch: Math.max(-0.12, Math.min(0.12, pitch)), roll: 0, shapes: [], id: 0, gid: -1, on: false, driver: null, pax: Array(T.seats.length).fill(null), home: { x, z, a }, drawn: new THREE.Matrix4() };
    for (const [ox, oz, hx, hz] of T.solids) {
      const shape = colliders.obb(x + ox * c + oz * s, z - ox * s + oz * c, c, -s, hx, hz, 0, 0, ARCH, group);
      shape.d = { veh: it, frame: () => matrix(it) };
      it.shapes.push(shape);
    }
    return it;
  };
  const place = (g, T, paint, x, z, a) => {
    const it = make(g, T, paint, x, z, a, list.length);
    list.push(it);
    solidify(it);
  };
  const solidify = (it) => {
    const c = Math.cos(it.a), s = Math.sin(it.a);
    it.shapes.forEach((shape, i) => {
      const [ox, oz, , , top] = it.T.solids[i];
      colliders.move(shape, it.x + ox * c + oz * s, it.z - ox * s + oz * c, c, -s, it.y - 0.2, it.y + top);
    });
  };
  const matrix = (it) => carMatrix(it, m4);
  /** A vehicle's colliders count only while it is solid (Driving's solid()) and not a ghost (a clear course's ghost()). */
  const flag = (it) => {
    for (const shape of it.shapes) shape.f = it.solid !== false && !it.ghost ? ARCH : 0;
  };
  const inBuilding = footprints(data.buildings || []);
  const slots = [];
  for (const cls of ['car', 'bus']) for (let i = 0; i + 2 < V[cls].length; i += 3) slots.push({ cls, n: slots.length, x: V[cls][i], z: V[cls][i + 1], a: (V[cls][i + 2] * Math.PI) / 180 });
  const S = 20, grid = new Map(), cell = (x, z) => Math.floor(x / S) * 65536 + Math.floor(z / S);
  const box2 = (sl, T) => {
    const shift = sl.cls === 'bus' ? BASE.bus.L / 2 - T.L / 2 : 0;
    return { x: sl.x + Math.sin(sl.a) * shift, z: sl.z + Math.cos(sl.a) * shift, a: sl.a, hx: T.W / 2 + 0.08, hz: T.L / 2 + 0.08 };
  };
  const held = loans.map(([T, s]) => ({ x: s.x, z: s.z, a: s.a, hx: T.W / 2 + 0.3, hz: T.L / 2 + 0.3 }));
  for (let i = slots.length - 1; i >= 0; i--) if (held.some((b) => overlap(box2(slots[i], BASE[slots[i].cls]), b))) slots.splice(i, 1);
  for (const sl of slots) {
    sl.box = box2(sl, BASE[sl.cls]);
    const k = cell(sl.x, sl.z);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(sl);
  }
  const fits = (sl, T) => {
    const b = box2(sl, T), c = Math.cos(b.a), s = Math.sin(b.a);
    for (const [lx, lz] of [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ox = lx * (b.hx - 0.1), oz = lz * (b.hz - 0.1);
      if (inBuilding(b.x + ox * c + oz * s, b.z - ox * s + oz * c)) return null;
    }
    const gx = Math.floor(sl.x / S), gz = Math.floor(sl.z / S);
    for (let i = gx - 1; i <= gx + 1; i++) for (let j = gz - 1; j <= gz + 1; j++) for (const o of grid.get(i * 65536 + j) || []) if (o !== sl && overlap(b, o.box)) return null;
    return b;
  };
  for (const cls of ['car', 'bus']) {
    const mine = slots.filter((sl) => sl.cls === cls).sort((a, b) => hash(a.n * 2 + 1) - hash(b.n * 2 + 1)), B = bag(POOL[cls], mine.length);
    mine.forEach((sl, i) => (sl.first = B[i]));
  }
  for (const sl of slots) {
    const pool = POOL[sl.cls], first = sl.first;
    const order = [first, ...pool.filter((T) => T !== first && T.L < first.L).sort((a, b) => b.L - a.L)];
    let T = order[order.length - 1], b = box2(sl, T);
    for (const t of order) {
      const f = fits(sl, t);
      if (f) { T = t; b = f; break; }
    }
    sl.box = b;
    const at = kerbPark(b.x, b.z, sl.a, T.W, T.L);
    if (!at) continue;
    const paintIx = Math.floor(hash(sl.n * 2 + 2) * T.paints.length);
    place(geo(T.kind + paintIx, T, T.paints[paintIx]), T, paintIx, at[0], at[1], sl.a);
  }
  extra.forEach(([T, { x, z, a, loan }], i) => {
    const paintIx = Math.floor(hash(i * 7 + 3) * T.paints.length);
    place(geo(T.kind + paintIx, T, T.paints[paintIx]), T, paintIx, x, z, a);
    list[list.length - 1].roll = T.spec.kickstand ?? 0;
    if (loan) list[list.length - 1].loan = true;
  });
  const mesh = new THREE.BatchedMesh(Math.max(1, count), Math.max(1, verts), 0, mat), gmesh = new THREE.BatchedMesh(Math.max(1, count), Math.max(1, gverts), 0, glassMat);
  gmesh.frustumCulled = false;
  gmesh.perObjectFrustumCulled = gmesh.sortObjects = false;
  gmesh.name = 'vehicle-glass';
  gmesh.renderOrder = 2;
  const fmesh = new THREE.BatchedMesh(Math.max(1, count), 1, 0, ghostMat);
  fmesh.frustumCulled = false;
  fmesh.perObjectFrustumCulled = fmesh.sortObjects = false;
  fmesh.name = 'vehicle-ghosts';
  fmesh.renderOrder = 2;
  const show = (it, on) => {
    if (it.own) {
      it.own.visible = on;
      it.on = on;
      return;
    }
    mesh.setVisibleAt(it.id, on && !it.ghost);
    if (it.gid >= 0) gmesh.setVisibleAt(it.gid, on && !it.ghost);
    fmesh.setVisibleAt(it.fid, on && !!it.ghost);
    it.on = on;
  };
  const rows = (bm) => {
    const t = bm._matricesTexture;
    let sent = false;
    t.onUpdate = () => (sent = true);
    return (id) => sent && t.addUpdateRange(id * 16, 16);
  };
  const bodyRow = rows(mesh), glassRow = rows(gmesh), ghostRow = rows(fmesh);
  const put = (it) => {
    const m = matrix(it);
    it.drawn.copy(m);
    if (it.own) {
      it.own.matrix.copy(m);
      it.own.matrixWorldNeedsUpdate = true;
      return;
    }
    mesh.setMatrixAt(it.id, m);
    bodyRow(it.id);
    fmesh.setMatrixAt(it.fid, m);
    ghostRow(it.fid);
    if (it.gid < 0) return;
    gmesh.setMatrixAt(it.gid, m);
    glassRow(it.gid);
  };
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.perObjectFrustumCulled = mesh.sortObjects = false;
  mesh.name = 'vehicles';
  for (const g of geos) {
    g.id = mesh.addGeometry(g.geo);
    g.gid = g.glass ? gmesh.addGeometry(g.glass) : -1;
  }
  shareGeometry(fmesh, mesh);
  for (const it of list) {
    it.id = mesh.addInstance(it.g.id);
    it.gid = it.g.gid >= 0 ? gmesh.addInstance(it.g.gid) : -1;
    it.fid = fmesh.addInstance(it.g.id);
    put(it);
    show(it, false);
  }
  group.add(mesh, gmesh, fmesh);

  let fx = Infinity, fz = Infinity;
  /** Personal vehicles (server/cars.js), by slot (-cid): each its own meshes, its geometry shared per kind and paint. */
  const own = new Map(), ownGeo = new Map();
  return {
    count: { car: V.car.length / 3, bus: V.bus.length / 3 },
    materials: [mat, glassMat, cabMat, ghostMat],
    items: list,
    kinds: TYPES,
    own,
    /** The vehicle in a drive state's slot: a parked one by index, a personal one (negative) by its cid. */
    at: (slot) => (slot < 0 ? own.get(slot) : list[slot]),
    /** Adds personal vehicle `kind` in paint `paint` (an index into its kind's paints) at (x, z), heading a, as slot -cid. */
    spawn(kind, paint, x, z, a, slot) {
      const T = TYPES.find((t) => t.kind === kind);
      if (!T || own.has(slot)) return own.get(slot) ?? null;
      const key = kind + ':' + paint;
      if (!ownGeo.has(key)) ownGeo.set(key, vehicleGeometry(T, T.paints[paint % T.paints.length]));
      const g = ownGeo.get(key), root = new THREE.Group(), body = new THREE.Mesh(g.geo, mat);
      body.castShadow = body.receiveShadow = true;
      root.add(body);
      if (g.glass) root.add(Object.assign(new THREE.Mesh(g.glass, glassMat), { renderOrder: 2 }));
      root.matrixAutoUpdate = false;
      root.name = 'own-vehicle';
      const shapes = {}, it = make(g, T, paint, x, z, a, slot, shapes);
      it.own = root;
      it.group = shapes;
      group.add(root);
      own.set(slot, it);
      solidify(it);
      put(it);
      show(it, true);
      return it;
    },
    /** Takes a personal vehicle away. */
    despawn(it) {
      if (!it?.own) return;
      colliders.remove(it.group);
      it.own.removeFromParent();
      own.delete(it.slot);
      if (cab && cabins.get(it.T) === cab) cab.root.visible = false;
    },
    docks,
    view(it, eye, tilt, seat = 0) {
      eye.fromArray(it.T.seats[seat].eye).applyMatrix4(matrix(it));
      return tilt.setFromEuler(_e.set(it.pitch, it.a, it.roll, 'YXZ')).multiply(_q.setFromAxisAngle(UP, -it.a));
    },
    shape(it) {
      return { geometry: it.g.geo, matrix: matrix(it) };
    },
    seatAt(it, seat, out) {
      return out.set(seat.x, seat.y + 0.04, seat.z).applyMatrix4(matrix(it));
    },
    /** Puts an avatar's root in seat `i` of a vehicle where it was last drawn, so it moves rigidly with the body. */
    sitIn(it, i, root, turn = 0) {
      seatOn(it.drawn, it.T.seats[i], root, turn);
    },
    cockpit(it, steer = 0, seat = 0) {
      const c = it ? cabin(it.T) : null;
      if (cab && cab !== c) cab.root.visible = false;
      if (!(cab = c)) return;
      c.root.visible = true;
      c.root.matrix.copy(matrix(it));
      c.root.matrixWorldNeedsUpdate = true;
      if (!c.wheel) return;
      c.wheel.rotation.z = steer * 3.2;
      c.wheel.parent.visible = seat === 0;
    },
    pose(it) {
      put(it);
      if (!it.on) show(it, true);
      solidify(it);
    },
    /** Draws a vehicle where its fields say without moving its colliders (render interpolation). */
    place(it) {
      put(it);
    },
    near(x, z, fn) {
      colliders.query(x - 4, z - 4, x + 4, z + 4, (s) => { if (s.d?.veh && !s.d.veh.kinematic) fn(s.d.veh); }, ARCH);
    },
    solid(it, on) {
      it.solid = on;
      flag(it);
    },
    /** Draws a vehicle faded with no colliders for this client alone (a clear course, activities/races/clearcourse.js), or puts it back. */
    ghost(it, on) {
      if (!!it.ghost === on) return;
      it.ghost = on;
      flag(it);
      if (it.own) {
        const [body, glass] = it.own.children;
        body.material = on ? ghostMat : mat;
        body.castShadow = !on;
        if (glass) glass.visible = !on;
        return;
      }
      if (it.on) show(it, true);
    },
    update(focus) {
      if (!focus || Math.abs(focus.x - fx) + Math.abs(focus.z - fz) < 8) return;
      fx = focus.x;
      fz = focus.z;
      for (const it of list) {
        const on = Math.abs(it.x - fx) < RANGE && Math.abs(it.z - fz) < RANGE;
        if (on !== it.on) show(it, on);
      }
    },
  };
}
