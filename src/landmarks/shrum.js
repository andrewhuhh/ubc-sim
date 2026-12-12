import * as THREE from 'three';
import { baseOf, heightAt } from '../world/terrain.js';
import { ARCH, colliders } from '../world/colliders.js';
import { Acc, TRIM_ATTRS, UP, DOWN, box, fillRing, toRing, geometryFrom } from '../buildings/buildkit.js';
import { paintedDoors } from '../buildings/doors.js';
import { skinnedMaterial } from '../buildings/materials.js';
import { SKIN } from '../buildings/materialdata.js';
import { QUALITY } from '../core/quality.js';
import { artCanvas, uploadOnce } from '../render/canvasart.js';
import { withGlass } from '../render/glass.js';
import { edges, rect } from './shapes.js';
import { addSandwichShop, shopPlan } from './shrumshop.js';
import { addStudios } from './shrumstudios.js';

// Gordon B. Shrum Building. University Boulevard elevation and 6088 entrance from
// @EllaZhangCA's street and doorway photos. The other elevations follow the OSM ring.
// Work left to right from across the street, with positive t towards the viewer.
const BAYS = 72, CANOPY = 6.86, OVERHANG = 1.25, DEPTH = 4.6;
const GROUP = 'landmark:shrum';
const colours = {
  trim: '#d7e8f5', white: '#f6f6f3', zinc: '#91a9bf', seal: '#344456', dark: '#182735',
  brick: '#ded7cf', roof: '#a4acb1', vent: '#384858', floor: '#667789', bench: '#9fb6c5',
  lobby: '#26323c', oak: '#ac7850', back: '#284264', light: '#fff2da', green: '#76b8c7',
};
const C = Object.fromEntries(Object.entries(colours).map(([k, hex]) => [k, new THREE.Color(hex)]));
const blues = ['#638ab7', '#799fbd', '#5582b5', '#83adcb', '#688db0', '#6b98bf'].map((hex) => new THREE.Color(hex));

function wall(e, base) {
  const { mx, mz, ux, uz, nx, nz, len } = e;
  const P = (s, h, t) => [mx + ux * (s - len / 2) + nx * t, base + h, mz + uz * (s - len / 2) + nz * t];
  const along = (d) => (d.x - mx) * ux + (d.z - mz) * uz + len / 2;
  return { ...e, base, P, along, normal: [nx, 0, nz] };
}

export function prepareShrum(data, ground = heightAt, base = baseOf) {
  const b = data.buildings.find((r) => r.n === 'Gordon B. Shrum Building');
  if (!b) return null;
  const y = base(b), walls = edges(b.p).map((e) => wall(e, y));
  const front = walls.reduce((a, e) => a.len > e.len ? a : e);
  const [main, service] = paintedDoors(b) || [];
  if (!main) return null;
  const grade = (d) => ground(d.x + 0.6 * d.nx, d.z + 0.6 * d.nz) - y;
  // Keep the surveyed top and interior cap. Only the mechanical screen reaches H.
  // The same setback outlines the walkable roof in Physics and the visible louvres.
  const eave = b.H * 0.8;
  const frame = { x: front.mx, z: front.mz, a: -front.ry };
  const half = front.len * 0.38;
  const shop = shopPlan(b, front, walls, grade);
  if (!shop) return null;
  b.shell = true;
  b.tower = { y: eave, p: rect(frame, -half, half, -20, -0.65) };
  return { b, front, walls, y, eave, entry: front.along(main), sill: grade(main), shop, service, grade };
}

// A face in a wall's local frame, and a strip running out from the wall.
function face(batch, w, c, l, r, lo, hi, t) {
  const { P } = w;
  batch.quad(P(l, lo, t), P(r, lo, t), P(r, hi, t), P(l, hi, t), w.normal, c);
}

function strip(batch, w, c, l, r, h, back, tip, n = UP) {
  const { P } = w;
  batch.quad(P(l, h, back), P(r, h, back), P(r, h, tip), P(l, h, tip), n, c);
}

function bar(batch, w, c, l, r, lo, hi, back, tip, skin = 0) {
  const [x, , z] = w.P((l + r) / 2, 0, (back + tip) / 2);
  batch.ex = [skin];
  box(batch, x, z, w.ux, w.uz, w.base + lo, w.base + hi, (r - l) / 2, (tip - back) / 2, c);
  batch.ex = null;
}

// The silver blade edges stand proud of the glazing. Omit the buried back
// and use a narrow face for the thin intermediate mullions.
function fin(batch, w, s, lo, hi, width, depth) {
  const { P, ux, uz } = w, l = s - width / 2, r = s + width / 2;
  face(batch, w, depth > 0.1 ? C.trim : C.zinc, l, r, lo, hi, depth);
  if (depth < 0.1) return;
  for (const side of [-1, 1]) {
    const a = s + side * width / 2;
    batch.quad(P(a, lo, 0), P(a, lo, depth), P(a, hi, depth), P(a, hi, 0), [ux * side, 0, uz * side], C.zinc);
  }
  strip(batch, w, C.trim, l, r, hi, 0, depth);
}

function roof({ b, front, y, eave }, metal) {
  metal.ex = [SKIN['roof-membrane']];
  fillRing(metal, toRing(b.p), [], y + eave, C.roof);
  fillRing(metal, toRing(b.tower.p), [], y + b.H, C.roof);
  metal.ex = null;
  for (const e of edges(b.tower.p)) {
    const w = wall(e, y), L = w.len;
    const screened = Math.abs(w.ux * front.ux + w.uz * front.uz) > 0.99;
    face(metal, w, screened ? C.vent : C.trim, 0, L, eave, b.H, 0);
    if (!screened) continue;
    const rows = QUALITY.level > 0 ? 32 : 18, pitch = (b.H - eave) / rows;
    for (let i = 0; i < rows; i++) {
      const h = eave + i * pitch;
      face(metal, w, C.trim, 0, L, h + pitch * 0.35, h + pitch, 0.06);
    }
    const count = Math.round(L);
    for (let i = 0; i <= count; i++) {
      const s = L * i / count;
      face(metal, w, C.trim, s - 0.041, s + 0.041, eave, b.H, 0.09);
    }
  }
}

// The other wings are less exposed from the boulevard. Keep the same floor
// lines, glazing and pale end walls around the bends of the original footprint.
function returns(plan, metal, glass, floors) {
  const { walls, front, eave, service, grade } = plan;
  for (const w of walls) {
    if (w === front) continue;
    const L = w.len;
    const shopSide = w === plan.shop.side;
    face(metal, w, C.brick, 0, L, shopSide ? CANOPY : -0.4, eave, 0);
    if (shopSide) {
      bar(metal, w, C.brick, 0, L - plan.shop.glazed, -0.4, CANOPY, -0.14, 0.015, SKIN['brick-buff']);
    }
    if (L < 3) continue;
    const bays = Math.max(1, Math.round((L - 1.2) / 1.5));
    for (let k = shopSide ? 1 : 0; k < floors.length - 1; k++) {
      const lo = floors[k] + (k ? 0.6 : 0), hi = floors[k + 1] - 0.48;
      face(metal, w, C.back, 0.6, L - 0.6, lo, hi, 0.02);
      face(glass, w, blues[k], 0.6, L - 0.6, lo, hi, 0.042);
    }
    for (let j = 0; j <= bays; j++) {
      const s = 0.6 + (L - 1.2) * j / bays;
      face(metal, w, C.trim, s - 0.045, s + 0.045, shopSide ? CANOPY : 0, eave, 0.075);
    }
    if (!service) continue;
    const s = w.along(service), [x, , z] = w.P(s, 0, 0);
    if (s > 0 && s < L && Math.hypot(x - service.x, z - service.z) < 0.3) {
      door(metal, w, s, grade(service), service.w, service.h, 0.1);
    }
  }
}

function door(metal, w, s, h, width, height, t) {
  const l = s - width / 2, r = s + width / 2;
  face(metal, w, C.seal, l, r, h, h + height, t);
  for (const x of [l, r]) bar(metal, w, C.trim, x - 0.05, x + 0.05, h - 0.1, h + height, t, t + 0.06);
  for (const y of [h, h + height - 0.12]) face(metal, w, C.trim, l, r, y, y + 0.12, t + 0.05);
  if (width > 1.5) face(metal, w, C.trim, s - 0.045, s + 0.045, h, h + height, t + 0.06);
}

// The labs are shallow relief behind the outer skin. The light strips run into
// the building so their perspective changes as the player walks past.
function labs({ front: w, eave }, metal, glass, lamps, lit, floors) {
  const L = w.len, bay = L / BAYS, fine = QUALITY.level >= 2;
  for (let k = 1; k <= 4; k++) {
    const lo = floors[k], hi = floors[k + 1], left = k > 1 ? -OVERHANG : 0;
    // Short banks of lights stay on after dusk, separated by unlit bays.
    for (let i = 0; i < BAYS; i += 9) {
      const on = (i / 9 + 2 * k) % 5 < 3;
      face(on ? lit : metal, w, C.back, i ? i * bay : left, (i + 9) * bay, lo, hi, -DEPTH);
    }
    strip(metal, w, C.floor, left, L, lo, -DEPTH, 0);
    strip(metal, w, C.seal, left, L, hi, -DEPTH, 0, DOWN);
    face(metal, w, C.zinc, left, L, hi - 0.36, hi, -0.16);
    face(metal, w, C.dark, left, L, hi - 0.43, hi - 0.36, -0.13);
    face(metal, w, C.seal, left, L, lo + 1.28, lo + 1.33, -0.04);
    face(metal, w, C.zinc, left, L, hi - 1.24, hi - 1.07, -4.45);
    face(metal, w, C.bench, left, L, lo + 0.14, lo + 0.22, -0.31);
    for (let j = 0; j < BAYS; j++) {
      const s = j * bay, x = s + bay / 2;
      face(glass, w, blues[(j * 7 + k * 5 + Math.floor(j / 4)) % blues.length], j ? s : left, s + bay, lo, hi, 0);
      if (j % 9 === 2) bar(metal, w, C.floor, s, s + 0.49, lo, hi, -3.45, -2.93);
      if (j % 4 === 1 && j < 56 && (j + k) % 7 !== 0) {
        strip(lamps, w, C.light, x - 0.071, x + 0.071, hi - 0.69, -4.55, -0.38, DOWN);
      }
      if (fine && k > 1 && j % 4 === 0 && j < 49 && (j + k) % 5 !== 0) {
        const t = -1.7 - 0.45 * ((j + k) % 3);
        face(metal, w, C.floor, s, s + 2.9, lo, lo + 0.87, t);
        face(metal, w, C.bench, s, s + 2.9, lo + 0.87, lo + 0.95, t);
        face(metal, w, C.zinc, s + 1.8, s + 2.41, lo + 0.95, lo + 1.46, t - 0.12);
        face(metal, w, C.dark, s + 0.21, s + 1.04, lo + 1.08, lo + 1.58, t - 0.18);
        if ((j + k) % 3) {
          for (const x of [s + 0.1, s + 2.64]) face(metal, w, C.bench, x, x + 0.053, lo + 0.95, lo + 2.26, t - 0.42);
          face(metal, w, C.zinc, s, s + 2.8, lo + 1.72, lo + 1.79, t - 0.45);
          face(metal, w, C.bench, s + 0.15, s + 0.79, lo + 1.79, lo + 2.13, t - 0.45);
        }
      }
    }
  }
  // Two storeys of recessed glass below the cantilever at the east end.
  const { P, ux, uz } = w;
  const end = (s, lo, hi) => {
    // Both faces are visible through the corner glazing.
    for (const n of [-1, 1]) metal.quad(P(s, lo, 0), P(s, lo, -DEPTH), P(s, hi, -DEPTH), P(s, hi, 0), [n * ux, 0, n * uz], C.seal);
  };
  // Beyond the east end of the footprint the lab floors need their own roof,
  // back and solid. Lap the thin metal cap over the angled return wall.
  const soffit = floors[2] - 0.09;
  strip(metal, w, C.roof, -OVERHANG, 0, eave + 0.015, -DEPTH, 0);
  metal.quad(P(-OVERHANG, soffit, -DEPTH), P(0, soffit, -DEPTH), P(0, eave, -DEPTH),
    P(-OVERHANG, eave, -DEPTH), [-w.nx, 0, -w.nz], C.zinc);
  const [x, , z] = P(-OVERHANG / 2, 0, -DEPTH / 2);
  colliders.obb(x, z, ux, uz, OVERHANG / 2, DEPTH / 2, w.base + soffit, w.base + eave + 0.015, ARCH, GROUP);
  end(-OVERHANG, soffit, eave);
  end(0, CANOPY, floors[2]);
  end(L, -0.35, eave);
  strip(metal, w, C.zinc, -OVERHANG, 4 * bay, soffit, -DEPTH, 0.28, DOWN);
  face(metal, w, C.trim, -OVERHANG, 4 * bay, floors[2] - 0.09, floors[2] + 0.09, 0.28);
  fin(metal, w, -OVERHANG + 0.03, floors[2], eave, 0.13, 0.32);
  fin(metal, w, -OVERHANG / 2, floors[2], eave, 0.07, 0.15);
  for (let j = 0; j <= BAYS; j++) {
    const s = j * bay, lo = j < 4 ? floors[2] : floors[1];
    const deep = j <= 8 || j >= 30, depth = j >= 30 ? Math.min(0.48, 0.11 + (j - 30) * 0.014) : 0.33;
    fin(metal, w, s, lo, eave, deep ? 0.105 : 0.05, deep ? depth : 0.065);
  }
  face(metal, w, C.trim, -OVERHANG, L, eave - 0.14, eave, 0.035);
}

function canopy({ front: w }, metal, glass, h) {
  const { P, ux, uz } = w, bay = w.len / BAYS;
  const l = 4 * bay, r = w.len - 1.5 * bay, d = 3.55, fall = 1.5, edge = h - fall;
  const n = Math.hypot(d, fall), normal = [w.nx * fall / n, d / n, w.nz * fall / n];
  glass.quad(P(l, h, 0), P(l, edge, d), P(r, edge, d), P(r, h, 0), normal, C.green);
  bar(metal, w, C.white, l, r, edge - 0.17, edge + 0.055, d - 0.08, d + 0.1);
  strip(metal, w, C.zinc, l, r, edge - 0.17, d - 0.08, d + 0.1, DOWN);
  bar(metal, w, C.trim, l, r, h - 0.16, h + 0.03, 0, 0.24);
  for (let i = 4; i <= BAYS - 1; i++) {
    const s = Math.min(i * bay, r), a = s - 0.038, b = s + 0.038;
    for (const side of [-1, 1]) {
      const offset = side > 0 ? 0.1 : -0.14, x = side > 0 ? b : a;
      metal.quad(P(a, h + offset, 0), P(a, edge + offset, d), P(b, edge + offset, d), P(b, h + offset, 0),
        normal.map((v) => v * side), side > 0 ? C.white : C.zinc);
      metal.quad(P(x, h + 0.1, 0), P(x, edge + 0.1, d), P(x, edge - 0.14, d), P(x, h - 0.14, 0), [ux * side, 0, uz * side], C.trim);
    }
  }
  const [x, y, z] = P((l + r) / 2, h - fall / 2, d / 2);
  colliders.roof(x, z, ux, uz, (r - l) / 2, d / 2, w.base + edge - 0.17, [0, -fall / d, y + 0.1], GROUP);
}

// At grade the long glass bays are separated by pale masonry piers, with a
// double-height entrance below the last deep fins. Only the independent
// shop around the east corner opens to pedestrians.
function lobby(plan, metal, glass, lamps, lit, h, group) {
  const { front: w, entry: s, sill: g } = plan, bay = w.len / BAYS;
  const left = s - 3.1, right = s + 3.1;
  const start = 9.6, pitch = (left - start) / 4;
  const { levels, light } = addStudios(group, plan, start, pitch);
  const shopEnd = plan.shop.width;
  face(lit, w, C.lobby, shopEnd, w.len, -0.5, h, -DEPTH);
  // Framing behind the storefront also gives the glass depth from the pavement.
  face(metal, w, C.zinc, shopEnd, w.len, h - 1.8, h - 1.66, -3.72);
  for (let i = 1; i < BAYS; i += 3) {
    const x = i * bay;
    if ((x > shopEnd && x < start) || x > right) face(metal, w, C.seal, x, x + 0.13, 0, h, -3.72);
  }
  strip(metal, w, C.seal, 0, w.len, h, -DEPTH, 0, DOWN);
  strip(metal, w, C.dark, shopEnd, w.len, g, -DEPTH, 0);
  for (let i = 0; i < BAYS; i++) {
    const x = (i + 0.5) * bay;
    if (x < shopEnd) continue;
    if (i % 3 === 1) strip(lamps, w, C.light, x - 0.055, x + 0.055, h - 0.5, -DEPTH, -0.5, DOWN);
    if (x > start && x < right) continue;
    face(metal, w, C.floor, x - 0.028, x + 0.028, 0, h, -1.6);
    if (i % 6 < 5) face(metal, w, C.oak, x - bay / 2, x + bay / 2, 1.54, 1.8, -1.2);
  }
  for (const [a, b] of [[shopEnd, start], [right, w.len]]) {
    face(glass, w, blues[2], a, b, -0.35, h, 0);
    const n = Math.round((b - a) / 1.52);
    for (let j = 1; j < n; j++) fin(metal, w, a + j * (b - a) / n, 0, h, 0.05, 0.04);
    for (const y of [g + 0.32, g + 2.35, h - 1.7]) face(metal, w, C.zinc, a, b, y, y + 0.045, 0.04);
  }
  // Four wide windows at grade. Each has five panes and a sill that steps
  // with the street. Leave the short bays beyond them and the vestibule clear.
  for (const [i, level] of levels.entries()) {
    const a = start + pitch * i, b = a + pitch;
    bar(metal, w, C.brick, a, b, -0.4, level, -0.16, 0.06, SKIN['concrete-precast']);
    face(glass, w, C.seal, a, b, level, h, 0);
    for (let j = 1; j < 5; j++) fin(metal, w, a + 0.46 + j * (pitch - 0.92) / 5, level, h, 0.048, 0.05);
    for (const y of [level, level + 2.48, level + 3.48]) face(metal, w, C.zinc, a, b, y, y + 0.048, 0.057);
    face(metal, w, C.seal, a, b, level + 3.48, h, -0.12);
  }
  bar(metal, w, C.brick, 2.58, 3.52, -0.4, h + (plan.eave - h) / 4 - 0.09, -1.5, 0.27, SKIN['brick-buff']);
  for (let i = 0; i <= 4; i++) {
    const x = start + pitch * i;
    bar(metal, w, C.brick, x - 0.47, x + 0.47, -0.4, h, -1.5, 0.27, SKIN['brick-buff']);
  }
  bar(metal, w, C.brick, right - 0.45, right + 0.45, -0.4, h, -1.5, 0.27, SKIN['brick-buff']);
  addSandwichShop(group, plan, glass, CANOPY);
  // Recesses and a second pair of doors visible through the front glass.
  const top = g + 2.39;
  for (const x of [left, right]) bar(metal, w, C.brick, x - 0.45, x + 0.45, -0.4, h, -DEPTH, -1.49, SKIN['brick-buff']);
  door(metal, w, s, g, 1.91, 2.32, -3.15);
  // Transoms, shadowed vestibule and timber slats seen past the second set of doors.
  const edge = s - 2.65, far = s + 2.65;
  strip(metal, w, C.dark, edge, far, g + 0.025, -3.1, -0.1);
  face(metal, w, C.floor, edge, far, top + 1.55, top + 1.98, -2.75);
  face(metal, w, C.trim, edge, far, top + 1.51, top + 1.61, -2.72);
  face(metal, w, C.seal, edge, far, top + 1.14, top + 1.28, -2.72);
  for (let i = -3; i <= 3; i++) {
    const x = s + i * 0.68;
    face(metal, w, C.seal, x - 0.025, x + 0.025, top, h, -2.68);
    if (Math.abs(i) >= 2) face(metal, w, C.zinc, x - 0.025, x + 0.025, g, top, -3.1);
  }
  if (QUALITY.level >= 2) {
    for (let i = -10; i <= 10; i++) {
      const x = s + i * 0.087;
      face(metal, w, C.oak, x, x + 0.044, g + 0.19, g + 1.06, -3.13);
    }
    for (const x of [-1.76, 1.76]) strip(lamps, w, C.light, s + x - 0.085, s + x + 0.085, top + 1.1, -2.6, -2.15, DOWN);
  }
  face(glass, w, blues[3], left, right, top, h, 0);
  face(glass, w, C.lobby, left, right, -0.35, top, 0);
  for (const x of [-1.88, -0.91, 0.91, 1.88]) fin(metal, w, s + x, g, h, 0.041, 0.035);
  for (const y of [g, top, top + 1.87]) face(metal, w, C.trim, left, right, y, y + 0.041, 0.038);
  for (const x of [-0.91, 0, 0.91]) bar(metal, w, C.white, s + x - 0.062, s + x + 0.062, g, top, 0.01, 0.097);
  for (const y of [g, top - 0.14]) bar(metal, w, C.white, s - 0.97, s + 0.97, y, y + 0.14, 0.05, 0.105);
  for (const x of [-0.145, 0.145]) bar(metal, w, C.zinc, s + x - 0.019, s + x + 0.019, g + 0.72, g + 1.41, 0.105, 0.183);
  bar(metal, w, C.trim, s + 1.78, s + 1.98, g, top, 0.04, 0.105);
  face(metal, w, C.seal, s + 1.81, s + 1.95, g + 0.16, g + 1.04, 0.11);
  if (QUALITY.level >= 2) {
    for (const y of [g + 0.92, g + 1.22]) for (let i = -53; i <= 53; i++) {
      const x = s + i * 0.047;
      face(metal, w, C.trim, x - 0.009, x + 0.009, y, y + 0.018, 0.021);
    }
  }
  return light;
}

// Two address plates above the outer doors, drawn locally at the current art scale.
function address({ front: w, entry, sill }, group, M) {
  const { cv, g } = artCanvas(512, 96);
  g.fillStyle = '#121b28';
  g.fillRect(0, 0, 240, 96);
  g.fillRect(268, 0, 244, 96);
  g.fillStyle = 'white';
  g.textBaseline = 'middle';
  g.font = 'bold 86px Arial, sans-serif';
  g.fillText('6088', 20, 53);
  g.font = 'bold 38px Arial, sans-serif';
  g.fillText('University', 283, 29);
  g.fillText('Boulevard', 283, 71);
  const map = uploadOnce(new THREE.CanvasTexture(cv));
  map.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.09, 0.204), M('#ffffff', { map, alphaTest: 0.4 }));
  sign.position.set(...w.P(entry, sill + 2.65, 0.118));
  sign.rotation.y = w.ry;
  group.add(sign);
}

export function addShrum(plan, { group, M }) {
  const metal = new Acc({ ...TRIM_ATTRS, aSkin: 1 }), glass = new Acc(TRIM_ATTRS), lamps = new Acc(TRIM_ATTRS);
  const lit = new Acc(TRIM_ATTRS);
  const step = (plan.eave - CANOPY) / 4;
  const floors = [-0.35, CANOPY, CANOPY + step, CANOPY + 2 * step, CANOPY + 3 * step, plan.eave];
  roof(plan, metal);
  returns(plan, metal, glass, floors);
  labs(plan, metal, glass, lamps, lit, floors);
  const studioLight = lobby(plan, metal, glass, lamps, lit, CANOPY, group);
  canopy(plan, metal, glass, CANOPY);
  address(plan, group, M);
  const panes = withGlass(M('#ffffff', {
    vertexColors: true, roughness: 0.28, transparent: true, opacity: 0.43, emissive: '#6ca4e4', emissiveIntensity: 0.35,
    side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false,
  }), 0.78);
  const inside = M('#ffffff', { vertexColors: true, emissive: '#ffdca6', emissiveIntensity: 0 });
  const lights = M('#ffffff', { vertexColors: true, emissive: '#ffd697', emissiveIntensity: 1.7 });
  for (const [batch, material] of [[metal, skinnedMaterial()], [glass, panes], [lamps, lights], [lit, inside]]) {
    const mesh = new THREE.Mesh(geometryFrom(batch.spec, [batch.arrays()]), material);
    mesh.castShadow = mesh.receiveShadow = batch === metal;
    group.add(mesh);
  }
  return {
    setGlow(v) {
      studioLight.setRGB(1.08, 0.93 - v * 0.12, 0.79 - v * 0.27);
      lights.emissiveIntensity = 1.7 + v * 1.4;
      inside.emissiveIntensity = 0.46 * v;
      panes.emissiveIntensity = 0.35 * (1 - v);
    },
  };
}
