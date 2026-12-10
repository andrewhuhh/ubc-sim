import * as THREE from 'three';
import { paintMaterial } from '../../render/paint.js';
import { BY_ID as FISH, GRADES, TIER_COLORS, TIERS, fmtKg, lengthOf } from '../fishing/fishloot.js';
import { BY_ID as CROPS } from '../farm/farmloot.js';
import { FUNGI } from '../foraging/fungiloot.js';
import { PRODUCE } from '../farm/farmproduce.js';
import { UNITS } from '../residences/homedata.js';

const FUNGUS = Object.fromEntries(FUNGI.map((f) => [f.id, f]));
const FARM = Object.fromEntries(Object.values(PRODUCE).flat().map(([id, color, , size]) => [id, { color, size }]));
const BRASS = '#c9a14a';
/** A residence key's tag, by the unit's place in homedata.js. */
const TAGS = ['#002145', '#c0392b', '#2f6f4e', '#d9a03f', '#6b4fa0', '#1f7a8c'];
const LEAF = '#4f7f3a', STEM = '#5d8a3e', PAPER = '#efe6d2', WICKER = '#a67c4a';
const ROOTS = new Set(['carrot', 'radish', 'carrots', 'leek']);
const COBS = new Set(['corn', 'beans', 'bean']);
const BUNCHES = new Set(['flowers', 'sunflower', 'kale', 'quinoa']);

const c = new THREE.Color();
const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, flatShading: true, side: THREE.DoubleSide }), { snow: false });

function merge(parts) {
  const pos = [], nor = [], col = [];
  for (const [g0, hex] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    c.set(hex);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingBox();
  return out;
}

const ball = (r, x, y, z, sy = 1) => new THREE.SphereGeometry(r, 9, 6).scale(1, sy, 1).translate(x, y, z);
const rod = (r0, r1, h, x, y, z, rx = 0, rz = 0) => new THREE.CylinderGeometry(r0, r1, h, 7).rotateX(rx).rotateZ(rz).translate(x, y, z);
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

const SHAPES = {
  ball: (color) => merge([[ball(0.5, 0, 0.5, 0, 0.92), color], [rod(0.03, 0.04, 0.12, 0, 0.98, 0), STEM], [ball(0.1, 0.08, 0.98, 0, 0.4), LEAF]]),
  root: (color) => merge([[rod(0.16, 0.02, 0.75, 0, 0.375, 0, Math.PI), color], [rod(0.02, 0.05, 0.3, -0.05, 0.9, 0, 0, 0.25), LEAF], [rod(0.02, 0.05, 0.3, 0.05, 0.9, 0, 0, -0.25), LEAF]]),
  cob: (color) => merge([[rod(0.16, 0.12, 0.85, 0, 0.45, 0), color], [rod(0.05, 0.2, 0.6, 0.06, 0.3, 0.04, 0, -0.12), LEAF], [rod(0.04, 0.03, 0.12, 0, 0.94, 0), STEM]]),
  bunch: (color) => merge([
    ...[-0.12, -0.04, 0.05, 0.12, 0].map((x, i) => [rod(0.012, 0.012, 0.7, x * 0.5, 0.35, (i % 2 ? 0.04 : -0.04), 0, -x), STEM]),
    ...[-0.12, -0.04, 0.05, 0.12, 0].map((x, i) => [ball(0.11, x * 1.4, 0.72 + (i % 3) * 0.06, i % 2 ? 0.05 : -0.05, 0.55), color]),
    ...[-0.12, 0.05, 0].map((x, i) => [ball(0.045, x * 1.4, 0.74 + (i % 3) * 0.06, (i % 2 ? 0.05 : -0.05) + 0.06, 0.6), '#f2c230']),
    [rod(0.13, 0.04, 0.4, 0, 0.2, 0), PAPER],
  ]),
  packet: (color) => merge([[box(0.7, 1, 0.04, 0, 0.5, 0), PAPER], [box(0.58, 0.46, 0.05, 0, 0.42, 0), color], [box(0.7, 0.1, 0.05, 0, 0.92, 0), '#8a6a45']]),
  basket: (colors) => merge([
    [rod(0.5, 0.42, 0.45, 0, 0.225, 0), WICKER], [rod(0.44, 0.44, 0.02, 0, 0.01, 0), '#7a5a35'],
    [new THREE.TorusGeometry(0.46, 0.03, 5, 12, Math.PI).translate(0, 0.42, 0), '#7a5a35'],
    ...colors.slice(0, 10).map((h, i) => [ball(0.15, Math.cos(i * 1.7) * (i < 6 ? 0.24 : 0.1), 0.42 + (i >= 6) * 0.12 + (i >= 9) * 0.1, Math.sin(i * 1.7) * (i < 6 ? 0.24 : 0.1)), h]),
  ]),
  trinket: (color) => merge([[box(0.8, 0.6, 0.5, 0, 0.3, 0), color]]),
  key: (tag) => merge([
    [new THREE.TorusGeometry(0.16, 0.05, 6, 14).translate(0, 0.78, 0), BRASS], [rod(0.035, 0.035, 0.56, 0, 0.36, 0), BRASS],
    [box(0.14, 0.06, 0.05, 0.08, 0.12, 0), BRASS], [box(0.1, 0.05, 0.05, 0.06, 0.24, 0), BRASS], [box(0.12, 0.08, 0.06, 0, 0.62, 0), BRASS],
    [new THREE.TorusGeometry(0.08, 0.015, 5, 10).translate(0, 0.98, 0), '#9aa0a6'], [box(0.26, 0.36, 0.03, 0, 1.24, 0), tag], [box(0.18, 0.04, 0.032, 0, 1.3, 0), '#f4f3ef'],
  ]),
  cap: (f) => merge([[rod(0.1, 0.13, 0.55, 0, 0.275, 0), f.stem || '#e9dfc7'], [ball(0.42, 0, 0.55, 0, 0.55), f.cap], ...(f.spots ? [0, 1, 2, 3, 4].map((i) => [ball(0.05, Math.cos(i * 1.3) * 0.25, 0.75, Math.sin(i * 1.3) * 0.25), '#f4efe2']) : [])]),
  shelf: (f) => merge([[new THREE.CylinderGeometry(0.5, 0.5, 0.12, 9, 1, false, 0, Math.PI).translate(0, 0.5, 0), f.cap], [new THREE.CylinderGeometry(0.42, 0.42, 0.12, 9, 1, false, 0, Math.PI).translate(0, 0.38, 0), f.accent || f.cap], [new THREE.CylinderGeometry(0.32, 0.32, 0.12, 9, 1, false, 0, Math.PI).translate(0, 0.62, 0), f.cap]]),
  puff: (f) => merge([[ball(0.45, 0, 0.45, 0, 0.9), f.cap], [rod(0.2, 0.15, 0.15, 0, 0.07, 0), f.accent || f.cap]]),
  clump: (f) => merge([[0, 0.5, 0], [0.22, 0.4, 0.1], [-0.2, 0.42, -0.1], [0.05, 0.72, 0.05], [-0.05, 0.3, 0.22]].map(([x, y, z], i) => [ball(0.26, x, y, z), i % 2 ? f.accent || f.cap : f.cap])),
  nest: (f) => merge([[rod(0.5, 0.3, 0.45, 0, 0.225, 0), f.cap], [ball(0.1, -0.12, 0.42, 0, 0.6), f.accent], [ball(0.1, 0.12, 0.42, 0.05, 0.6), f.accent], [ball(0.1, 0, 0.42, -0.14, 0.6), f.accent]]),
};
const FAMILY = { cap: 'cap', shelf: 'shelf', puff: 'puff', coral: 'clump', mane: 'clump', nest: 'nest' };

const cache = new Map();
const geo = (key, make) => cache.get(key) || cache.set(key, make()).get(key);
const across = (kg, density = 700) => Math.cbrt((6 * kg) / (Math.PI * density));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function shapeOf(e) {
  if (e.k === 'key') return { key: 'key:' + e.id, make: () => SHAPES.key(TAGS[Math.max(0, UNITS.findIndex((u) => u.id === e.id)) % TAGS.length]), size: 0.09 };
  if (e.k === 'seed') return { key: 'seed:' + e.id, make: () => SHAPES.packet(CROPS[e.id]?.color || '#6a9a3a'), size: 0.13 };
  if (e.k === 'basket') return { key: 'basket:' + (e.items || []).slice(0, 10).join(','), make: () => SHAPES.basket((e.items || []).map((id) => FARM[id]?.color || '#d8392b')), size: 0.42 };
  if (e.k === 'fungi') {
    const f = FUNGUS[e.id];
    return f && { key: 'fungi:' + f.id, make: () => SHAPES[FAMILY[f.family] || 'cap'](f), size: clamp(0.13 * Math.cbrt((e.kg || 0.3) / 0.3), 0.05, 0.5) };
  }
  if (e.k === 'produce') {
    const p = FARM[e.id];
    const shape = ROOTS.has(e.id) ? 'root' : COBS.has(e.id) ? 'cob' : BUNCHES.has(e.id) ? 'bunch' : 'ball';
    return p && { key: 'produce:' + e.id, make: () => SHAPES[shape](p.color), size: p.size * (shape === 'ball' ? 1 : 1.6) };
  }
  if (e.k === 'garden') {
    const it = CROPS[e.id];
    if (!it) return null;
    const v = Number.isFinite(e.v) ? e.v : it.range[0];
    if (it.category === 'Flowers') return { key: 'garden:' + it.id, make: () => SHAPES.bunch(it.color), size: clamp(0.3 + v / 150, 0.3, 0.95) };
    const shape = ROOTS.has(it.id) ? 'root' : COBS.has(it.id) ? 'cob' : 'ball';
    return { key: 'garden:' + it.id, make: () => SHAPES[shape](it.color), size: clamp(across(v) * (shape === 'ball' ? 1 : 2.4), 0.05, 0.9) };
  }
  return null;
}

// Builds the 3D model a player holds for a backpack entry: { object, twoHanded }. Fish and
// fishing finds reuse their catch models; everything else gets a simple fallback, sized from the
// entry's weight or measure.
const CARD = { w: 0.2, h: 0.25, px: 256, py: 320 };
const cards = new Map();
const cardGeo = new THREE.BoxGeometry(CARD.w, CARD.h, 0.004);

/** A release photo's face: the catch's studio shot on a white card, with its name, size, grade and tier. */
/** A photo card's printed face (map) and plain edge, both on a plain Mesh. */
function cardMaterials(map) {
  const face = paintMaterial(new THREE.MeshStandardMaterial({ map, roughness: 0.55 }), { snow: false });
  const edge = paintMaterial(new THREE.MeshStandardMaterial({ color: '#f7f3ea', roughness: 0.7 }), { snow: false });
  face.userData.plain = edge.userData.plain = true;
  return [face, edge];
}

/** The photo card's materials for the boot warm-up, so a card in the hands, on a counter or in a locker compiles nothing in play. */
export function cardWarmMaterials() {
  const map = new THREE.DataTexture(new Uint8Array([247, 243, 234, 255]), 1, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  return cardMaterials(map);
}

function photoFace(fish, e, fishModels) {
  const key = [fish.id, e.shiny ? 1 : 0, e.q || 0, e.kg ?? ''].join(':');
  if (cards.has(key)) return cards.get(key);
  const cv = document.createElement('canvas');
  cv.width = CARD.px;
  cv.height = CARD.py;
  const g = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const img = fishModels?.photo?.(fish, { shiny: !!e.shiny, canvas: true });
  g.fillStyle = '#f7f3ea';
  g.fillRect(0, 0, CARD.px, CARD.py);
  g.fillStyle = '#20262e';
  g.fillRect(14, 14, 228, 171);
  if (img) g.drawImage(img, 14, 14, 228, 171);
  g.fillStyle = TIER_COLORS[fish.tier];
  g.fillRect(14, 296, 228, 10);
  g.fillStyle = '#1d2229';
  g.font = '700 22px system-ui, sans-serif';
  g.fillText((e.shiny ? 'Shiny ' : '') + fish.name, 18, 222, 220);
  g.fillStyle = '#4a5260';
  g.font = '500 18px system-ui, sans-serif';
  g.fillText([e.kg ? fmtKg(e.kg) : '', GRADES[e.q] || ''].filter(Boolean).join(' · '), 18, 252, 220);
  g.fillText(TIERS[fish.tier], 18, 282, 220);
  const [face, edge] = cardMaterials(tex);
  const out = [edge, edge, edge, edge, face, edge];
  cards.set(key, out);
  return out;
}

export function heldModel(e, fishModels) {
  const mount = e.k === 'trophy' && FISH[e.id];
  if (mount) return trophyModel(mount, fishModels);
  const snap = e.k === 'photo' && FISH[e.id];
  if (snap) {
    const mesh = new THREE.Mesh(cardGeo, photoFace(snap, e, fishModels));
    mesh.castShadow = true;
    mesh.userData.shared = true;
    mesh.position.y = CARD.h / 2;
    const object = new THREE.Group();
    object.add(mesh);
    return { object, twoHanded: false };
  }
  let geometry, material = mat, k;
  const fish = e.k === 'catch' && FISH[e.id];
  if (fish) {
    const d = fishModels.get(fish);
    geometry = d.geo;
    material = fishModels.material(fish, !!e.shiny);
    k = d.unit ? clamp((lengthOf(fish, e.kg ?? fish.kg[0]) || fish.cm[0]) / 100, 0.05, 1.8) : d.scale;
  } else {
    const s = shapeOf(e) || { key: 'trinket', make: () => SHAPES.trinket('#b8a27a'), size: 0.1 };
    geometry = geo(s.key, s.make);
    k = s.size;
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.userData.shared = true;
  mesh.scale.setScalar(k);
  const b = geometry.boundingBox, size = b.getSize(new THREE.Vector3()).multiplyScalar(k), mid = b.getCenter(new THREE.Vector3()).multiplyScalar(k);
  const twoHanded = Math.max(size.x, size.z) > 0.42 || (e.kg || 0) > 4 || e.k === 'basket';
  mesh.position.set(-mid.x, twoHanded ? -mid.y : -b.min.y * k - 0.02, -mid.z);
  const object = new THREE.Group();
  object.add(mesh);
  return { object, twoHanded };
}

/** A Fabled's trophy mount: the creature in miniature on a wooden plaque. */
function trophyModel(it, fishModels) {
  const d = fishModels.get(it), b = d.geo.boundingBox, size = b.getSize(new THREE.Vector3());
  const k = 0.6 / Math.max(size.x, size.y, size.z), mid = b.getCenter(new THREE.Vector3()).multiplyScalar(k);
  const plaque = new THREE.Mesh(geo('trophy:plaque', () => merge([[box(0.74, 0.46, 0.04, 0, 0.23, 0), '#6b4a2f'], [box(0.66, 0.38, 0.02, 0, 0.23, 0.025), '#8a6440'], [box(0.22, 0.05, 0.01, 0, 0.05, 0.04), '#d8b04a']])), mat);
  const beast = new THREE.Mesh(d.geo, fishModels.material(it, false));
  beast.scale.setScalar(k);
  beast.position.set(-mid.x, 0.25 - mid.y, 0.06 - mid.z);
  const object = new THREE.Group();
  for (const m of [plaque, beast]) {
    m.castShadow = true;
    m.userData.shared = true;
    object.add(m);
  }
  return { object, twoHanded: true };
}
