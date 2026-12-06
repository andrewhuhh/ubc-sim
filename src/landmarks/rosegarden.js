import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { colliders, ARCH, POST, RIM } from '../world/colliders.js';
import { readable } from '../render/paint.js';
import { T } from './shapes.js';
import {
  record, localRing, partRing, clipRect, toWorld, FRAME, Y0, LID, ROOF, DECKS, APRON, PORTAL, PED, KIOSK, KIOSK_TOP, W_CORE, W_TOP, W_FLOOR, W_DOOR, L5_DOOR, LEVELS, L, SPLIT, NOTCHES,
} from '../interiors/places/rosegarden/plan.js';

// The Rose Garden Parkade's surface (plan: interiors/places/rosegarden/plan.js; sources in its dossier): the Marine Drive
// face with its portal (TIPSlab 2014, Mapillary 2019/2025 and a 2024 photo: a split-face stone band lettered "THE
// UNIVERSITY OF BRITISH COLUMBIA" over three exit lanes, the old cashier booth and two entry lanes, a pedestrian walk
// at the west end, round columns between the groups, black "Do Not Enter" and "Clearance 6'-8" (2.03m)" headers and
// a navy UBC Parking pylon), the forecourt in front of it, the lookout deck and the plaza step where the game's
// terrain smooths the real walls into slopes, the black picket railing at the plaza's edge, the glass lift kiosk on
// Flagpole Plaza and the exit stair's head house on the garden. Everything here stands outside the parkade's parts or
// above their roofs and stays when the interior closes; the interior (places/rosegarden.js) is the rest.
const GROUP = 'landmark:rosegarden';
const PARAPET = 0.9, RAIL = 1.1, WALL = 0.35;
const C = {
  stone: '#8b8d8f', stoneDark: '#6e7072', concrete: '#b5b3ab', coping: '#c4c1b8', panel: '#b9b6ad', asphalt: '#55575b',
  deck: '#9a9b98', black: '#1d1d1f', booth: '#2b3a44', boothBase: '#b8b6ae', recess: '#121315', yellow: '#e3c11c', column: '#bdbab2', door: '#3a4048',
};

export function prepareRoseGarden(data) {
  (data.under ||= []).push(record());
}

const F = T(FRAME.x, 0, FRAME.z, -FRAME.a);
const local = (s, y, t, ry = 0) => F.clone().multiply(T(s, y, t, ry));

function text(lines, { w = 1024, h = 128, bg = '#1d1d1f', fg = '#ffffff', font = 'bold 72px Arial, sans-serif', draw = null } = {}) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = font;
  lines.forEach((l, i) => g.fillText(l, w / 2, (h * (i + 0.5)) / lines.length));
  draw?.(g, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The edges of ring (the footprint's by default) inside the rect [s0, s1, t0, t1], each with its outward normal and the lowest ground just outside it. */
function edgesIn(rect, r = localRing()) {
  const n = r.length / 2, out = [];
  for (let i = 0; i < n; i++) {
    const a = [r[i * 2], r[i * 2 + 1]], b = [r[((i + 1) % n) * 2], r[((i + 1) % n) * 2 + 1]];
    const seg = clipRect([...a, ...b, ...a], rect);
    if (seg.length < 4) continue;
    let p = [seg[0], seg[1]], q = [seg[2], seg[3]];
    for (let k = 0; k < seg.length; k += 2) for (let m = 0; m < seg.length; m += 2) if (Math.hypot(seg[k] - seg[m], seg[k + 1] - seg[m + 1]) > Math.hypot(q[0] - p[0], q[1] - p[1])) { p = [seg[k], seg[k + 1]]; q = [seg[m], seg[m + 1]]; }
    if ((q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[1] - a[1]) < 0) [p, q] = [q, p];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 0.2) continue;
    const es = (q[0] - p[0]) / len, et = (q[1] - p[1]) / len, ns = et, nt = -es;
    let low = Infinity;
    for (let u = 0; u <= len; u += Math.min(1, len)) low = Math.min(low, heightAt(...toWorld(p[0] + es * u + ns * 0.8, p[1] + et * u + nt * 0.8)));
    out.push({ p, q, len, es, et, ns, nt, low });
  }
  return out;
}

export function addRoseGarden({ M, mats, merge, box, group, paint }) {
  const mat = {
    stone: merge(mats.stone), concrete: merge(mats.concrete), coping: merge(M(C.coping)), panel: merge(M(C.panel)), black: merge(M(C.black)),
    recess: merge(M(C.recess, { roughness: 1 })), booth: merge(M(C.booth, { roughness: 0.2, metalness: 0.3 })), boothBase: merge(M(C.boothBase)),
    yellow: merge(M(C.yellow, { roughness: 0.5 })), column: merge(M(C.column)), door: merge(M(C.door, { roughness: 0.3, metalness: 0.4 })),
    asphalt: merge(M(C.asphalt, { roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
    deck: merge(M(C.deck, { roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
    glass: merge(mats.glass), metal: merge(mats.darkMetal),
  };
  const put = (m, w, h, d, s, y, t, ry = 0) => m.add(box(w, h, d), local(s, y, t, ry));
  const solid = (s, t, hs, ht, y0, y1, ry = 0, f = ARCH) => {
    const [x, z] = toWorld(s, t);
    colliders.obb(x, z, Math.cos(FRAME.a - ry), Math.sin(FRAME.a - ry), hs, ht, y0, y1, f, GROUP);
  };
  // A wall piece along an edge from u0 to u1, standing from y0 to y1 (world), its inner face on the footprint line.
  const run = (e, u0, u1, y0, y1, m, { off = 0, thick = WALL, collide = true } = {}) => {
    if (u1 - u0 < 0.02 || y1 - y0 < 0.02) return;
    const um = (u0 + u1) / 2, c = off + thick / 2, s = e.p[0] + e.es * um + e.ns * c, t = e.p[1] + e.et * um + e.nt * c, ry = -Math.atan2(e.et, e.es);
    put(m, u1 - u0, y1 - y0, thick, s, (y0 + y1) / 2, t, ry);
    if (collide) solid(s, t, (u1 - u0) / 2, thick / 2, y0, y1, ry);
  };
  const tOf = (e, u) => e.p[1] + e.et * u;
  const uAtT = (e, t) => (t - e.p[1]) / e.et;

  // Marine Drive face: the portal arc, the pedestrian doors' faces and the returns, from the forecourt to the lookout's parapet.
  const lookout = DECKS[0], top = Y0 + lookout.y, band0 = Y0 + PORTAL.h, floor = Y0;
  const openings = [[...PORTAL.exit], [PORTAL.entry[0], PORTAL.walk[1]]];
  const doorsAt = PED.map((d) => ({ ...d, h: 2.6 }));
  for (const e of edgesIn([-60, lookout.rect[1], -40, 40])) {
    const front = e.ns < -0.5, base = Math.min(e.low, floor) - 0.4;
    const spans = [];
    if (front && Math.abs(e.et) > 0.5) {
      for (const [a, b] of openings) {
        const u0 = Math.max(0, Math.min(uAtT(e, a), uAtT(e, b))), u1 = Math.min(e.len, Math.max(uAtT(e, a), uAtT(e, b)));
        if (u1 - u0 > 0.05) spans.push([u0, u1, floor, band0]);
      }
      for (const d of doorsAt) {
        if (Math.abs(e.p[0] + e.es * uAtT(e, d.t) - d.s) > 0.6) continue;
        const u = uAtT(e, d.t);
        if (u > 0 && u < e.len) spans.push([u - d.w / 2 - 0.25, u + d.w / 2 + 0.25, floor, floor + d.h + 0.12]);
      }
    }
    spans.sort((a, b) => a[0] - b[0]);
    let u = 0;
    for (const [u0, u1, y0, y1] of spans) {
      run(e, u, u0, base, top + PARAPET, mat.concrete);
      run(e, u0, u1, base, y0, mat.concrete);
      run(e, u0, u1, y1, top + PARAPET, mat.concrete);
      u = u1;
    }
    run(e, u, e.len, base, top + PARAPET, mat.concrete);
    put(mat.coping, e.len + 0.1, 0.12, WALL + 0.1, e.p[0] + e.es * e.len / 2 + e.ns * WALL / 2, top + PARAPET + 0.06, e.p[1] + e.et * e.len / 2 + e.nt * WALL / 2, -Math.atan2(e.et, e.es));
    if (!front) continue;
    // The stone band over the portal and its flanks, the lettered panel, the black header strip and its lane signs.
    const arc = Math.abs(e.et) > 0.5 && tOf(e, 0) < PORTAL.walk[1] + 0.5 && tOf(e, e.len) > PORTAL.exit[0] - 4;
    if (arc) {
      run(e, 0, e.len, band0 + 0.35, top + 0.6, mat.stone, { off: WALL, thick: 0.08, collide: false });
      run(e, 0, e.len, band0, band0 + 0.35, mat.black, { off: WALL, thick: 0.06, collide: false });
      run(e, 0, e.len, top + 0.6, top + PARAPET - 0.02, mat.coping, { off: WALL, thick: 0.1, collide: false });
    }
  }
  // The lettered panel and lane headers, on chords across the arc just proud of the band.
  const chord = (t0, t1) => {
    const r = localRing(), sAt = (t) => {
      let best = -Infinity;
      for (let i = 0; i < r.length; i += 2) {
        const j = (i + 2) % r.length, [a, b] = [r[i + 1], r[j + 1]];
        if ((a - t) * (b - t) > 0 || a === b || Math.min(r[i], r[j]) > -50) continue;
        const s = r[i] + ((r[j] - r[i]) * (t - a)) / (b - a);
        best = Math.max(best, -s);
      }
      return -best;
    };
    const s = Math.min(sAt(t0), sAt((t0 + t1) / 2), sAt(t1)) - WALL - 0.12;
    return { s, t: (t0 + t1) / 2, w: t1 - t0 };
  };
  const sign = (tex, w, h, s, y, t, glow = 0.25) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), readable(paint(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }), { snow: false }), glow));
    m.applyMatrix4(local(s, y, t, -Math.PI / 2));
    m.receiveShadow = true;
    group.add(m);
  };
  const letters = chord(-12.5, 6.5);
  put(mat.panel, 0.08, 0.8, letters.w, letters.s + 0.04, top - 0.55, letters.t);
  sign(text(['THE UNIVERSITY OF BRITISH COLUMBIA'], { w: 2048, h: 128, bg: '#b9b6ad', fg: '#55534d', font: '600 84px Georgia, "Times New Roman", serif' }), letters.w - 0.4, 0.62, letters.s - 0.005, top - 0.55, letters.t, 0.05);
  const noEntry = (g, w, h) => {
    for (const x of [h * 0.6, w - h * 0.6]) {
      g.fillStyle = '#d6262b';
      g.beginPath();
      g.arc(x, h / 2, h * 0.36, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.fillRect(x - h * 0.24, h / 2 - h * 0.07, h * 0.48, h * 0.14);
    }
  };
  const lanes = (a, b, n) => Array.from({ length: n }, (_, k) => a + ((b - a) * (k + 0.5)) / n);
  for (const t of lanes(...PORTAL.exit, 3)) { const c = chord(t - 1, t + 1); sign(text(['DO NOT ENTER'], { w: 1024, h: 128, font: 'bold 70px Arial, sans-serif', draw: noEntry }), 2.0, 0.25, c.s - 0.06, band0 + 0.17, t); }
  for (const t of lanes(...PORTAL.entry, 2)) { const c = chord(t - 1, t + 1); sign(text(['CLEARANCE 6\'-8" (2.03m)'], { w: 1024, h: 128, font: 'bold 64px Arial, sans-serif' }), 2.0, 0.25, c.s - 0.06, band0 + 0.17, t); }
  {
    const c = chord(PORTAL.walk[0], PORTAL.walk[1]);
    sign(text(['PEDESTRIAN ENTRANCE'], { w: 1024, h: 128, bg: '#f4f2ec', fg: '#1d1d1f', font: 'bold 64px Arial, sans-serif' }), 1.8, 0.24, c.s - 0.06, band0 + 0.17, (PORTAL.walk[0] + PORTAL.walk[1]) / 2);
  }
  // Round columns between the lane groups and the old cashier booth between them (concrete base, dark glass, PARKADE BYPASS).
  for (const t of [PORTAL.exit[1], PORTAL.entry[0], PORTAL.walk[0]]) {
    const c = chord(t - 0.3, t + 0.3), s = c.s + WALL + 0.12;
    mat.column.add(new THREE.CylinderGeometry(0.3, 0.3, PORTAL.h, 16), local(s, floor + PORTAL.h / 2, t));
    const [x, z] = toWorld(s, t);
    colliders.cyl(x, z, 0.3, floor - 0.1, band0, POST, GROUP);
  }
  {
    const [a, b] = PORTAL.booth, c = chord(a + 0.3, b - 0.3), s = c.s + WALL + 0.12;
    put(mat.boothBase, 0.5, 1.1, b - a - 0.7, s - 0.2, floor + 0.55, (a + b) / 2);
    put(mat.booth, 0.06, PORTAL.h - 1.15, b - a - 0.7, s - 0.43, floor + 1.1 + (PORTAL.h - 1.15) / 2, (a + b) / 2);
    sign(text(['PARKADE BYPASS  \u2190'], { w: 1024, h: 128, bg: '#f4f2ec', fg: '#1d1d1f', font: 'bold 60px Arial, sans-serif' }), 1.4, 0.18, s - 0.47, floor + 1.95, (a + b) / 2, 0.15);
  }
  // Pedestrian walk at the west end of the portal behind yellow pipe guardrails.
  for (const y of [0.55, 1.05]) put(mat.yellow, 0.06, 0.06, 2.6, -55.9, floor + y, PORTAL.walk[0] - 0.1);
  for (const s of [-57.1, -55.9, -54.7]) put(mat.yellow, 0.07, 1.1, 0.07, s, floor + 0.55, PORTAL.walk[0] - 0.1);
  solid(-55.9, PORTAL.walk[0] - 0.1, 1.3, 0.05, floor, floor + 1.1, 0, POST);

  // The forecourt: asphalt at the Level 3 floor along the face (the interior digs the bank over it while it is open).
  const r = localRing(), pts = [[APRON[0], APRON[2]], [APRON[0], APRON[3]], ...ringChain(r)].map(([s, t]) => new THREE.Vector2(s, t));
  const apron = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.3, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, floor, 0);
  mat.asphalt.add(apron, F);
  solid((APRON[0] - 55.3) / 2, (APRON[2] + APRON[3]) / 2, (-55.3 - APRON[0]) / 2, (APRON[3] - APRON[2]) / 2, floor - 0.3, floor, 0, RIM);
  for (const [t0, t1] of [[APRON[2], -14.47], [7.99, APRON[3]]]) solid((-55.3 + -51.9) / 2, (t0 + t1) / 2, 1.7, (t1 - t0) / 2, floor - 0.3, floor, 0, RIM);
  // Zebra crosswalk along the face, across every lane.
  for (let t = APRON[2] + 1.5; t < APRON[3] - 1; t += 1.0) put(mat.coping, 2.6, 0.02, 0.5, -56.6, floor + 0.01, t);

  // UBC Parking pylon on the west side of the forecourt.
  put(mat.black, 0.2, 2.7, 1.05, -57.0, floor + 1.35, 11.6);
  sign(text(['P', 'UBC Parking', 'Rose Garden', '6278 NW Marine Dr', 'Mon-Fri  $2.25 / 30 min', 'Max $22', 'Eve & Wknd max $11', 'parking.ubc.ca'], { w: 256, h: 640, bg: '#002145', fg: '#ffffff', font: 'bold 26px Arial, sans-serif' }), 1.0, 2.5, -57.11, floor + 1.4, 11.6, 0.35);
  solid(-57.0, 11.6, 0.12, 0.55, floor, floor + 2.7, 0, POST);

  // The lookout deck over the garden's lid and the plaza step over the roof: paved tops where the terrain dips under them.
  const deckOf = (d) => clipRect(partRing(d.name === 'lookout' ? 'lid' : 'south'), d.rect);
  for (const d of DECKS) {
    const poly = deckOf(d);
    if (poly.length < 6) continue;
    const y1 = Y0 + d.y, y0 = Y0 + (d.name === 'lookout' ? LID : ROOF) + 0.05;
    const shape = new THREE.Shape(pairs(poly).map(([s, t]) => new THREE.Vector2(s, t)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, y1, 0);
    mat.deck.add(geo, F);
    for (const [s0, s1, t0, t1] of cover(poly)) solid((s0 + s1) / 2, (t0 + t1) / 2, (s1 - s0) / 2, (t1 - t0) / 2, y1 - 0.3, y1, 0, RIM);
  }

  // The plaza's edges where the ground falls away from it, each with a black picket railing: the stone retaining wall to
  // the garden, around the 27-step stair's top (open where it arrives) and the east stair, and the forecourt sides.
  const plazaTop = Y0 + DECKS[1].y, south = partRing('south'), arrive = [NOTCHES.west[1], NOTCHES.west[2], 20.4];
  const rail = (s0, t0, s1, t1, y) => {
    const len = Math.hypot(s1 - s0, t1 - t0), es = (s1 - s0) / len, et = (t1 - t0) / len, ry = -Math.atan2(et, es);
    for (const h of [0.1, RAIL - 0.05]) put(mat.black, len, 0.05, 0.05, (s0 + s1) / 2, y + h, (t0 + t1) / 2, ry);
    for (let u = 0.06; u < len; u += 0.14) put(mat.black, 0.022, RAIL - 0.1, 0.022, s0 + es * u, y + RAIL / 2, t0 + et * u, ry);
    solid((s0 + s1) / 2, (t0 + t1) / 2, len / 2, 0.05, y, y + RAIL, ry, POST);
  };
  for (const d of DECKS.slice(1)) {
    for (const e0 of edgesIn(d.rect, south)) {
      if (e0.low > plazaTop - 0.15) continue;
      // Where the 27-step stair arrives, the edge stays open.
      let pieces = [e0];
      if (Math.abs(e0.p[0] - arrive[0]) < 0.05 && Math.abs(e0.es) < 0.1) {
        const u0 = (arrive[1] - e0.p[1]) / e0.et, u1 = (arrive[2] - e0.p[1]) / e0.et, a = Math.max(0, Math.min(u0, u1)), b = Math.min(e0.len, Math.max(u0, u1));
        pieces = [[0, a], [b, e0.len]].filter(([x, y]) => y - x > 0.05).map(([x, y]) => ({ ...e0, p: [e0.p[0] + e0.es * x, e0.p[1] + e0.et * x], q: [e0.p[0] + e0.es * y, e0.p[1] + e0.et * y], len: y - x }));
      }
      for (const e of pieces) edge(e, Math.abs(e.p[0] - SPLIT) < 0.05 && Math.abs(e.es) < 0.1 ? mat.stone : mat.concrete);
    }
  }
  function edge(e, m) {
    const base = Math.max(e.low - 0.4, Y0 + LID + 0.05);
    // The Level 5 lobby's doors to the Chan Centre forecourt open through this wall.
    const u = (L5_DOOR.s - e.p[0]) * e.es + (L5_DOOR.t - e.p[1]) * e.et, off = Math.abs((L5_DOOR.s - e.p[0]) * e.ns + (L5_DOOR.t - e.p[1]) * e.nt);
    if (off < 0.5 && u > -L5_DOOR.w / 2 && u < e.len + L5_DOOR.w / 2) {
      const u0 = Math.max(0, u - L5_DOOR.w / 2 - 0.1), u1 = Math.min(e.len, u + L5_DOOR.w / 2 + 0.1), top = Y0 + LEVELS[L.L5] + L5_DOOR.h;
      run(e, 0, u0, base, plazaTop, m);
      run(e, u0, u1, top, plazaTop, m);
      run(e, u1, e.len, base, plazaTop, m);
    } else run(e, 0, e.len, base, plazaTop, m);
    rail(e.p[0] + e.ns * 0.18, e.p[1] + e.nt * 0.18, e.q[0] + e.ns * 0.18, e.q[1] + e.nt * 0.18, plazaTop);
  }

  // The lift kiosk on the plaza (elevator stop 6): glass on dark posts, its door on the west face, a flat roof.
  shed(KIOSK, Y0 + DECKS[1].y, Y0 + KIOSK_TOP, { face: 't+', at: 8.5, w: 1.4 }, true);
  // The exit stair's head house on the garden: concrete with a steel door onto the foot of the 27-step stair.
  shed(W_CORE, Y0 + W_FLOOR, Y0 + W_TOP, { face: 's+', at: W_DOOR.t, w: W_DOOR.w }, false);

  function shed([s0, s1, t0, t1], y0, y1, door, glass) {
    const sides = [
      { p: [s0, t0], q: [s1, t0], face: 't-' }, { p: [s1, t0], q: [s1, t1], face: 's+' },
      { p: [s1, t1], q: [s0, t1], face: 't+' }, { p: [s0, t1], q: [s0, t0], face: 's-' },
    ];
    for (const sd of sides) {
      const len = Math.hypot(sd.q[0] - sd.p[0], sd.q[1] - sd.p[1]), es = (sd.q[0] - sd.p[0]) / len, et = (sd.q[1] - sd.p[1]) / len;
      const e = { p: sd.p, len, es, et, ns: et, nt: -es };
      const at = sd.face === door.face ? Math.abs(door.at - (es ? sd.p[0] : sd.p[1])) : null;
      const pieces = at == null ? [[0, len]] : [[0, at - door.w / 2 - 0.05], [at + door.w / 2 + 0.05, len]];
      const m = glass ? mat.glass : mat.concrete, thick = glass ? 0.06 : 0.25, off = glass ? 0.12 : 0;
      for (const [u0, u1] of pieces) run(e, u0, u1, y0, y1, m, { off: -thick - off, thick, collide: false });
      for (const [u0, u1] of pieces) if (u1 - u0 > 0.05) {
        const um = (u0 + u1) / 2, s = e.p[0] + e.es * um - e.ns * 0.15, t = e.p[1] + e.et * um - e.nt * 0.15;
        solid(s, t, (u1 - u0) / 2, 0.15, y0, y1, -Math.atan2(et, es));
      }
      if (at != null) {
        run(e, at - door.w / 2 - 0.05, at + door.w / 2 + 0.05, y0 + 2.6, y1, glass ? mat.metal : mat.concrete, { off: -0.25, thick: 0.25, collide: false });
        if (!glass) run(e, at - door.w / 2, at + door.w / 2, y0, y0 + 2.6, mat.door, { off: -0.2, thick: 0.05, collide: false });
      }
    }
    if (glass) for (const [s, t] of [[s0, t0], [s1, t0], [s1, t1], [s0, t1]]) put(mat.metal, 0.14, y1 - y0, 0.14, s + (s === s0 ? 0.07 : -0.07), (y0 + y1) / 2, t + (t === t0 ? 0.07 : -0.07));
    put(glass ? mat.metal : mat.coping, s1 - s0 + 0.3, 0.25, t1 - t0 + 0.3, (s0 + s1) / 2, y1 + 0.125, (t0 + t1) / 2);
    solid((s0 + s1) / 2, (t0 + t1) / 2, (s1 - s0) / 2 + 0.15, (t1 - t0) / 2 + 0.15, y1, y1 + 0.25);
  }
}

const pairs = (r) => Array.from({ length: r.length / 2 }, (_, i) => [r[i * 2], r[i * 2 + 1]]);

/** The footprint's Marine Drive chain from its north-east to its north-west corner, reversed so the forecourt winds one way. */
function ringChain(r) {
  const pts = pairs(r), i0 = pts.findIndex(([s, t]) => Math.abs(s + 51.79) < 0.2 && Math.abs(t + 24.67) < 0.2), i1 = pts.findIndex(([s, t]) => Math.abs(s + 51.9) < 0.2 && Math.abs(t - APRON[3]) < 0.2);
  const out = [];
  for (let i = i1; ; i = (i + 1) % pts.length) {
    out.push(pts[i]);
    if (i === i0) break;
  }
  return out;
}

/** Rects covering a polygon: its bounding rect sliced in 1 m strips, each trimmed to the polygon. */
function cover(poly) {
  const ps = pairs(poly), s0 = Math.min(...ps.map((p) => p[0])), s1 = Math.max(...ps.map((p) => p[0])), out = [];
  for (let s = s0; s < s1 - 0.01; s += 1) {
    const a = s, b = Math.min(s1, s + 1), m = (a + b) / 2, xs = [];
    for (let i = 0; i < ps.length; i++) {
      const [p, q] = [ps[i], ps[(i + 1) % ps.length]];
      if ((p[0] - m) * (q[0] - m) > 0 || p[0] === q[0]) continue;
      xs.push(p[1] + ((q[1] - p[1]) * (m - p[0])) / (q[0] - p[0]));
    }
    xs.sort((u, v) => u - v);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      out.push([a, b, xs[k], xs[k + 1]]);
    }
  }
  return out.filter((r) => r[3] - r[2] > 0.05);
}
