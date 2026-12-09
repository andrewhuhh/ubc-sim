import * as THREE from 'three';
import { LL, L1, L2, L3, L4, C, GRID_S, GRID_T, WING, inRect, guard, guardRect, flight, outline, ring } from './plan.js';

// The Agora: the skylit atrium on the west side, open from the Lower Level to the sawtooth roof (B+H; RJC Engineers;
// Canadian Wood Council). The Knoll steps sweep up from the Lower Agora to Level 1 at the west glass; the V stair (north)
// and a wide stair (south-east) also join the two; the "glass staircase" climbs northward along the void's east edge from
// Level 1 to Level 4 (2012 sections A500/A501, B+H 2017 section A-A, Bird). The pod is the Lev Bukhman Theatre (2601) on
// three slender steel columns, its roof the open Lev Bukhman Lounge (3601). Void and stair outlines are scaled from the
// 1:200 permit plans; the pod's size is scaled from plan A202 and section A500 (no published dimension).

/** Floor openings per level ([level, rect]); the Knoll steps and the stairs fill parts of the Level 1 opening. */
export const KNOLL = { s0: -14, s1: 14, cs: 0, ct: -80, rb: 84, rt: 96.2, tiers: 10 };
const VSTAIR = [-26, -16, -6.2, 8.4], SESTAIR = [16.5, 20.5, -2.6, 10.2];
/** The glass staircase: [rect, from level], each flight rising toward -s along the void's east edge. */
const CASCADE = [[[4, 13.5, -5.0, -2.6], L1], [[-14, -7, -5.0, -2.6], L2], [[-22, -15, -5.0, -2.6], L3]];
const VOIDS = [
  [L1, [-17, 15, -2.4, 15.2]], [L1, [-17, 13.5, -4.5, -2.4]], [L1, VSTAIR], [L1, SESTAIR],
  [L2, [-22, 15, -2.6, 21]], [L3, [-22, 12, -2.6, 21]], [L4, [-22, 6, -2.6, 23.9]],
  ...CASCADE.map(([[s0, s1], lv]) => [lv + 1, [s0, s1, -5.1, -2.6]]),
];
/** The sawtooth over the atrium and the north-west wing (the landmark's teeth), seen through the roof. */
export const SKY = [-36.5, 13.5, -2.6, 24.6];
/** The pod: centre, half-lengths along s and t, squareness, the soffit, theatre floor, lounge deck and fin top heights. */
const POD = { s: -10.5, t: 5.5, a: 9.0, b: 6.4, n: 2.6, soffit: 3.9, floor: 6.1, deck: 11.4, top: 13.1, door: -4.2 };

const knollT = (R, s) => KNOLL.ct + Math.sqrt(R * R - s * s);
/** The pod's outline t on its near (east) side at s, and its half-width along s at t offset dt. */
const podT = (s) => POD.t - POD.b * Math.max(0, 1 - Math.abs((s - POD.s) / POD.a) ** POD.n) ** (1 / POD.n);
const inPod = (s, t, pad = 0) => Math.abs((s - POD.s) / (POD.a + pad)) ** POD.n + Math.abs((t - POD.t) / (POD.b + pad)) ** POD.n < 1;

/** A plate on the pod's outline at y, reaching under its body wall so the floor meets the wall all round. */
function podSlab(room, name, y, color, under) {
  room.slab(name, null, { color, under, y, poly: outline(POD.s, POD.t, POD.a - 0.18, POD.b - 0.18, POD.n, 64).flat() });
}

/** The bowl under the pod: a flat perforated soffit and a golden band curving up to the fins, built round the outline. */
function* bowl(room, y0) {
  const pts = outline(0, 0, POD.a, POD.b, POD.n, 72), prof = [[0.9, 0], [0.95, 0.12], [0.985, 0.5], [1, 1.1], [1, POD.floor - POD.soffit - 0.1]];
  const pos = [];
  for (let j = 0; j + 1 < prof.length; j++) {
    const [k0, h0] = prof[j], [k1, h1] = prof[j + 1];
    for (let i = 0; i < pts.length; i++) {
      const [a, b] = pts[i], [c, d] = pts[(i + 1) % pts.length];
      const q = [[a * k0, h0, b * k0], [c * k0, h0, d * k0], [c * k1, h1, d * k1], [a * k1, h1, b * k1]];
      pos.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3], ...q[0], ...q[2], ...q[1], ...q[0], ...q[3], ...q[2]);
    }
    yield;
  }
  room.add(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }, C.bowl, POD.s, y0, POD.t);
  yield;
  const shape = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a * 0.9, b * 0.9)));
  room.add(() => new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2), C.perf, POD.s, y0 - 0.01, POD.t);
  yield;
  room.add(() => new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), C.perf, POD.s, y0, POD.t);
}

function* pod(room) {
  const P = POD, y1 = room.ly(L1), door = [P.door, podT(P.door)], open = (s, t) => Math.hypot(s - door[0], t - door[1]) < 1.25;
  for (const [s, t] of [[-15.5, 3.0], [-6.0, 3.3], [-11.0, 9.6]]) room.cyl(s, t, room.ly(LL), 0.2, P.soffit - room.ly(LL), C.steel, { solid: true, seg: 12 });
  yield* bowl(room, y1 + P.soffit);
  yield;
  // The dark body and its curved inner wall: the theatre's walls below the deck, the lounge's parapet above it.
  ring(room, outline(P.s, P.t, P.a - 0.25, P.b - 0.25, P.n, 64), y1 + P.floor - 0.1, P.top - P.floor - 0.1, C.body, { thick: 0.2, open });
  yield;
  ring(room, outline(P.s, P.t, P.a - 0.42, P.b - 0.42, P.n, 64), y1 + P.deck + 1.05, 0.08, C.woodLight, { thick: 0.22, open, solid: false });
  const fins = outline(P.s, P.t, P.a, P.b, P.n, 150);
  for (let i = 0; i < fins.length; i++) {
    if (i % 30 === 0) yield;
    const [s, t] = fins[i];
    if (open(s, t)) continue;
    const [c, d] = fins[(i + 1) % fins.length];
    room.box(s, t, y1 + P.floor - 0.2, 0.07, P.top - P.floor + 0.2, 0.34, C.fin, { rot: Math.atan2(-(d - t), c - s) });
  }
  yield;
  // Lev Bukhman Theatre (2601): a black box with a dark floor and blackout curtain, entered through a red-lined portal.
  podSlab(room, 'theatre', y1 + P.floor, '#3a3230', C.perf);
  for (const ds of [-1.25, 1.25]) room.box(door[0] + ds, door[1] + 0.3, y1 + P.floor, 0.22, 2.9, 1.4, '#c22a26', { solid: true });
  room.box(door[0], door[1] + 0.25, y1 + P.floor + 2.9, 2.72, 0.35, 0.7, '#c22a26');
  room.box(door[0], door[1] + 0.55, y1 + P.floor + 0.004, 2.3, 0.008, 0.6, '#9e1e1c');
  room.box(P.s, P.t + P.b - 0.9, y1 + P.floor, 8, P.deck - P.floor - 0.4, 0.06, '#1b1a1c');
  room.slab('stage', [P.s - 3.5, P.s + 3.5, P.t + 2.6, P.t + P.b - 1.1], { color: '#262426', under: '#262426', y: y1 + P.floor + 0.4 });
  room.box(P.s, P.t + 2.6, y1 + P.floor, 7, 0.4, 0.06, '#1b1a1c', { solid: true });
  yield;
  for (let r = 0; r < 4; r++) for (let s = P.s - 4.2; s <= P.s + 4.2; s += 0.6) room.prop('nestChair', s, P.t - 3.2 + r * 1.1, L2, { rot: Math.PI, color: '#1f1f22', solid: false });
  yield;
  room.light(P.s, P.t - 1, L2, { power: 0.3, color: '#ffd9a8', range: 8, w: 0.4, d: 0.4 });
  room.label(L2, [P.s - P.a, P.s + P.a, P.t - P.b, P.t + P.b], 'Lev Bukhman Theatre');
  // Its bridge from the Level 2 walkway, and the short curved stair from the Level 3 walkway onto the lounge.
  const near = door[1] + 0.45;
  room.slab('podBridge', [door[0] - 1.1, door[0] + 1.1, -2.7, door[1] + 1.0], { color: C.carpet, under: C.woodLight, y: y1 + P.floor + 0.006 });
  for (const ds of [-1.1, 1.1]) guard(room, y1 + P.floor, door[0] + ds, -2.6, door[0] + ds, near - 0.3);
  flight(room, [door[0] - 1.1, door[0] + 1.1, -2.6, near], room.ly(L3), y1 + P.deck, '+t', { soffit: C.slate });
  yield;
  // Lev Bukhman Lounge (3601): charcoal carpet, grey curved sofas, red armchairs and bean bags under the skylights.
  podSlab(room, 'lounge', y1 + P.deck, C.lounge, '#3a3230');
  for (let k = 0; k < 7; k++) {
    const th = Math.PI * (0.3 + k * 0.2), s = P.s + Math.cos(th) * 5.6, t = P.t + Math.sin(th) * 3.6;
    room.box(s, t, y1 + P.deck, 1.7, 0.45, 0.8, '#8a8e94', { rot: -th + Math.PI / 2, solid: true });
  }
  for (const [ds, dt] of [[-2, -1], [0, -1.4], [2, -1], [-3.5, 1.5], [3.5, 1.5]]) room.prop('nestChair', P.s + ds, P.t + dt, L2, { y: P.deck - P.floor, color: C.red, rot: Math.PI });
  for (const [ds, dt] of [[-1, 1.2], [1.2, 1.6], [0, 0.3]]) room.cyl(P.s + ds, P.t + dt, y1 + P.deck, 0.45, 0.35, C.red, { seg: 12, solid: true });
  room.label(L3, [P.s - P.a, P.s + P.a, P.t - P.b, P.t + P.b], 'Lev Bukhman Lounge');
}

/** The Knoll steps: concrete tiers with blonde-wood seat tops and LED-lit nosings, walked as ramps strip by strip. */
function* knoll(room) {
  const K = KNOLL, y0 = room.ly(LL), y1 = room.ly(L1), rise = (y1 - y0) / K.tiers, run = (K.rt - K.rb) / K.tiers;
  for (let s = K.s0; s < K.s1 - 0.01; s += 2) {
    const sm = s + 1, tb = knollT(K.rb, sm), tt = knollT(K.rt, sm);
    room.ramps.push({ rect: [s, s + 2, tb, tt], y0, y1, dir: '+t', thick: 0.4 });
    for (let k = 0; k < K.tiers; k++) {
      const R = K.rb + (k + 0.5) * run, t = knollT(R, sm), rot = Math.atan2(sm / Math.sqrt(R * R - sm * sm), 1), top = y0 + (k + 1) * rise - (k + 1 === K.tiers ? 0.03 : 0);
      const front = knollT(K.rb + k * run, sm);
      room.box(sm, t, top - 0.42, 2.04, 0.36, run, C.concrete, { rot, solid: true });
      room.box(sm, t + 0.08, top - 0.06, 2.0, 0.06, run - 0.2, C.woodLight, { rot, solid: true });
      room.box(sm, front + 0.04, top - 0.16, 2.0, 0.03, 0.03, C.led, { rot, mat: 'glow' });
      if (k % 5 === 4) yield;
    }
  }
  // Concrete cheeks with glass guards along both flanks, stepping with the tiers.
  for (const s of [K.s0, K.s1]) {
    for (let k = 0; k < K.tiers; k++) {
      const ta = knollT(K.rb + k * run, s), tb = knollT(K.rb + (k + 1) * run, s), top = y0 + (k + 1) * rise;
      room.box(s, (ta + tb) / 2, y0, 0.3, top - y0, tb - ta + 0.02, C.concrete);
      guard(room, top, s, ta, s, tb);
      room.solid(s, (ta + tb) / 2, y0, top + 1.1, 0.3, tb - ta);
      if (k % 5 === 4) yield;
    }
  }
}

/** The V stair north of the agora (two flights meeting at a landing, then one flight down) and the wide south-east stair. */
function* lowerStairs(room) {
  const y0 = room.ly(LL), y1 = room.ly(L1), mid = (y0 + y1) / 2, o = { soffit: C.concrete, sides: 'steel' };
  const [s0, s1, t0] = VSTAIR;
  flight(room, [s0 + 0.4, s0 + 2.7, t0, 0], mid, y1, '-t', o);
  yield;
  flight(room, [s1 - 2.7, s1 - 0.4, t0, 0], mid, y1, '-t', o);
  yield;
  room.slab('vLanding', [s0 + 0.4, s1 - 0.4, 0, 2.2], { color: C.concrete, under: C.concrete, y: mid });
  guardRect(room, mid, [s0 + 0.4, s1 - 0.4, 0, 2.2], [['e', null], ['w', -22.2, -19.8]], { steel: true });
  yield;
  flight(room, [-22.2, -19.8, 2.2, VSTAIR[3]], y0, mid, '-t', o);
  yield;
  guardRect(room, y1, VSTAIR, [['e', s0 + 0.4, s0 + 2.7], ['e', s1 - 2.7, s1 - 0.4], ['s', null]], { steel: true });
  const [a0, a1, b0, b1] = SESTAIR;
  yield;
  flight(room, [a0, a1, 4.2, b1], y0, mid, '-t', o);
  yield;
  room.slab('seLanding', [a0, a1, 2.2, 4.2], { color: C.concrete, under: C.concrete, y: mid });
  flight(room, [a0, a1, b0, 2.2], mid, y1, '-t', o);
  yield;
  guardRect(room, y1, SESTAIR, [['e', null]], { steel: true });
}

/** The glass staircase: one flight per storey, each landing on the walkway along the void's east edge. */
function* cascade(room) {
  for (const [rect, lv] of CASCADE) {
    flight(room, rect, room.ly(lv), room.ly(lv + 1), '-s');
    yield;
  }
}

/** Guards round the voids: dark steel bars on Level 1, glass above; gaps where stairs, steps and bridges land. */
function* guards(room) {
  const y1 = room.ly(L1), K = KNOLL;
  guard(room, y1, -17, VSTAIR[3], -17, 15.2, { steel: true });
  guard(room, y1, -17, 15.2, K.s0, 15.2, { steel: true });
  guard(room, y1, K.s1, 15.2, 15, 15.2, { steel: true });
  guard(room, y1, 15, -2.4, 15, 15.2, { steel: true });
  guard(room, y1, VSTAIR[1], -4.5, 13.5, -4.5, { steel: true });
  guard(room, y1, 13.5, -2.4, 15, -2.4, { steel: true });
  guard(room, y1, 13.5, -2.6, 13.5, -2.4, { steel: true });
  guard(room, y1, VSTAIR[1], VSTAIR[2], VSTAIR[1], -4.5, { steel: true });
  yield;
  // The walkway openings each flight of the glass staircase climbs through: guarded on the concourse side and at the far end.
  for (const [[s0, s1], lv] of CASCADE) {
    const y = room.ly(lv + 1);
    guard(room, y, s0, -5.1, s1, -5.1);
    guard(room, y, s1, -5.1, s1, -2.6);
  }
  for (const [lv, s0, s1] of [[L2, -22, 15], [L3, -22, 12]]) {
    const y = room.ly(lv);
    guardRect(room, y, [s0, s1, -2.6, 21], [['e', POD.door - 1.1, POD.door + 1.1]]);
    yield;
  }
  guardRect(room, room.ly(L4), [-22, 6, -2.6, 24.6], [['w', null]]);
}

/** The west glass: twin glulam columns on the 60 ft (18 m) curtain wall, from Level 1 to the roof. */
function westGlass(room) {
  const y1 = room.ly(L1), h = room.H - y1;
  for (let s = -40; s <= 7; s += 4.5) for (const ds of [-0.22, 0.22]) room.box(s + ds, 23.25, y1, 0.22, h, 0.55, C.glulam);
}

/** Glulam Warren trusses (90 ft, spanning east-west) under each tooth of the sawtooth, with white steel purlins. */
function* trusses(room) {
  const [s0, s1, t0, t1] = SKY, top = room.H - 0.35, bot = top - 1.3, pitch = (49.2 / 11);
  for (let s = -36.3 + pitch; s < s1; s += pitch) {
    if (s < s0) continue;
    room.box(s, (t0 + t1) / 2, top, 0.3, 0.32, t1 - t0, C.glulam);
    room.box(s, (t0 + t1) / 2, bot, 0.3, 0.32, t1 - t0, C.glulam);
    for (let t = t0 + 1.6; t < t1 - 0.8; t += 1.6) {
      const a = Math.round((t - t0) / 1.6) % 2 ? 0.55 : -0.55;
      room.add(() => new THREE.BoxGeometry(0.18, 1.6, 0.18).rotateX(a), C.glulam, s, (top + bot) / 2 + 0.16, t);
    }
    yield;
  }
  for (let t = t0 + 2; t < t1; t += 4) room.box((s0 + s1) / 2, t, top + 0.25, s1 - s0, 0.08, 0.08, '#f2f2ee');
}

/** Round board-formed concrete columns on the grid through the atrium and the west half, clear of the stairs and pod. */
function* columns(room) {
  const y0 = room.ly(LL), stairs = [VSTAIR, SESTAIR, ...CASCADE.map(([r]) => r)];
  for (const s of GRID_S) {
    for (const t of GRID_T.slice(1)) {
      if (inPod(s, t, 1.2) || stairs.some((r) => inRect(r, s, t, 0.6))) continue;
      const top = WING.some((r) => inRect(r, s, t)) ? room.ly(L4) - 0.3 : room.H;
      room.cyl(s, t, y0, 0.45, top - y0, C.concrete, { solid: true, seg: 18 });
    }
    yield;
  }
}

export function* atrium(room) {
  for (const [lv, rect] of VOIDS) room.hole(lv, rect);
  room.hole(room.levels.length, [SKY[0], 13, SKY[2], 23.9]);
  yield* knoll(room);
  yield* lowerStairs(room);
  yield* cascade(room);
  yield* pod(room);
  yield* guards(room);
  westGlass(room);
  yield;
  yield* trusses(room);
  yield* columns(room);
}
