import * as THREE from 'three';
import { FOOT } from './interior-props.js';

// Contact shade for an interior: soft dark pads on the floor under its furniture, round its columns and along the foot
// of its walls, drawn as one mesh that multiplies the floor below it. Interiors have no shadow casters and no ambient
// occlusion (the indoor paint takes neither), so without this everything stands on an evenly lit floor and reads as
// floating. Built from what the room's layout recorded (Room props, posts and bases), in its own frame, after it is laid.

/** Shade at the core of a pad (the floor, in linear light, is multiplied by 1 - k) and how far (m) it fades out past the edge. */
const PAD = { k: 0.8, fade: 0.32 };
const POST = { k: 0.6, fade: 0.55, n: 10 };
const BASE = { k: 0.5, fade: 0.38 };
/** Pads float this high (m) over the floor they shade. */
const LIFT = 0.006;

/** The shade's material: multiplies what is under it by its vertex colour; no depth written, no fog, untoned. */
export function shadeMaterial() {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.MultiplyBlending, premultipliedAlpha: true, side: THREE.DoubleSide, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.userData.plain = true;
  return m;
}

/**
 * A pad: the ring of points `core` (shaded k) fading to `edge` (white), plus the core filled; both rings the same length,
 * in order round, at height y.
 */
function pad(P, C, I, core, edge, y, k) {
  const n = core.length, a = P.length / 3, dark = 1 - k;
  for (const [s, t] of core) P.push(s, y, t), C.push(dark, dark, dark);
  for (const [s, t] of edge) P.push(s, y, t), C.push(1, 1, 1);
  for (let i = 1; i + 1 < n; i++) I.push(a, a + i + 1, a + i);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, c0 = a + i, c1 = a + j, e0 = a + n + i, e1 = a + n + j;
    I.push(c0, c1, e1, c0, e1, e0);
  }
}

/** A rectangle's corners, half sizes hw by hd round (s, t) turned rot, each pushed out by m along its diagonal. */
function rect(s, t, hw, hd, rot, m = 0) {
  const cs = Math.cos(rot), sn = Math.sin(rot), d = Math.SQRT1_2 * m;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const x = a * (hw + d), z = b * (hd + d);
    return [s + x * cs + z * sn, t - x * sn + z * cs];
  });
}

/** Whether local height y is on one of the room's floors or slabs. */
const onFloor = (room, y) => room.levels.some((ly) => Math.abs(y - ly) <= 0.05) || room.slabs.some((sl) => Math.abs(y - sl.y) <= 0.05);

/** Whether local height y is up to a metre over the floor below it: a dais, a deck or a stage that furniture stands on. */
const onDeck = (room, y) => room.levels.some((ly) => y > ly && y - ly <= 1);

/** The room's contact shade as one mesh on material, in the room's frame (a child of its group), or null for none. */
export function roomShade(room, material) {
  const P = [], C = [], I = [];
  for (const [kind, list] of room.props) {
    const f = FOOT[kind];
    if (!f || Math.min(f[0], f[1]) < 0.3) continue;
    const hw = f[0] / 2, hd = f[1] / 2, k = PAD.k * Math.min(1, 0.6 + f[2] / 2);
    for (const it of list) {
      if (!onFloor(room, it.y) && !onDeck(room, it.y)) continue;
      pad(P, C, I, rect(it.s, it.t, hw * 0.8, hd * 0.8, it.rot), rect(it.s, it.t, hw, hd, it.rot, PAD.fade * 2), it.y + LIFT, k);
    }
  }
  for (const p of room.posts) {
    const ring = (r) => Array.from({ length: POST.n }, (_, i) => [p.s + Math.cos((i / POST.n) * Math.PI * 2) * r, p.t + Math.sin((i / POST.n) * Math.PI * 2) * r]);
    room.levels.forEach((ly, level) => {
      if (ly < p.y - 0.05 || ly > p.y + p.h - 1.5) return;
      if (room.openings(level).some(([s0, s1, t0, t1]) => p.s > s0 && p.s < s1 && p.t > t0 && p.t < t1)) return;
      pad(P, C, I, ring(p.r), ring(p.r + POST.fade), ly + LIFT, POST.k);
    });
  }
  for (const b of room.bases) {
    if (!onFloor(room, b.y)) continue;
    for (const side of [-1, 1]) {
      const cs = Math.cos(b.rot), sn = Math.sin(b.rot), off = side * (b.thick / 2 + BASE.fade / 2), s = b.s + sn * off, t = b.t + cs * off;
      wallStrip(P, C, I, rect(s, t, b.len / 2, BASE.fade / 2, b.rot), side < 0 ? [2, 3] : [0, 1], b.y + LIFT);
    }
  }
  if (!I.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geo.setIndex(I);
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'contact shade';
  mesh.renderOrder = -1;
  return mesh;
}

/** A strip along a wall's foot: the rect's two corners on the wall's face (`near`) shaded, the other two white. */
function wallStrip(P, C, I, corners, near, y) {
  const a = P.length / 3, dark = 1 - BASE.k;
  corners.forEach(([s, t], i) => {
    const c = near.includes(i) ? dark : 1;
    P.push(s, y, t);
    C.push(c, c, c);
  });
  I.push(a, a + 2, a + 1, a, a + 3, a + 2);
}
