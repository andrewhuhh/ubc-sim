import * as THREE from 'three';
import { dismissable, autoclose } from '../../ui/ui.js';
import { heightAt } from '../../world/terrain.js';
import { pointInRing } from '../../world/physics.js';
import { isClear } from '../../world/clear.js';
import { colliders, ARCH, POST, RIM, BRUSH } from '../../world/colliders.js';
import { tag } from '../../world/props.js';
import { bake } from '../../world/furniture.js';
import { paintMaterial, readable } from '../../render/paint.js';
import { bindings as K } from '../../core/bindings.js';
import { PRODUCE } from './farmproduce.js';
import { add as stash, pack } from '../../economy/inventory.js';
import { saves } from '../../net/saves.js';
import { gameNow } from '../../net/clock.js';

const NEAR = 22, NEAR_LOW = 1300, NEAR_TALL = 500, RIPE = 36, CHICKENS = 14, BASKET = 10, ACTIVE = 260, DETAIL = 1100;
const UP = [0, 1, 0];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const IN_SEASON = [
  'Kale, leeks, cabbage, winter squash, beets, carrots, potatoes and storage apples',
  'Kale, leeks, Brussels sprouts, winter squash, carrots, parsnips and storage apples',
  'Overwintered kale and leeks, purple sprouting broccoli, rhubarb starting, stored roots',
  'Rhubarb, asparagus, spinach, radishes, salad greens and spring herbs',
  'Asparagus, rhubarb, spinach, peas, radishes, salad greens and herbs',
  'Strawberries, peas, lettuce, garlic scapes, radishes, herbs and cut flowers',
  'Blueberries, raspberries, beans, zucchini, early tomatoes, garlic and cut flowers',
  'Blueberries, tomatoes, corn, beans, peppers, cucumbers, early apples and flowers',
  'Apples, winter squash, tomatoes, peppers, beets, carrots, potatoes and corn',
  'Pumpkins, winter squash, apples, pears, kale, beets, leeks and garlic',
  'Kale, cabbage, leeks, winter squash, beets, carrots, potatoes and storage apples',
  'Kale, leeks, Brussels sprouts, winter squash, root vegetables and storage apples',
];

const CROPS = {
  brassica: { leaf: '#3f6f4a', soil: '#5a4331', spacing: 1.1, w: 0.62, h: 0.5, shape: 'low', grow: [0.55, 0.5, 0.45, 0.4, 0.5, 0.7, 0.85, 0.95, 1, 1, 0.9, 0.7], ripe: [1, 2, 6, 7, 8, 9, 10, 11, 12], pick: PRODUCE.brassica },
  allium: { leaf: '#6f9a5a', soil: '#5c4633', spacing: 0.9, w: 0.35, h: 0.45, shape: 'tall', grow: [0.35, 0.35, 0.45, 0.6, 0.8, 0.9, 0.9, 0.7, 0.55, 0.45, 0.4, 0.35], ripe: [7, 8, 9, 10, 11, 12], pick: PRODUCE.allium },
  nightshade: { leaf: '#3e6a35', soil: '#5b4532', spacing: 1.3, w: 0.6, h: 0.9, shape: 'tall', grow: [0.05, 0.05, 0.05, 0.15, 0.4, 0.8, 1, 1, 0.9, 0.5, 0.15, 0.05], ripe: [7, 8, 9, 10], pick: PRODUCE.nightshade },
  squash: { leaf: '#557d36', soil: '#5e4833', spacing: 1.9, w: 1.2, h: 0.4, shape: 'low', grow: [0, 0, 0, 0, 0.2, 0.6, 0.9, 1, 1, 0.75, 0.4, 0.06], ripe: [8, 9, 10, 11], pick: PRODUCE.squash },
  strawberry: { leaf: '#3f7a3c', soil: '#9a8150', spacing: 1.0, w: 0.5, h: 0.25, shape: 'low', grow: [0.3, 0.3, 0.4, 0.6, 0.85, 1, 0.9, 0.8, 0.7, 0.55, 0.4, 0.3], ripe: [6, 7, 8, 9], pick: PRODUCE.strawberry },
  goosefoot: { leaf: '#6c6a34', soil: '#5a4433', spacing: 0.8, w: 0.4, h: 0.7, shape: 'tall', grow: [0, 0, 0, 0.1, 0.4, 0.7, 0.95, 1, 0.95, 0.7, 0.4, 0.1], ripe: [7, 8, 9, 10, 11], pick: PRODUCE.goosefoot },
  beans: { leaf: '#4d7a36', soil: '#5c4532', spacing: 1.5, w: 0.4, h: 1.7, shape: 'tall', grow: [0, 0, 0, 0, 0.2, 0.6, 0.9, 1, 0.9, 0.6, 0.2, 0], ripe: [7, 8, 9], pick: PRODUCE.beans },
  miscanthus: { leaf: '#9a9a5c', soil: '#6a553c', spacing: 1.2, w: 0.8, h: 2.2, shape: 'tall', grow: [0.7, 0.6, 0.5, 0.5, 0.6, 0.8, 1, 1, 1, 0.95, 0.85, 0.75], ripe: [] },
  cover: { leaf: '#5f8f43', soil: '#5d4a36', spacing: 0.35, w: 0.3, h: 0, shape: null, grow: [0.85, 0.85, 0.9, 1, 1, 0.9, 0.8, 0.7, 0.75, 0.85, 0.9, 0.85], ripe: [] },
  flowers: { leaf: '#56803f', soil: '#5e4733', spacing: 1.1, w: 0.6, h: 0.6, shape: 'low', blooms: ['#e2577a', '#f2c230', '#9a5fc8', '#f08a3a', '#f4f0e6'], grow: [0.15, 0.15, 0.3, 0.5, 0.8, 1, 1, 1, 0.85, 0.55, 0.3, 0.2], ripe: [6, 7, 8, 9], pick: PRODUCE.flowers },
  mixed: { leaf: '#4f8040', soil: '#5a4432', spacing: 0.9, w: 0.45, h: 0.35, shape: 'low', grow: [0.35, 0.35, 0.45, 0.65, 0.85, 1, 1, 0.95, 0.9, 0.75, 0.55, 0.4], ripe: [5, 6, 7, 8, 9, 10, 11], pick: PRODUCE.mixed },
};

const C = Object.fromEntries(Object.entries({
  barn: '#a8392a', trim: '#f1ece2', roof: '#3d4146', stone: '#8a877f', wood: '#8a6440', plank: '#a77d52', dark: '#3a2b1f', white: '#efe9dc', green: '#4d6b3a',
  tyre: '#1f2022', deere: '#367c2b', yellow: '#e8c22c', black: '#232527', metal: '#8f979c', steel: '#b8bec2', canvas1: '#0055b7', canvas2: '#f2f0ea', canvas3: '#f2a900',
  compost: '#3d2a1c', straw: '#c9ab62', hive1: '#f4f0e2', hive2: '#e9d27a', hive3: '#a9c6d8', post: '#7a5a3a', rib: '#a3abaf', board: '#6b4b2e', red: '#c8102e', soilDark: '#4a3526',
}).map(([k, v]) => [k, new THREE.Color(v)]));

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1);
const at = (x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 6) => new THREE.CylinderGeometry(rt, rb, h, seg);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash = (a, b = 0) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
};
const mean = (p) => {
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; }
  return [x / (p.length / 2), z / (p.length / 2)];
};
const monthNow = () => gameNow().month;

function obb(p) {
  const n = p.length / 2;
  let best = 0, ux = 1, uz = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], l = Math.hypot(dx, dz);
    if (l > best) { best = l; ux = dx / l; uz = dz / l; }
  }
  const vx = -uz, vz = ux;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const u = p[i * 2] * ux + p[i * 2 + 1] * uz, v = p[i * 2] * vx + p[i * 2 + 1] * vz;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  return { cx: ux * cu + vx * cv, cz: uz * cu + vz * cv, ux, uz, vx, vz, hl: (u1 - u0) / 2, hw: (v1 - v0) / 2, u0, u1, v0, v1 };
}

function spanAt(p, b, v) {
  let lo = Infinity, hi = -Infinity;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1];
    const va = ax * b.vx + az * b.vz, vb = bx * b.vx + bz * b.vz;
    if ((va - v) * (vb - v) > 0 || va === vb) continue;
    const t = (v - va) / (vb - va);
    const u = (ax + (bx - ax) * t) * b.ux + (az + (bz - az) * t) * b.uz;
    lo = Math.min(lo, u);
    hi = Math.max(hi, u);
  }
  return hi > lo ? [lo, hi] : null;
}

function classify(a) {
  const n = (a.n || '').toLowerCase();
  if (a.t === 'grass') return /flower/.test(n) ? 'flowers' : null;
  if (a.t !== 'farm') return null;
  if (/(^|\W)(n|s|l)hh$/.test(n)) return 'hoop';
  if (/^h\d$/.test(n)) return 'hedge';
  if (/chicken/.test(n)) return 'chickens';
  if (/orchard/.test(n)) return 'orchard';
  if (/blueberr/.test(n)) return 'blueberry';
  if (/hive|bee/.test(n)) return 'hives';
  if (/strawberr/.test(n)) return 'strawberry';
  if (/brassica/.test(n)) return 'brassica';
  if (/cucurbit/.test(n)) return 'squash';
  if (/nightshade/.test(n)) return 'nightshade';
  if (/allium|garlic/.test(n)) return 'allium';
  if (/goosefoot|beet/.test(n)) return 'goosefoot';
  if (/bean|maya/.test(n)) return 'beans';
  if (/miscanthus/.test(n)) return 'miscanthus';
  if (/cover crop/.test(n)) return 'cover';
  if (/herb|flower/.test(n)) return 'flowers';
  if (/practicum|research|arabidopsis/.test(n)) return 'mixed';
  return 'fallow';
}

export function prepareFarm(data) {
  const area = data.areas.find((a) => a.n === 'UBC Farm' && a.t === 'farm');
  if (!area) return null;
  const ring = area.p;
  const plan = { ring, plots: [], hoops: [], hedges: [], yards: [], hives: [], orchards: [], berries: [] };
  for (const a of data.areas) {
    if (a === area || a.p.length < 6) continue;
    const [cx, cz] = mean(a.p);
    if (!pointInRing(ring, cx, cz)) continue;
    const kind = classify(a);
    if (!kind) continue;
    const item = { p: a.p, name: a.n || '', kind, ...obb(a.p) };
    if (kind === 'hoop') plan.hoops.push(item);
    else if (kind === 'hedge') plan.hedges.push(item);
    else if (kind === 'chickens') plan.yards.push(item);
    else if (kind === 'hives') plan.hives.push(item);
    else if (kind === 'orchard') plan.orchards.push(item);
    else if (kind === 'blueberry') plan.berries.push(item);
    else plan.plots.push(item);
    if (kind !== 'chickens' && kind !== 'hives' && kind !== 'orchard') a.t = 'dirt';
  }
  data.buildings = data.buildings.filter((b) => {
    if (b.k !== 'greenhouse' || !/hoop|greenhouse/i.test(b.n || '')) return true;
    const [cx, cz] = mean(b.p);
    if (!pointInRing(ring, cx, cz)) return true;
    plan.hoops.push({ p: b.p, name: b.n, kind: 'hoop', glass: !/hoop/i.test(b.n), ...obb(b.p) });
    return false;
  });
  for (const h of plan.hoops) plan.plots.push({ ...h, kind: 'mixed', hoop: true });
  const xs = ring.filter((_, i) => i % 2 === 0), zs = ring.filter((_, i) => i % 2 === 1);
  plan.box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
  const spot = (name, s, dz) => { const [x, z] = local(s, 0, dz); return { name, x, z, kind: 'farm' }; };
  plan.places = [spot('UBC Farm', SITES.market, 6), spot('UBC Farm Market', SITES.market, 6), spot('UBC Farm Barn', SITES.barn, 11), spot('UBC Farm Entrance', SITES.sign, 3)];
  for (const h of plan.hoops) if (h.name) plan.places.push({ name: h.name, x: h.cx, z: h.cz, kind: 'farm' });
  return plan;
}

function barn() {
  const W = 10, L = 16, H = 4.2, parts = [];
  const door = new THREE.Color('#7e271e');
  parts.push([box(W + 0.3, 0.5, L + 0.3), at(0, 0.15, 0), C.stone]);
  parts.push([box(W, H, L), at(0, H / 2 + 0.3, 0), C.barn]);
  const prof = [[-W / 2 - 0.35, H + 0.25], [-W * 0.3, H + 2.4], [0, H + 3.3], [W * 0.3, H + 2.4], [W / 2 + 0.35, H + 0.25]];
  for (let i = 0; i < 4; i++) {
    const [x0, y0] = prof[i], [x1, y1] = prof[i + 1], len = Math.hypot(x1 - x0, y1 - y0);
    parts.push([box(len + 0.14, 0.16, L + 0.7), at((x0 + x1) / 2, (y0 + y1) / 2, 0, 0, 0, Math.atan2(y1 - y0, x1 - x0)), C.roof]);
  }
  const gable = new THREE.Shape([[-W / 2, H + 0.3], [-W * 0.3 + 0.1, H + 2.3], [0, H + 3.15], [W * 0.3 - 0.1, H + 2.3], [W / 2, H + 0.3]].map(([x, y]) => new THREE.Vector2(x, y)));
  for (const s of [1, -1]) {
    const z = s * (L / 2 + 0.005), ry = s > 0 ? 0 : Math.PI;
    parts.push([new THREE.ShapeGeometry(gable), at(0, 0, z, ry), C.barn]);
    parts.push([box(3.6, 3.5, 0.12), at(0, 2.05, s * (L / 2 + 0.05)), door]);
    for (const a of [Math.PI / 4, -Math.PI / 4]) parts.push([box(4.7, 0.16, 0.06), at(0, 2.05, s * (L / 2 + 0.13), 0, 0, a), C.trim]);
    parts.push([box(3.9, 0.18, 0.08), at(0, 3.85, s * (L / 2 + 0.12)), C.trim]);
    for (const x of [-1.9, 1.9]) parts.push([box(0.18, 3.6, 0.08), at(x, 2.05, s * (L / 2 + 0.12)), C.trim]);
    parts.push([box(1.6, 1.3, 0.1), at(0, H + 1.4, s * (L / 2 + 0.06)), door]);
    parts.push([box(1.8, 1.5, 0.06), at(0, H + 1.4, s * (L / 2 + 0.03)), C.trim]);
  }
  for (const s of [1, -1]) for (const z of [-5, 0, 5]) {
    parts.push([box(0.06, 1.1, 1.3), at(s * (W / 2 + 0.03), 2.6, z), C.trim]);
    parts.push([box(0.08, 0.9, 1.1), at(s * (W / 2 + 0.05), 2.6, z), C.dark]);
  }
  return parts;
}

function coop() {
  const parts = [[box(3.2, 0.12, 2.2), at(0, 0.55, 0), C.dark], [box(3, 1.3, 2), at(0, 1.26, 0), C.white]];
  for (const s of [1, -1]) {
    parts.push([box(3.4, 0.08, 1.3), at(0, 2.08 - 0.05, s * 0.55, 0, s * 0.38), C.green]);
    parts.push([cyl(0.32, 0.32, 0.14, 10), at(1.1, 0.32, s * 1.17, 0, Math.PI / 2), C.tyre]);
    parts.push([cyl(0.32, 0.32, 0.14, 10), at(-1.1, 0.32, s * 1.17, 0, Math.PI / 2), C.tyre]);
  }
  parts.push([box(0.55, 0.6, 0.06), at(0.9, 1.1, 1.02), C.dark]);
  parts.push([box(0.5, 0.04, 1.3), at(0.9, 0.3, 1.55, 0, -0.45), C.plank]);
  parts.push([box(0.12, 0.12, 1.4), at(-1.75, 0.55, 0, 0, 0, 0), C.metal]);
  return parts;
}

function compost() {
  const parts = [[box(8, 1.1, 0.12), at(0, 0.55, -1.1), C.plank]];
  for (const x of [-3.95, -1.3, 1.3, 3.95]) parts.push([box(0.12, 1.1, 2.2), at(x, 0.55, 0), C.plank]);
  for (const y of [0.3, 0.65, 1.0]) parts.push([box(8.02, 0.04, 0.13), at(0, y, -1.1), C.dark]);
  const piles = [[-2.62, 0.95, C.compost], [0, 0.7, C.compost], [2.62, 0.55, C.straw]];
  for (const [x, h, c] of piles) parts.push([new THREE.DodecahedronGeometry(1, 0), at(x, h * 0.35, -0.1, 0.4, 0, 0, 1.15, h, 0.95), c]);
  return parts;
}

function tent(color) {
  const parts = [];
  for (const [x, z] of [[1.45, 1.45], [-1.45, 1.45], [1.45, -1.45], [-1.45, -1.45]]) parts.push([cyl(0.035, 0.035, 2.4, 5), at(x, 1.2, z), C.steel]);
  parts.push([new THREE.ConeGeometry(2.12, 0.75, 4, 1), at(0, 2.78, 0, Math.PI / 4), color]);
  for (const [x, z, w, d] of [[0, 1.5, 3.0, 0.03], [0, -1.5, 3.0, 0.03], [1.5, 0, 0.03, 3.0], [-1.5, 0, 0.03, 3.0]]) parts.push([box(w, 0.26, d), at(x, 2.28, z), color]);
  parts.push([box(2.6, 0.06, 0.9), at(0, 0.8, 0.45), C.canvas2]);
  parts.push([box(2.62, 0.5, 0.02), at(0, 0.55, 0.9), C.canvas1]);
  for (const [x, z] of [[1.2, 0.05], [-1.2, 0.05], [1.2, 0.85], [-1.2, 0.85]]) parts.push([box(0.05, 0.78, 0.05), at(x, 0.39, z), C.metal]);
  return parts;
}

function produceCrate(parts, x, y, z, color, ry = 0) {
  parts.push([box(0.55, 0.28, 0.4), at(x, y + 0.14, z, ry), C.plank]);
  parts.push([box(0.56, 0.03, 0.41), at(x, y + 0.08, z, ry), C.dark]);
  parts.push([new THREE.DodecahedronGeometry(0.25, 0), at(x, y + 0.27, z, ry, 0, 0, 1, 0.32, 0.72), color]);
}

function market() {
  const parts = [], colors = [C.canvas1, C.canvas2, C.canvas3];
  const fills = ['#d8392b', '#e2782a', '#3f6f4a', '#8c1f3c', '#e8c64a', '#6a9a3a', '#c8302a', '#efe6d6', '#d9a33a'].map((c) => new THREE.Color(c));
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 3.4;
    for (const [m] of [[tent(colors[i])]]) for (const [g, mm, c] of m) parts.push([g, new THREE.Matrix4().makeTranslation(x, 0, 0).multiply(mm), c]);
    for (let k = 0; k < 3; k++) produceCrate(parts, x + (k - 1) * 0.8, 0.83, 0.45, fills[(i * 3 + k) % fills.length]);
  }
  for (let k = 0; k < 5; k++) produceCrate(parts, -5.6 + (k % 2) * 0.6, 0.3 * Math.floor(k / 2), -0.6 + (k % 2) * 0.1, fills[(k + 4) % fills.length], 0.2);
  parts.push([box(0.7, 0.9, 0.04), at(5.6, 0.62, 1.2, 0.3, -0.18), C.dark]);
  parts.push([box(0.7, 0.9, 0.04), at(5.6, 0.62, 0.9, 0.3, 0.18), C.dark]);
  return parts;
}

function tractor() {
  const parts = [];
  parts.push([box(0.9, 0.75, 2.0), at(0, 1.05, 0.55), C.deere]);
  parts.push([box(0.86, 0.66, 0.06), at(0, 1.0, 1.56), C.black]);
  parts.push([box(0.7, 0.45, 1.2), at(0, 0.62, 0.45), C.black]);
  parts.push([box(1.7, 0.12, 1.2), at(0, 0.98, -0.7), C.black]);
  parts.push([box(0.5, 0.12, 0.45), at(0, 1.38, -0.8), C.yellow]);
  parts.push([box(0.5, 0.5, 0.08), at(0, 1.62, -1.02), C.yellow]);
  parts.push([cyl(0.025, 0.025, 0.7, 4), at(0, 1.55, -0.3, 0, -0.5), C.black]);
  parts.push([cyl(0.18, 0.18, 0.04, 10), at(0, 1.84, -0.15, 0, -0.5), C.black]);
  for (const s of [1, -1]) {
    parts.push([box(0.08, 1.5, 0.08), at(s * 0.72, 1.75, -1.2), C.black]);
    parts.push([cyl(0.78, 0.78, 0.45, 12), at(s * 0.98, 0.78, -0.75, 0, 0, Math.PI / 2), C.tyre]);
    parts.push([cyl(0.36, 0.36, 0.47, 10), at(s * 0.98, 0.78, -0.75, 0, 0, Math.PI / 2), C.yellow]);
    parts.push([box(0.52, 0.06, 1.1), at(s * 0.98, 1.62, -0.75), C.deere]);
    parts.push([cyl(0.42, 0.42, 0.28, 10), at(s * 0.74, 0.42, 1.2, 0, 0, Math.PI / 2), C.tyre]);
    parts.push([cyl(0.2, 0.2, 0.3, 8), at(s * 0.74, 0.42, 1.2, 0, 0, Math.PI / 2), C.yellow]);
  }
  parts.push([box(1.52, 0.08, 0.08), at(0, 2.48, -1.2), C.black]);
  parts.push([box(1.7, 0.06, 1.3), at(0, 2.54, -0.75), C.deere]);
  parts.push([cyl(0.05, 0.05, 0.9, 5), at(0.3, 1.75, 1.15), C.black]);
  return parts;
}

function wheelbarrow(color) {
  const tray = box(0.62, 0.3, 0.86), p = tray.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { p.setX(i, p.getX(i) * 0.7); p.setZ(i, p.getZ(i) * 0.75); }
  tray.computeVertexNormals();
  const parts = [[tray, at(0, 0.56, 0.05), color], [box(0.54, 0.02, 0.78), at(0, 0.7, 0.05), C.soilDark]];
  parts.push([cyl(0.18, 0.18, 0.08, 10), at(0, 0.18, 0.58, 0, 0, Math.PI / 2), C.tyre]);
  for (const s of [1, -1]) {
    parts.push([box(0.04, 0.04, 1.35), at(s * 0.25, 0.48, -0.15, 0, -0.18), C.wood]);
    parts.push([box(0.04, 0.38, 0.04), at(s * 0.22, 0.19, -0.3), C.metal]);
  }
  return parts;
}

function hive(color) {
  return [[box(0.52, 0.12, 0.46), at(0, 0.06, 0), C.wood], [box(0.48, 0.26, 0.42), at(0, 0.25, 0), color], [box(0.48, 0.26, 0.42), at(0, 0.52, 0), color], [box(0.54, 0.06, 0.48), at(0, 0.68, 0), C.metal], [box(0.12, 0.02, 0.02), at(0, 0.14, 0.22), C.dark]];
}

function bales() {
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const row = i < 3 ? 0 : 1, k = i < 3 ? i : i - 3;
    if (row === 1 && k === 2) continue;
    parts.push([box(1.1, 0.48, 0.52), at((k - 1) * 1.14 + row * 0.55, 0.24 + row * 0.48, 0), C.straw]);
  }
  return parts;
}

function crateStack() {
  const parts = [], fills = ['#e2782a', '#2f5d3a', '#8c1f3c', '#d9a33a'].map((c) => new THREE.Color(c));
  for (let i = 0; i < 5; i++) produceCrate(parts, (i % 3) * 0.6 - 0.6, i < 3 ? 0 : 0.3, (i % 2) * 0.05, fills[i % 4], (i % 2) * 0.12);
  return parts;
}

function gate(w) {
  const parts = [];
  for (const s of [1, -1]) {
    parts.push([box(0.16, 2.5, 0.16), at(s * w / 2, 1.15, 0), C.metal]);
    const lw = w / 2 - 0.15, a = s * 1.25;
    const leaf = [[box(lw, 0.06, 0.06), at(lw / 2, 1.5, 0)], [box(lw, 0.06, 0.06), at(lw / 2, 0.25, 0)], [box(0.06, 1.3, 0.06), at(lw - 0.03, 0.88, 0)], [box(Math.hypot(lw, 1.25), 0.05, 0.05), at(lw / 2, 0.88, 0, 0, 0, Math.atan2(1.25, lw))]];
    const base = at(s * (w / 2 - 0.1), 0, 0, s > 0 ? Math.PI - a : -a);
    for (const [g, m] of leaf) parts.push([g, base.clone().multiply(m), C.steel]);
  }
  return parts;
}

function signFrame(w, h, y) {
  return [
    [box(0.12, y + h / 2, 0.12), at(-w / 2 + 0.2, (y + h / 2) / 2, -0.06), C.board],
    [box(0.12, y + h / 2, 0.12), at(w / 2 - 0.2, (y + h / 2) / 2, -0.06), C.board],
    [box(w + 0.12, h + 0.12, 0.06), at(0, y, -0.035), C.board],
  ];
}

function trunk() {
  return [[cyl(0.07, 0.12, 1.5, 5), at(0, 0.75, 0), C.wood], [cyl(0.03, 0.05, 0.9, 4), at(0.22, 1.5, 0, 0, 0, -0.7), C.wood], [cyl(0.03, 0.05, 0.9, 4), at(-0.18, 1.55, 0.1, 0.5, 0, 0.6), C.wood]];
}

const FENCE_POST = () => [[box(0.1, 2.45, 0.1), at(0, 1.1, 0), C.post]];

function blob(detail = 0, seed = 1) {
  const g = new THREE.IcosahedronGeometry(0.5, detail), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.86 + 0.28 * hash(Math.round(x * 97 + y * 31 + z * 13) + 1000, seed);
    p.setXYZ(i, x * k, y * k, z * k);
  }
  const out = g.index ? g.toNonIndexed() : g;
  out.computeVertexNormals();
  return out;
}

const white = (g) => {
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  return g;
};

function chickenGeometry() {
  return bake([
    [new THREE.IcosahedronGeometry(0.5, 0), at(0, 0.3, 0, 0, 0, 0, 0.27, 0.25, 0.36), C.white],
    [new THREE.ConeGeometry(0.1, 0.2, 4), at(0, 0.44, -0.17, 0, -0.7), C.white],
    [new THREE.IcosahedronGeometry(0.5, 0), at(0, 0.52, 0.16, 0, 0, 0, 0.14, 0.15, 0.14), C.white],
    [box(0.03, 0.07, 0.09), at(0, 0.61, 0.17), C.red],
    [new THREE.ConeGeometry(0.03, 0.08, 4), at(0, 0.5, 0.26, 0, Math.PI / 2), C.yellow],
    [box(0.025, 0.2, 0.025), at(0.06, 0.1, 0), C.yellow],
    [box(0.025, 0.2, 0.025), at(-0.06, 0.1, 0), C.yellow],
  ]);
}

function wireTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  g.strokeStyle = '#d3d8da';
  g.lineWidth = 4;
  for (let i = 0; i <= 4; i++) {
    g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, 128); g.stroke();
    g.beginPath(); g.moveTo(0, i * 32); g.lineTo(128, i * 32); g.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const NOISE_GLSL = [
  'float farmHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }',
  'float farmNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( farmHash( i ), farmHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( farmHash( i + vec2( 0.0, 1.0 ) ), farmHash( i + 1.0 ), f.x ), f.y ); }',
].join('\n');

function fieldMaterial(paint) {
  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), { ground: true });
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aRow;\nattribute vec4 aCrop;\nvarying vec4 vRow;\nvarying vec4 vCrop;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRow = aRow;\nvCrop = aCrop;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vRow;\nvarying vec4 vCrop;\n' + NOISE_GLSL)
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        '{',
        '  vec2 fw = vPaintPos.xz;',
        '  float fu = ( dot( fw, vRow.xy ) - vRow.w ) / vRow.z;',
        '  float fd = abs( fract( fu + 0.5 ) - 0.5 ) * vRow.z;',
        '  float n1 = farmNoise( fw * 1.3 ), n2 = farmNoise( fw * 5.0 + 7.0 );',
        '  float fh = vCrop.a * ( 0.7 + 0.6 * n1 );',
        '  float plant = 1.0 - smoothstep( fh - 0.07, fh + 0.05, fd );',
        '  vec3 soil = diffuseColor.rgb * ( 0.8 + 0.32 * n2 ) * ( 0.78 + 0.3 * smoothstep( 0.05, 0.45, fd ) );',
        '  vec3 leaf = vCrop.rgb * ( 0.7 + 0.55 * n2 );',
        '  diffuseColor.rgb = mix( soil, leaf, plant * step( 0.001, vCrop.a ) );',
        '}',
      ].join('\n'));
  };
  mat.customProgramCacheKey = () => 'farm-field';
  return mat;
}

function leafMaterial(paint) {
  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + NOISE_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.72 + 0.5 * farmNoise( vPaintPos.xz * 3.1 + vPaintPos.y * 4.3 );');
  };
  mat.customProgramCacheKey = () => 'farm-leaf';
  return mat;
}

function season(hex, month, kind) {
  const c = new THREE.Color(hex);
  const autumn = [0, 0, 0, 0, 0, 0, 0, 0, 0.15, 0.45, 0.6, 0.5][month];
  const winter = [0.45, 0.4, 0.2, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.35][month];
  if (kind === 'berry') return c.lerp(new THREE.Color('#b8432e'), autumn * 1.4 > 1 ? 1 : autumn * 1.4).lerp(new THREE.Color('#6b4a3a'), winter);
  if (kind === 'tree') return c.lerp(new THREE.Color('#c9a43a'), autumn).lerp(new THREE.Color('#7a6650'), winter * 0.8);
  if (kind === 'hedge') return c.lerp(new THREE.Color(['#b5652e', '#c9a43a', '#8f3a2a'][Math.floor(Math.random() * 3)]), autumn * Math.random()).lerp(new THREE.Color('#6a5a48'), winter * 0.6);
  return c.lerp(new THREE.Color('#8c8a4a'), autumn * 0.45).lerp(new THREE.Color('#77705a'), winter * 0.4);
}


const LANE = Math.atan2(98, 196);
const YAW = Math.atan2(-Math.sin(LANE), Math.cos(LANE));
const SITES = {
  market: { x: 522, z: 1106, ry: YAW + Math.PI },
  barn: { x: 562, z: 1128, ry: YAW + Math.PI },
  compost: { x: 395, z: 1092, ry: YAW + Math.PI },
  sign: { x: 527.6, z: 1043.3, ry: Math.atan2(0.45, -0.89) },
};
const local = (s, dx, dz) => [s.x + dx * Math.cos(s.ry) + dz * Math.sin(s.ry), s.z - dx * Math.sin(s.ry) + dz * Math.cos(s.ry)];
const yawOf = (ux, uz) => Math.atan2(-uz, ux);
const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);
const ATLAS = 1024;
const rect = (x, y, w, h) => [x / ATLAS, 1 - (y + h) / ATLAS, (x + w) / ATLAS, 1 - y / ATLAS];

function place(parts, list, x, z, ry, y = heightAt(x, z)) {
  const m = at(x, y, z, ry);
  for (const [g, mm, c] of list) parts.push([g, m.clone().multiply(mm), c]);
  return m;
}

function solid(s, cx, cz, hx, hz, h, f = ARCH, y = heightAt(s.x, s.z)) {
  const [x, z] = local(s, cx, cz);
  colliders.obb(x, z, Math.cos(s.ry), -Math.sin(s.ry), hx, hz, y - 0.4, y + h, f);
}

function vault(len, hw, H, n = 12) {
  const pos = [];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI, a1 = ((i + 1) / n) * Math.PI;
    const z0 = hw * Math.cos(a0), y0 = H * Math.sin(a0), z1 = hw * Math.cos(a1), y1 = H * Math.sin(a1);
    pos.push(-len / 2, y0, z0, len / 2, y0, z0, len / 2, y1, z1, -len / 2, y0, z0, len / 2, y1, z1, -len / 2, y1, z1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function arch(hw, H, n = 12) {
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(new THREE.Vector2(hw * Math.cos((i / n) * Math.PI), H * Math.sin((i / n) * Math.PI)));
  return new THREE.ShapeGeometry(new THREE.Shape(pts));
}

function drawAtlas(labels) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = ATLAS;
  const g = cv.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#1f3d2b';
  g.fillRect(0, 0, 1024, 256);
  g.strokeStyle = '#e9dfc5';
  g.lineWidth = 8;
  g.strokeRect(16, 16, 992, 224);
  g.fillStyle = '#f4eedc';
  g.font = 'bold 116px Georgia, serif';
  g.fillText('UBC FARM', 512, 100);
  g.font = '38px Georgia, serif';
  g.fillText('Centre for Sustainable Food Systems', 512, 196);
  g.fillStyle = '#2b2f2c';
  g.fillRect(0, 256, 512, 128);
  g.strokeStyle = '#8a6440';
  g.lineWidth = 10;
  g.strokeRect(5, 261, 502, 118);
  g.fillStyle = '#f4eedc';
  g.font = 'bold 56px Georgia, serif';
  g.fillText('Farm Market', 256, 302);
  g.font = 'italic 30px Georgia, serif';
  g.fillText('fresh from these fields', 256, 352);
  labels.forEach((t, i) => {
    const x = (i % 4) * 256, y = 384 + Math.floor(i / 4) * 64, [code, name] = t.includes(':') ? t.split(/:\s*/, 2) : ['', t];
    g.fillStyle = '#f2efe6';
    g.fillRect(x + 2, y + 2, 252, 60);
    g.fillStyle = '#23402c';
    g.font = 'bold 22px sans-serif';
    if (code) {
      g.fillText(code, x + 128, y + 18);
      g.font = '18px sans-serif';
      g.fillText(name.length > 26 ? name.slice(0, 25) + '.' : name, x + 128, y + 44);
    } else g.fillText(name, x + 128, y + 32);
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function signGeometry(list) {
  const pos = [], nor = [], uv = [], v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const s of list) {
    nm.getNormalMatrix(s.m);
    n.set(0, 0, 1).applyMatrix3(nm).normalize();
    const [u0, v0, u1, v1] = s.r, c = [[-s.w / 2, s.y - s.h / 2, u0, v0], [s.w / 2, s.y - s.h / 2, u1, v0], [s.w / 2, s.y + s.h / 2, u1, v1], [-s.w / 2, s.y + s.h / 2, u0, v1]];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      v.set(c[i][0], c[i][1], 0.006).applyMatrix4(s.m);
      pos.push(v.x, v.y, v.z);
      nor.push(n.x, n.y, n.z);
      uv.push(c[i][2], c[i][3]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

const load = () => saves.get('farm', { best: 0 });

export class Farm {
  constructor(ctx) {
    this.ctx = ctx;
    this.plan = ctx.plan;
    this.materials = [];
    this.basket = [];
    this.picked = new Set();
    this.shown = [];
    this.target = -1;
    this.atMarket = false;
    this.total = 0;
    this.cardUntil = 0;
    this.saved = load();
    saves.onReplace('farm', () => { this.saved = load(); });
    this.fx = this.fz = this.rx = this.rz = Infinity;
    this.t = 0;
    this.clucks = 2;
    if (!this.plan) return;
    this.month = monthNow();
    this.group = new THREE.Group();
    this.group.name = 'farm';
    ctx.scene.add(this.group);
    const props = [], leaves = [], film = [], wire = { p: [], n: [], u: [] }, signs = [];
    this.buildFields();
    this.buildSpots();
    for (const q of this.plan.hoops) this.house(q, props, film);
    this.buildYards(props, wire);
    this.buildPlantings(props, leaves);
    this.buildSites(props, signs);
    this.finish(props, leaves, film, wire, signs);
    this.buildDynamic();
    this.buildHud();
    this.bindInput();
  }

  buildFields() {
    const B = { p: [], n: [], c: [] }, rows = [], crops = [];
    const D = this.ctx.world.drape(B);
    const soil = new THREE.Color(), leaf = new THREE.Color();
    for (const q of this.plan.plots) {
      const def = CROPS[q.kind];
      soil.set(def ? def.soil : '#6e5640');
      const start = B.p.length / 3, pts = [];
      for (let i = 0; i < q.p.length; i += 2) pts.push(new THREE.Vector2(q.p[i], q.p[i + 1]));
      for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts, [])) D.tri([pts[i].x, 0.06, pts[i].y], [pts[j].x, 0.06, pts[j].y], [pts[k].x, 0.06, pts[k].y], UP, soil);
      const grow = def ? (q.hoop ? 1 : def.grow[this.month]) : 0;
      const half = def && grow > 0.04 ? def.w * 0.5 * Math.max(0.3, grow) : 0;
      if (def) leaf.copy(season(def.leaf, this.month, 'crop'));
      const spacing = def ? def.spacing : 1.4;
      for (let i = start; i < B.p.length / 3; i++) {
        rows.push(q.vx, q.vz, spacing, q.v0);
        crops.push(leaf.r, leaf.g, leaf.b, half);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(B.c, 3));
    g.setAttribute('aRow', new THREE.Float32BufferAttribute(rows, 4));
    g.setAttribute('aCrop', new THREE.Float32BufferAttribute(crops, 4));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, fieldMaterial(paintMaterial));
    mesh.receiveShadow = true;
    mesh.name = 'farm-fields';
    this.group.add(mesh);
    this.materials.push(mesh.material);
  }

  buildSpots() {
    const X = [], Z = [], Q = [], ripe = [], m1 = this.month + 1;
    this.plan.plots.forEach((q, qi) => {
      const def = CROPS[q.kind];
      q.s0 = q.s1 = X.length;
      if (!def?.shape) return;
      const grow = q.hoop ? 1 : def.grow[this.month];
      if (grow < 0.08) return;
      const step = def.w * 1.25 + 0.15, ripeNow = !!def.pick && (q.hoop || def.ripe.includes(m1));
      for (let v = q.v0 + def.spacing / 2; v < q.v1; v += def.spacing) {
        const span = spanAt(q.p, q, v);
        if (!span) continue;
        for (let u = span[0] + step * 0.6; u < span[1] - step * 0.4; u += step) {
          const k = X.length;
          X.push(q.ux * u + q.vx * v + (hash(k, 1) - 0.5) * 0.12);
          Z.push(q.uz * u + q.vz * v + (hash(k, 3) - 0.5) * 0.12);
          Q.push(qi);
          if (ripeNow && hash(k, 2) < 0.12) ripe.push(k);
        }
      }
      q.s1 = X.length;
    });
    this.sx = Float32Array.from(X);
    this.sz = Float32Array.from(Z);
    this.sq = Uint16Array.from(Q);
    this.ripe = Int32Array.from(ripe);
  }

  house(q, props, film) {
    const s = { x: q.cx, z: q.cz, ry: yawOf(q.ux, q.uz) }, y = heightAt(q.cx, q.cz) - 0.1;
    const len = q.hl * 2, hw = q.hw, parts = [], skin = [];
    if (q.glass) {
      const wall = 2.4, roof = 1.3, glass = new THREE.Color('#d7ebea');
      skin.push([box(len, wall, hw * 2), at(0, 0.2 + wall / 2, 0), glass]);
      const slope = Math.hypot(hw, roof), a = Math.atan2(roof, hw);
      for (const sd of [1, -1]) {
        skin.push([box(len, 0.04, slope), at(0, 0.2 + wall + roof / 2, sd * hw / 2, 0, sd * a), glass]);
        skin.push([new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-hw, 0), new THREE.Vector2(hw, 0), new THREE.Vector2(0, roof)])), at(sd * len / 2, 0.2 + wall, 0, Math.PI / 2), glass]);
      }
      for (let x = -len / 2; x <= len / 2 + 0.01; x += len / Math.max(1, Math.round(len / 1.6))) {
        for (const sd of [1, -1]) parts.push([box(0.06, wall, 0.06), at(x, 0.2 + wall / 2, sd * hw), C.white]);
        parts.push([box(0.05, 0.05, hw * 2), at(x, 0.2 + wall, 0), C.white]);
      }
      parts.push([box(len, 0.08, 0.08), at(0, 0.2 + wall + roof, 0), C.white]);
      parts.push([box(len + 0.1, 0.25, hw * 2 + 0.1), at(0, 0.1, 0), C.stone]);
    } else {
      const H = Math.min(3.6, 1.5 + hw * 0.45), skinC = new THREE.Color('#eef3ee'), n = 8;
      skin.push([vault(len, hw, H), at(0, 0.3, 0), skinC]);
      for (const sd of [1, -1]) skin.push([arch(hw, H), at(sd * len / 2, 0.3, 0, Math.PI / 2), skinC]);
      const ribs = Math.max(2, Math.round(len / 1.8));
      for (let r = 0; r <= ribs; r++) {
        const x = -len / 2 + (r / ribs) * len;
        for (let i = 0; i < n; i++) {
          const a0 = (i / n) * Math.PI, a1 = ((i + 1) / n) * Math.PI;
          const z0 = hw * Math.cos(a0), y0 = H * Math.sin(a0), z1 = hw * Math.cos(a1), y1 = H * Math.sin(a1);
          parts.push([box(0.05, 0.05, Math.hypot(z1 - z0, y1 - y0) + 0.02), at(x, 0.3 + (y0 + y1) / 2, (z0 + z1) / 2, 0, Math.atan2(-(y1 - y0), z1 - z0)), C.rib]);
        }
      }
      for (const sd of [1, -1]) {
        parts.push([box(len, 0.3, 0.06), at(0, 0.15, sd * hw), C.plank]);
        parts.push([box(0.08, 2.1, 0.08), at(sd * len / 2, 1.05, 0.8), C.plank]);
        parts.push([box(0.08, 2.1, 0.08), at(sd * len / 2, 1.05, -0.8), C.plank]);
        parts.push([box(0.08, 0.08, 1.7), at(sd * len / 2, 2.1, 0), C.plank]);
      }
      parts.push([box(len, 0.05, 0.05), at(0, 0.3 + H - 0.03, 0), C.rib]);
      solid(s, 0, 0, q.hl, hw * 0.55, H + 0.3, RIM, y);
    }
    for (const sd of [1, -1]) {
      solid(s, 0, sd * hw, q.hl, 0.08, 1.8, POST, y);
      const e = (hw - 0.85) / 2;
      if (e > 0.05) for (const sz of [1, -1]) solid(s, sd * q.hl, sz * (0.85 + e), 0.08, e, 1.8, POST, y);
    }
    place(props, parts, s.x, s.z, s.ry, y);
    place(film, skin, s.x, s.z, s.ry, y);
  }

  buildYards(props, wire) {
    this.flock = [];
    for (const yard of this.plan.yards) {
      const p = yard.p, n = p.length / 2;
      let gi = 0, best = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, l = Math.hypot(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1]);
        if (l > best) { best = l; gi = i; }
      }
      let run = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1];
        const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
        const spans = i === gi ? [[0, L / 2 - 1.6], [L / 2 + 1.6, L]] : [[0, L]];
        if (i === gi) {
          const gx = ax + ux * L / 2, gz = az + uz * L / 2;
          place(props, gate(3.2), gx, gz, yawOf(ux, uz));
        }
        for (const [t0, t1] of spans) {
          const k = Math.max(1, Math.ceil((t1 - t0) / 3));
          for (let s = 0; s < k; s++) {
            const a = t0 + ((t1 - t0) * s) / k, b = t0 + ((t1 - t0) * (s + 1)) / k;
            const x0 = ax + ux * a, z0 = az + uz * a, x1 = ax + ux * b, z1 = az + uz * b, y0 = heightAt(x0, z0), y1 = heightAt(x1, z1);
            this.fencePanel(wire, (x0 + x1) / 2, (z0 + z1) / 2, Math.min(y0, y1), ux, uz, (b - a) / 2);
            place(props, FENCE_POST(), x0, z0, 0, y0);
            if (s === k - 1) place(props, FENCE_POST(), x1, z1, 0, y1);
            const c = [[x0, y0 + 0.05, z0, run + a, 0.05], [x1, y1 + 0.05, z1, run + b, 0.05], [x1, y1 + 2.2, z1, run + b, 2.2], [x0, y0 + 2.2, z0, run + a, 2.2]];
            for (const v of [0, 1, 2, 0, 2, 3]) {
              wire.p.push(c[v][0], c[v][1], c[v][2]);
              wire.n.push(-uz, 0, ux);
              wire.u.push(c[v][3], c[v][4]);
            }
          }
        }
        run += L;
      }
      const s = { x: yard.cx, z: yard.cz, ry: yawOf(yard.ux, yard.uz) };
      place(props, coop(), s.x, s.z, s.ry);
      solid(s, 0, 0, 1.7, 1.2, 2.1);
      const count = Math.round(CHICKENS / this.plan.yards.length);
      for (let i = 0; i < count; i++) {
        const [x, z] = this.inside(yard, i);
        this.flock.push({ yard, x, z, h: hash(i, 9) * 6.28, tx: x, tz: z, wait: hash(i, 11) * 3, peck: 0 });
      }
    }
  }

  /** One fence panel between two posts: its own collider, knocked flat by a vehicle (world/propdata.js) and its wire quad hidden meanwhile. */
  fencePanel(wire, x, z, y, ux, uz, hl) {
    const v0 = wire.p.length / 3, m = new THREE.Matrix4().makeTranslation(x, y, z);
    const shape = colliders.obb(x, z, ux, uz, hl, 0.06, y - 0.5, y + 2.2, POST);
    const geo = () => {
      const g = new THREE.BufferGeometry(), p = this.fenceSrc.slice(v0 * 3, v0 * 3 + 18);
      for (let i = 0; i < 18; i += 3) { p[i] -= x; p[i + 1] -= y; p[i + 2] -= z; }
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(wire.n.slice(v0 * 3, v0 * 3 + 18), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(wire.u.slice(v0 * 2, v0 * 2 + 12), 2));
      return g;
    };
    const set = (on) => {
      const a = this.fenceGeo.attributes.position;
      for (let i = 0; i < 6; i++) a.setXYZ(v0 + i, ...(on ? this.fenceSrc.slice((v0 + i) * 3, (v0 + i) * 3 + 3) : [x, y - 50, z]));
      a.needsUpdate = true;
    };
    tag([shape], 'fence', { x, y, z, h: 2.2, m, axis: [ux, uz], rest: Math.PI / 2 - 0.04, model: 'fence:' + v0, make: () => new THREE.Mesh(geo(), this.fenceMat), hide: () => set(false), show: () => set(true) });
  }

  inside(q, seed) {
    for (let k = 0; k < 30; k++) {
      const u = q.u0 + 1.5 + (q.u1 - q.u0 - 3) * hash(seed * 31 + k, 5), v = q.v0 + 1.5 + (q.v1 - q.v0 - 3) * hash(seed * 17 + k, 6);
      const x = q.ux * u + q.vx * v, z = q.uz * u + q.vz * v;
      if (pointInRing(q.p, x, z) && Math.hypot(x - q.cx, z - q.cz) > 2.4) return [x, z];
    }
    return [q.cx + q.vx * 3, q.cz + q.vz * 3];
  }

  buildPlantings(props, leaves) {
    const mo = this.month, fruit = mo >= 7 && mo <= 9, apple = new THREE.Color('#c8302a');
    const leaf = (x, y, z, sx, sy, sz, c, seed, detail = 0) => leaves.push([blob(detail, seed), at(x, y, z, seed, 0, 0, sx, sy, sz), c]);
    for (const q of this.plan.orchards) {
      for (let v = q.v0 + 2.2; v < q.v1 - 1.5; v += 4.6) {
        const span = spanAt(q.p, q, v);
        if (!span) continue;
        for (let u = span[0] + 2; u < span[1] - 1.5; u += 4.2) {
          const x = q.ux * u + q.vx * v, z = q.uz * u + q.vz * v, y = heightAt(x, z), k = Math.round(x * 7 + z * 13);
          if (!isClear(x, z, 0.5)) continue;
          place(props, trunk(), x, z, hash(k, 1) * 6.28, y);
          tag([colliders.cyl(x, z, 0.16, y - 0.3, y + 1.6, POST)], 'tree');
          const c = season('#4f7a37', mo, 'tree');
          const a = hash(k, 2) * 6.28;
          leaf(x, y + 2.15, z, 2.5 + hash(k, 3) * 0.5, 1.9, 2.5 + hash(k, 4) * 0.5, c, k, 1);
          leaf(x + Math.cos(a) * 0.5, y + 2.7, z + Math.sin(a) * 0.5, 1.6, 1.3, 1.6, c.clone().multiplyScalar(1.08), k + 1);
          if (fruit) for (let b = 0; b < 7; b++) {
            const a = hash(k, b + 20) * 6.28, r = 1.0 + 0.2 * hash(k, b + 30);
            props.push([new THREE.IcosahedronGeometry(0.07, 0), at(x + Math.cos(a) * r, y + 1.6 + hash(k, b + 40) * 0.9, z + Math.sin(a) * r), apple]);
          }
        }
      }
    }
    for (const q of this.plan.berries) {
      const c = season('#3f6b3a', mo, 'berry');
      for (let v = q.v0 + 1.3; v < q.v1 - 0.6; v += 2.6) {
        const span = spanAt(q.p, q, v);
        if (!span) continue;
        for (let u = span[0] + 0.8; u < span[1] - 0.6; u += 1.3) {
          const x = q.ux * u + q.vx * v, z = q.uz * u + q.vz * v, k = Math.round(x * 11 + z * 7);
          if (!isClear(x, z, 0.5)) continue;
          leaf(x, heightAt(x, z) + 0.55, z, 1.1 + 0.3 * hash(k, 1), 1.15 + 0.3 * hash(k, 2), 1.1, c.clone().multiplyScalar(0.85 + 0.3 * hash(k, 3)), k);
        }
      }
    }
    for (const q of this.plan.hedges) {
      const v = (q.v0 + q.v1) / 2;
      for (let u = q.u0 + 0.5; u < q.u1; u += 1.05) {
        const x = q.ux * u + q.vx * v, z = q.uz * u + q.vz * v, y = heightAt(x, z), k = Math.round(x * 5 + z * 3);
        if (!isClear(x, z, 0.6)) continue;
        const c = season(['#4a6e35', '#56783a', '#3f6331'][Math.floor(hash(k, 1) * 3)], mo, 'hedge');
        leaf(x, y + 1.0, z, 1.7, 2.0 + hash(k, 2) * 0.6, 1.5, c, k);
        leaf(x + q.ux * 0.5, y + 2.0, z + q.uz * 0.5, 1.4, 1.5, 1.2, c, k + 1);
      }
      const ya = heightAt(q.ux * q.u0 + q.vx * v, q.uz * q.u0 + q.vz * v), yb = heightAt(q.ux * q.u1 + q.vx * v, q.uz * q.u1 + q.vz * v);
      tag([colliders.obb(q.cx, q.cz, q.ux, q.uz, q.hl, Math.max(q.hw, 0.6), Math.min(ya, yb) - 0.5, Math.max(ya, yb) + 2.4, BRUSH)], 'bush');
    }
    const hues = [C.hive1, C.hive2, C.hive3];
    for (const q of this.plan.hives) {
      const v = (q.v0 + q.v1) / 2, n = Math.max(2, Math.min(8, Math.floor((q.u1 - q.u0 - 1) / 1.3)));
      for (let i = 0; i < n; i++) {
        const u = q.u0 + 1 + i * 1.3, x = q.ux * u + q.vx * v, z = q.uz * u + q.vz * v, y = heightAt(x, z);
        if (!isClear(x, z, 0.4)) continue;
        place(props, hive(hues[i % 3]), x, z, yawOf(q.ux, q.uz) + (hash(i, 4) - 0.5) * 0.3, y);
        colliders.box(x, z, 0.3, 0.3, y - 0.3, y + 0.7);
      }
    }
  }

  buildSites(props, signs) {
    const S = SITES;
    place(props, barn(), S.barn.x, S.barn.z, S.barn.ry);
    solid(S.barn, 0, 0, 5.1, 8.1, 6.6);
    place(props, market(), S.market.x, S.market.z, S.market.ry);
    for (let i = 0; i < 3; i++) {
      solid(S.market, (i - 1) * 3.4, 0.45, 1.3, 0.45, 0.85);
      for (const [px, pz] of [[1.45, 1.45], [-1.45, 1.45], [1.45, -1.45], [-1.45, -1.45]]) {
        const [x, z] = local(S.market, (i - 1) * 3.4 + px, pz), y = heightAt(x, z);
        colliders.cyl(x, z, 0.06, y - 0.3, y + 2.4, POST);
      }
    }
    solid(S.market, -5.4, -0.4, 0.7, 0.5, 0.9);
    place(props, compost(), S.compost.x, S.compost.z, S.compost.ry);
    solid(S.compost, 0, -0.3, 4, 1.1, 1.1);
    const items = [
      [tractor(), S.barn, 8, -3, Math.PI / 2 + 0.3, 1.0, 1.6, 2.5],
      [bales(), S.barn, -7.5, 5, 0.4, 1.8, 0.4, 1.0],
      [crateStack(), S.market, 6.6, -1.2, 0.3, 1.0, 0.35, 0.6],
      [wheelbarrow(new THREE.Color('#2f6f9f')), S.compost, 5.2, 1.4, 0.9, 0.35, 0.8, 0.7],
      [wheelbarrow(new THREE.Color('#c8302a')), S.barn, 6.5, 6, -0.5, 0.35, 0.8, 0.7],
    ];
    for (const [list, site, dx, dz, ry, hx, hz, h] of items) {
      const [x, z] = local(site, dx, dz), s = { x, z, ry: site.ry + ry };
      place(props, list, x, z, s.ry);
      solid(s, 0, 0, hx, hz, h);
    }
    this.plan.plots.forEach((q, i) => {
      if (!CROPS[q.kind]?.shape || q.hoop || i % 3) return;
      const v = (q.v0 + q.v1) / 2, end = i % 2 ? q.u0 - 1.2 : q.u1 + 1.2, x = q.ux * end + q.vx * v, z = q.uz * end + q.vz * v;
      const s = { x, z, ry: yawOf(q.ux, q.uz) + (i % 2 ? 0 : Math.PI) };
      if (i % 6 === 0) { place(props, crateStack(), x, z, s.ry); solid(s, 0, 0, 1.0, 0.35, 0.6); }
      else { place(props, wheelbarrow(new THREE.Color(i % 4 ? '#2f6f9f' : '#3f7d3a')), x, z, s.ry + Math.PI / 2); solid(s, 0, 0, 0.8, 0.35, 0.7); }
    });
    const labels = this.plan.plots.filter((q) => !q.hoop && /^[A-Z]\d/.test(q.name)).slice(0, 40);
    this.atlas = drawAtlas(labels.map((q) => q.name));
    const board = (site, w, h, y, r) => {
      const m = place(props, signFrame(w, h, y), site.x, site.z, site.ry);
      signs.push({ m, w, h, y, r });
      const [ax, az] = local(site, -w / 2 + 0.2, -0.06), [bx, bz] = local(site, w / 2 - 0.2, -0.06), gy = heightAt(site.x, site.z);
      colliders.cyl(ax, az, 0.08, gy - 0.3, gy + y + h / 2, POST);
      colliders.cyl(bx, bz, 0.08, gy - 0.3, gy + y + h / 2, POST);
    };
    board(S.sign, 4.2, 1.05, 1.7, rect(0, 0, 1024, 256));
    const [mx, mz] = local(S.market, -7.6, 1.2);
    board({ x: mx, z: mz, ry: S.market.ry + 0.35 }, 1.8, 0.45, 1.25, rect(0, 256, 512, 128));
    labels.forEach((q, i) => {
      const u = q.u0 + 1.2, v = q.v0 - 0.45;
      board({ x: q.ux * u + q.vx * v, z: q.uz * u + q.vz * v, ry: Math.atan2(-q.vx, -q.vz) }, 1.0, 0.25, 0.7, rect((i % 4) * 256, 384 + Math.floor(i / 4) * 64, 256, 64));
    });
  }

  finish(props, leaves, film, wire, signs) {
    const add = (geo, mat, name, cast = true) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = name;
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.materials.push(mat);
      return mesh;
    };
    this.detail = [add(bake(props), paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })), 'farm-props'), add(bake(leaves), leafMaterial(paintMaterial), 'farm-leaves')];
    const skin = add(bake(film), paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.5, roughness: 0.25, side: THREE.DoubleSide, depthWrite: false })), 'farm-film', false);
    skin.renderOrder = 2;
    this.detail.push(skin);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(wire.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(wire.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(wire.u, 2));
    g.computeBoundingSphere();
    this.fenceGeo = g;
    this.fenceSrc = new Float32Array(wire.p);
    this.fenceMat = paintMaterial(new THREE.MeshStandardMaterial({ map: wireTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 }));
    this.detail.push(add(g, this.fenceMat, 'farm-fence', false));
    this.detail.push(add(signGeometry(signs), readable(paintMaterial(new THREE.MeshStandardMaterial({ map: this.atlas, roughness: 0.8 }))), 'farm-signs', false));
  }

  buildDynamic() {
    const inst = (geo, mat, max, name, cast) => {
      const mesh = new THREE.InstancedMesh(geo, mat, max);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color());
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      mesh.name = name;
      this.group.add(mesh);
      this.materials.push(mat);
      return mesh;
    };
    this.plants = inst(white(blob(0, 5)), leafMaterial(paintMaterial), NEAR_LOW + NEAR_TALL, 'farm-plants', false);
    this.produce = inst(white(new THREE.DodecahedronGeometry(1, 0)), paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 })), RIPE, 'farm-produce', true);
    this.hens = inst(chickenGeometry(), paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })), Math.max(1, this.flock.length), 'farm-chickens', true);
    const tints = ['#ffffff', '#c98a52', '#ffffff', '#8a5a32', '#f0e2c8'].map((c) => new THREE.Color(c));
    this.flock.forEach((h, i) => this.hens.setColorAt(i, tints[i % tints.length]));
    this.hens.count = this.flock.length;
    this.moveHens(0);
  }

  refreshPlants(x, z) {
    const R = 48, cand = [];
    for (const q of this.plan.plots) {
      if (q.s1 === q.s0 || Math.abs(q.cx - x) > q.hl + q.hw + R || Math.abs(q.cz - z) > q.hl + q.hw + R) continue;
      for (let k = q.s0; k < q.s1; k++) {
        const dx = this.sx[k] - x, dz = this.sz[k] - z, d = dx * dx + dz * dz;
        if (d < R * R) cand.push([d, k]);
      }
    }
    const max = NEAR_LOW + NEAR_TALL;
    if (cand.length > max) cand.sort((a, b) => a[0] - b[0]).length = max;
    const m = new THREE.Matrix4(), c = new THREE.Color();
    let n = 0;
    for (const [, k] of cand) {
      const q = this.plan.plots[this.sq[k]], def = CROPS[q.kind], grow = q.hoop ? 1 : def.grow[this.month], g = 0.3 + 0.7 * grow;
      const sx = def.w * g * (0.8 + 0.4 * hash(k, 4)), sy = Math.max(0.12, def.h * g * (0.75 + 0.5 * hash(k, 5)));
      const wide = def.shape === 'tall' ? 0.55 : 1, px = this.sx[k], pz = this.sz[k];
      m.compose(_v.set(px, heightAt(px, pz) + sy * 0.4, pz), _q.setFromEuler(_e.set(0, hash(k, 6) * 6.28, 0)), _s.set(sx * wide, sy, sx * wide));
      this.plants.setMatrixAt(n, m);
      if (def.blooms && grow > 0.5 && hash(k, 7) < 0.7) c.set(def.blooms[Math.floor(hash(k, 8) * def.blooms.length)]);
      else c.copy(season(def.leaf, this.month, 'crop')).multiplyScalar(0.8 + 0.4 * hash(k, 9));
      this.plants.setColorAt(n, c);
      n++;
    }
    this.plants.count = n;
    this.plants.instanceMatrix.needsUpdate = true;
    if (this.plants.instanceColor) this.plants.instanceColor.needsUpdate = true;
    _s.set(1, 1, 1);
  }

  pickOf(k) {
    const def = CROPS[this.plan.plots[this.sq[k]].kind];
    return def.pick[Math.floor(hash(k, 12) * def.pick.length)];
  }

  produceMatrix(i, k, pulse = 1) {
    const q = this.plan.plots[this.sq[k]], def = CROPS[q.kind], [, , , size] = this.pickOf(k), x = this.sx[k], z = this.sz[k];
    const tall = def.shape === 'tall', a = hash(k, 13) * 6.28, r = tall ? 0.2 : def.w * 0.35;
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, y = heightAt(px, pz) + (tall ? def.h * 0.45 : size * 0.7);
    const s = size * pulse;
    this.produce.setMatrixAt(i, new THREE.Matrix4().compose(_v.set(px, y, pz), _q.setFromEuler(_e.set(0.3, a, 0)), _s.set(s, s * 0.85, s)));
    _s.set(1, 1, 1);
    return [px, y, pz];
  }

  refreshProduce(x, z) {
    const cand = [];
    for (const k of this.ripe) {
      if (this.picked.has(k)) continue;
      const dx = this.sx[k] - x, dz = this.sz[k] - z, d = dx * dx + dz * dz;
      if (d < NEAR * NEAR) cand.push([d, k]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    this.shown = [];
    const c = new THREE.Color();
    for (const [, k] of cand.slice(0, RIPE)) {
      const i = this.shown.length, at3 = this.produceMatrix(i, k);
      this.produce.setColorAt(i, c.set(this.pickOf(k)[1]));
      this.shown.push({ k, x: at3[0], y: at3[1], z: at3[2] });
    }
    this.produce.count = this.shown.length;
    this.produce.instanceMatrix.needsUpdate = true;
    if (this.produce.instanceColor) this.produce.instanceColor.needsUpdate = true;
    this.rx = x;
    this.rz = z;
  }

  moveHens(dt) {
    const m = new THREE.Matrix4();
    this.flock.forEach((h, i) => {
      if (dt > 0) {
        if (h.wait > 0) {
          h.wait -= dt;
          h.peck = Math.max(0, Math.sin(this.t * 9 + i)) * 0.6;
        } else {
          const dx = h.tx - h.x, dz = h.tz - h.z, d = Math.hypot(dx, dz);
          if (d < 0.2) {
            h.wait = 0.8 + hash(i, Math.floor(this.t)) * 3.5;
            [h.tx, h.tz] = this.inside(h.yard, i * 97 + Math.floor(this.t * 10));
            if (Math.hypot(h.tx - h.x, h.tz - h.z) > 7) { h.tx = h.x + (h.tx - h.x) * 0.4; h.tz = h.z + (h.tz - h.z) * 0.4; }
          } else {
            const sp = Math.min(d, dt * 0.9);
            h.x += (dx / d) * sp;
            h.z += (dz / d) * sp;
            const want = Math.atan2(dx, dz);
            let dh = want - h.h;
            dh = Math.atan2(Math.sin(dh), Math.cos(dh));
            h.h += clamp(dh, -dt * 5, dt * 5);
            h.peck = 0;
          }
        }
      }
      const bob = h.wait > 0 ? 0 : Math.abs(Math.sin(this.t * 14 + i)) * 0.03;
      m.compose(_v.set(h.x, heightAt(h.x, h.z) + bob, h.z), _q.setFromEuler(_e.set(h.peck, h.h, 0, 'YXZ')), _s.set(1, 1, 1));
      this.hens.setMatrixAt(i, m);
    });
    this.hens.instanceMatrix.needsUpdate = true;
  }

  buildHud() {
    const hud = document.getElementById('hud');
    const el = (id, html) => {
      const e = document.createElement('div');
      e.id = id;
      e.className = 'ui-card';
      e.hidden = true;
      e.innerHTML = html;
      hud.append(e);
      return e;
    };
    this.hud = el('farm-hud', '<div class="rh-head"><span>Harvest basket</span><b class="fh-count">0/' + BASKET + '</b></div><div class="ui-meter thin"><i></i></div><div class="rh-stats"><span>In basket <b class="fh-value">0</b></span><span>Packed <b class="fh-total">0</b></span><span>Best <b class="fh-best">0</b></span></div>');
    this.card = dismissable(el('farm-card', ''));
    this.ui = { count: this.hud.querySelector('.fh-count'), bar: this.hud.querySelector('.ui-meter i'), value: this.hud.querySelector('.fh-value'), total: this.hud.querySelector('.fh-total'), best: this.hud.querySelector('.fh-best') };
  }

  bindInput() {
    addEventListener('keydown', (e) => {
      if (!K.is(e, 'interact') || e.repeat || isTyping(e) || this.ctx.state() !== 'play' || document.body.matches('.held-open')) return;
      if (this.act()) e.stopImmediatePropagation();
    });
  }

  canAct() {
    const { player: P, interiors } = this.ctx;
    return !!this.plan && !P.riding && !P.swimming && !interiors?.inside && !interiors?.prompt && !this.ctx.bikeNear?.() && !this.ctx.busy?.();
  }

  value() {
    return this.basket.reduce((s, b) => s + b[2], 0) + 5 * (new Set(this.basket.map((b) => b[0])).size - 1);
  }

  act() {
    if (!this.canAct()) return false;
    if (this.atMarket) {
      if (this.basket.length) this.sell();
      else this.showSeason();
      return true;
    }
    if (this.target < 0) return false;
    if (this.basket.length >= BASKET) {
      this.ctx.toast('Basket full · pack it at the market stand', 2000);
      return true;
    }
    const it = this.shown[this.target];
    const item = this.pickOf(it.k);
    this.picked.add(it.k);
    this.basket.push([...item, stash({ k: 'produce', id: item[0] })?.u]);
    this.pickSound(it.x, it.z, item[3]);
    if (this.basket.length >= BASKET) {
      this.ctx.sound?.chime?.([523, 659, 784]);
      this.ctx.toast('Basket full · pack it at the market stand', 2400);
    }
    this.refreshProduce(this.ctx.player.pos.x, this.ctx.player.pos.z);
    this.target = -1;
    this.syncHud();
    return true;
  }

  sell() {
    const n = this.basket.length, v = this.value();
    this.total += v;
    const best = this.total > (this.saved.best || 0);
    if (best) {
      this.saved.best = this.total;
      saves.set('farm', this.saved);
    }
    const packed = pack(this.basket.map((b) => b[4]))?.items ?? [];
    this.basket = [];
    this.ctx.sound?.chime?.([523, 659, 784, 1047]);
    this.ctx.toast((packed.length ? 'Packed ' + packed.length + ' item' + (packed.length === 1 ? '' : 's') + ' into a UBC Farm basket' : 'Basket tallied') + ' · ' + v + ' points' + (best ? ' · new farm best!' : '') + (packed.length ? ' · sell it at the produce stall' : ''), 3600);
    this.syncHud();
  }

  showSeason() {
    const m = this.month, list = IN_SEASON[m].split(/, | and /);
    this.card.innerHTML = '<div class="rc-head"><span class="ui-chip sm">UBC Farm Market</span><b>In season in ' + MONTHS[m] + '</b></div><ul class="ui-list">' + list.map((t) => '<li>' + t.charAt(0).toUpperCase() + t.slice(1) + '</li>').join('') + '</ul><div class="rc-foot">Pick ripe produce in the fields with E, then pack your basket here and sell it at the produce stall.</div>';
    this.card.hidden = false;
    this.cardUntil = performance.now() + 9000;
    autoclose(this.card, this.cardUntil - performance.now());
    this.ctx.sound?.chime?.([660, 880]);
  }

  syncHud() {
    const n = this.basket.length;
    this.ui.count.textContent = n + '/' + BASKET;
    this.ui.bar.style.width = (n / BASKET) * 100 + '%';
    this.ui.value.textContent = n ? this.value() : 0;
    this.ui.total.textContent = this.total;
    this.ui.best.textContent = this.saved.best || 0;
  }

  audio(x, z) {
    const s = this.ctx.sound;
    if (!s?.live?.() || !s.sfx) return null;
    return { s, t: s.ctx.currentTime, out: s.out(s.panTo(x, z)) };
  }

  pickSound(x, z, size) {
    const a = this.audio(x, z);
    if (!a) return;
    a.s.grain(a.t, { f: 1900, sweep: 650, decay: 0.22, gain: 0.32, q: 0.8 }, a.out);
    a.s.grain(a.t + 0.06, { f: 3400, decay: 0.07, gain: 0.18, q: 1.6 }, a.out);
    a.s.thump(a.t + 0.05, 260 - size * 300, 0.28, 0.1, a.out);
    this.ctx.sound.pickup?.();
  }

  cluck(h, d) {
    const a = this.audio(h.x, h.z);
    if (!a) return;
    const ctx = a.s.ctx, vol = 0.06 * (1 - d / 16);
    for (let i = 0; i < 2 + Math.floor(hash(Math.floor(this.t), 3) * 2); i++) {
      const t = a.t + i * 0.13, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(560 + i * 40, t);
      o.frequency.exponentialRampToValueAtTime(380, t + 0.08);
      f.type = 'bandpass';
      f.frequency.value = 1300;
      f.Q.value = 2;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      o.connect(f).connect(g).connect(a.out);
      o.start(t);
      o.stop(t + 0.12);
    }
  }

  get prompt() {
    if (!this.canAct()) return '';
    if (this.atMarket) return this.basket.length ? K.hint('interact') + ' Pack basket · ' + this.basket.length + ' items, ' + this.value() + ' points' : K.hint('interact') + ' What is in season at the farm market';
    if (this.target < 0) return '';
    if (this.basket.length >= BASKET) return 'Basket full · pack it at the farm market stand';
    return K.hint('interact') + ' Pick ' + this.pickOf(this.shown[this.target].k)[0] + ' · basket ' + this.basket.length + '/' + BASKET;
  }

  update(dt) {
    if (!this.plan) return;
    const P = this.ctx.player.pos, b = this.plan.box;
    const near = P.x > b[0] - ACTIVE && P.x < b[2] + ACTIVE && P.z > b[1] - ACTIVE && P.z < b[3] + ACTIVE;
    const shown = Math.hypot(Math.max(0, b[0] - P.x, P.x - b[2]), Math.max(0, b[1] - P.z, P.z - b[3])) < DETAIL;
    for (const m of this.detail) m.visible = shown;
    if (!near) {
      if (this.on) {
        this.on = false;
        this.plants.count = this.produce.count = 0;
        this.shown = [];
        this.target = -1;
        this.atMarket = false;
        this.fx = this.rx = Infinity;
        this.hud.hidden = this.card.hidden = true;
      }
      return;
    }
    this.on = true;
    this.t += dt;
    if (Math.hypot(P.x - this.fx, P.z - this.fz) > 3) {
      this.fx = P.x;
      this.fz = P.z;
      this.refreshPlants(P.x, P.z);
    }
    if (Math.hypot(P.x - this.rx, P.z - this.rz) > 1.5) this.refreshProduce(P.x, P.z);
    let close = Infinity;
    for (const h of this.flock) close = Math.min(close, Math.hypot(h.x - P.x, h.z - P.z));
    if (close < 120) this.moveHens(dt);
    this.clucks -= dt;
    if (this.clucks < 0) {
      this.clucks = 2.5 + Math.random() * 4;
      const h = this.flock[Math.floor(Math.random() * this.flock.length)];
      const d = h ? Math.hypot(h.x - P.x, h.z - P.z) : Infinity;
      if (d < 16) this.cluck(h, d);
    }
    const prev = this.target;
    this.target = -1;
    let bd = 2.3;
    this.shown.forEach((s, i) => {
      const d = Math.hypot(s.x - P.x, s.z - P.z);
      if (d < bd && Math.abs(s.y - P.y) < 2) { bd = d; this.target = i; }
    });
    if (prev >= 0 && prev !== this.target && prev < this.shown.length) this.produceMatrix(prev, this.shown[prev].k);
    if (this.target >= 0) this.produceMatrix(this.target, this.shown[this.target].k, 1.12 + 0.12 * Math.sin(this.t * 7));
    if (prev >= 0 || this.target >= 0) this.produce.instanceMatrix.needsUpdate = true;
    const M = SITES.market, dx = P.x - M.x, dz = P.z - M.z, c = Math.cos(M.ry), s = Math.sin(M.ry);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    const stand = Math.hypot(Math.max(0, Math.abs(lx) - 4.7), Math.max(0, -0.1 - lz, lz - 1.0));
    this.atMarket = stand < 4 && Math.abs(P.y - heightAt(M.x, M.z)) < 2.5 && !(this.target >= 0 && bd < stand);
    const show = this.basket.length > 0 || (this.target >= 0 && this.canAct());
    if (show && this.hud.hidden) this.syncHud();
    this.hud.hidden = !show;
    if (!this.card.hidden && (performance.now() > this.cardUntil || stand > 8)) this.card.hidden = true;
  }
}

