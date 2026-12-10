import * as THREE from 'three';
import { colliders } from '../world/colliders.js';

// Lifts: a shaft with styled landing fronts on every floor it serves (Room.lift draws them, with the shaft's colliders,
// a gate collider in each doorway and the slabs holed over the shaft), and a car behind them. The doors and the cars
// move (LiftBank, one per open interior): E at a landing's call plate brings the car and slides its doors open, the
// player walks in, E inside picks the floor (the first press takes the floor on the prompt, each press after steps to
// the next), the doors close after a moment and the car carries the player there (Interiors.hold holds them meanwhile),
// opens and closes again once nobody is in the way. Everything that moves is two instanced draws per interior on its
// prop material: the cars, and the door leaves with the lit call buttons and the floor indicator's marker.

/** Dimensions (m): the shaft's outer width and depth behind the landing face, its walls, the door opening, the car's inside height. */
export const LIFT = { w: 2.0, depth: 1.9, wall: 0.1, door: 1.0, doorH: 2.15, carH: 2.4 };
/**
 * Timings (s) and reaches (m): slide, doors opening or closing; open, how long they stay open with nobody in the way;
 * dwell, from the last floor press to the doors closing; base and perM, a ride's length (base plus perM a metre);
 * reach, how far in front of the doors the call plate answers; floor, the car floor's lift over the slab it rests at.
 */
export const RIDE = { slide: 0.9, open: 5, dwell: 1.4, base: 1.6, perM: 0.11, reach: 1.6, floor: 0.012 };

const C = { trim: '#a3a9b0', leaf: '#c6cbd0', plate: '#2a2e33', ring: '#dfe6ec', dot: '#46505b', screen: '#1b1f24', floor: '#3e4147', ceiling: '#dcd9d2', steel: '#b4b9be', wood: '#a7774c', kick: '#6c7177', rail: '#e2e5e8' };
/** Instance colours: a button at rest and lit, the indicator's marker (over 1, so they read as lit on the prop material). */
const DIM = new THREE.Color('#3b4046'), LIT = new THREE.Color(2.4, 1.6, 0.45), MARK = new THREE.Color(2.4, 1.5, 0.4), LEAF = new THREE.Color(C.leaf);
/** Instances per lift: two car leaves, then per floor served two landing leaves, the call button and the indicator marker. */
const PER = 4;
const UP = new THREE.Vector3(0, 1, 0);

const hw = LIFT.w / 2, iw = hw - LIFT.wall, ci = iw - 0.03, cb = -LIFT.depth + LIFT.wall + 0.03, cf = -LIFT.wall - 0.03;

/** (s, t) of the point u along the front and v out of it (toward the landing) in lift l's frame. */
export const liftAt = (l, u, v) => [l.s + u * l.c + v * l.n, l.t - u * l.n + v * l.c];
/** (u, v) of (s, t) in lift l's frame. */
export function liftUV(l, s, t) {
  const ds = s - l.s, dt = t - l.t;
  return [ds * l.c - dt * l.n, ds * l.n + dt * l.c];
}

/** The floor a car waits at when an interior opens: the door level's, if it serves it, else its lowest. */
export const liftHome = (room, l) => Math.max(0, l.levels.findIndex((f) => Math.abs(room.ly(f)) < 0.01));

/**
 * Lays out a lift for Room.lift: the landing face's middle at (s, t) on the floor, the landing toward local +z turned
 * rot (as a box's d runs), the shaft behind it. levels: the floors it serves; clad: the shaft's and fronts' wall colour;
 * head: how high (m) the shaft rises over its top floor (to that floor's ceiling by default). Returns the lift's record (Room.lifts).
 */
export function liftShaft(room, s, t, rot, levels, { clad = '#5b6168', head = null } = {}) {
  const l = { s, t, rot, c: Math.cos(rot), n: Math.sin(rot), levels, gates: {} };
  const { depth, wall, door, doorH } = LIFT, lo = room.ly(levels[0]), top = head == null ? room.top(levels.at(-1)) : room.ly(levels.at(-1)) + head, H = top - lo;
  const paint = [], glow = [];
  const put = (list, w, h, d, color, u, y, v) => {
    const [bs, bt] = liftAt(l, u, v);
    list.push([w, h, d, color, bs, y, bt, rot]);
  };
  const solid = (w, y0, y1, d, u, v) => {
    const [bs, bt] = liftAt(l, u, v);
    return room.solid(bs, bt, y0, y1, w, d, rot);
  };
  // The shaft: its sides and back, the front either side of the openings and over each up to the next floor served.
  for (const sd of [-1, 1]) {
    put(paint, wall, H, depth, clad, sd * (hw - wall / 2), lo + H / 2, -depth / 2);
    solid(wall, lo, top, depth, sd * (hw - wall / 2), -depth / 2);
    const jw = iw - door / 2, ju = sd * (door / 2 + jw / 2);
    put(paint, jw, H, wall, clad, ju, lo + H / 2, -wall / 2);
    solid(jw, lo, top, wall, ju, -wall / 2);
  }
  put(paint, 2 * iw, H, wall, clad, 0, lo + H / 2, -depth + wall / 2);
  solid(2 * iw, lo, top, wall, 0, -depth + wall / 2);
  levels.forEach((f, k) => {
    const y = room.ly(f), y1 = k + 1 < levels.length ? room.ly(levels[k + 1]) : top;
    if (y1 - y - doorH > 0.02) {
      put(paint, door, y1 - y - doorH, wall, clad, 0, (y + doorH + y1) / 2, -wall / 2);
      solid(door, y + doorH, y1, wall, 0, -wall / 2);
    }
    l.gates[f] = solid(door, y, y + doorH, wall, 0, -wall / 2);
    // The landing front: a steel frame and sill, the call plate with its lit ring, the floor indicator's dots.
    for (const sd of [-1, 1]) put(paint, 0.07, doorH + 0.07, 0.05, C.trim, sd * (door / 2 + 0.035), y + (doorH + 0.07) / 2, 0.025);
    put(paint, door + 0.14, 0.07, 0.05, C.trim, 0, y + doorH + 0.035, 0.025);
    put(paint, door + 0.14, 0.012, 0.14, C.trim, 0, y + 0.006, -0.02);
    put(paint, 0.11, 0.26, 0.02, C.plate, door / 2 + 0.3, y + 1.1, 0.01);
    put(glow, 0.06, 0.06, 0.012, C.ring, door / 2 + 0.3, y + 1.1, 0.022);
    put(paint, 0.5, 0.13, 0.02, C.screen, 0, y + doorH + 0.24, 0.01);
    levels.forEach((_, j) => put(glow, 0.035, 0.035, 0.01, C.dot, dotU(levels.length, j), y + doorH + 0.24, 0.022));
  });
  room.boxesGeo(paint);
  room.boxesGeo(glow, 'glow');
  // The slabs over the shaft above its lowest floor are open: the car's floor is the floor there (LiftBank.ground). A
  // turned shaft can't hole the slabs (holes are square-on rects): its quad opens them in Room.holed and their drawn
  // pieces over it are cut out (Room.building, clip.js cutOut).
  if (Math.abs(Math.sin(2 * rot)) >= 1e-6) {
    l.quad = [[-iw, -depth + wall], [iw, -depth + wall], [iw, -wall], [-iw, -wall]].flatMap(([u, v]) => liftAt(l, u, v));
    l.span = [lo + 0.01, room.ly(levels.at(-1)) + 0.01];
  } else {
    const [as, at] = liftAt(l, -iw, -depth + wall), [bs, bt] = liftAt(l, iw, -wall);
    const rect = [Math.min(as, bs), Math.max(as, bs), Math.min(at, bt), Math.max(at, bt)];
    room.levels.forEach((y, i) => { if (y > lo + 0.01 && y <= room.ly(levels.at(-1)) + 0.01) room.hole(i, rect); });
  }
  return l;
}

/** Where floor j of n sits along the indicator (u, m). */
const dotU = (n, j) => (j - (n - 1) / 2) * 0.085;

/** The car's boxes, in the lift's frame with its floor at 0: [w, h, d, color, u, y, v, gain]. */
const CAR = [
  [2 * iw - 0.01, 0.14, LIFT.depth - 2 * LIFT.wall - 0.01, C.floor, 0, RIDE.floor - 0.07, -LIFT.depth / 2],
  [2 * ci, 0.06, cf - cb, C.ceiling, 0, LIFT.carH + 0.03, (cf + cb) / 2],
  [1.0, 0.02, 0.9, '#eef2f8', 0, LIFT.carH - 0.01, (cf + cb) / 2, 3],
  ...[-1, 1].map((sd) => [0.04, LIFT.carH, cf - cb, C.steel, sd * (ci - 0.02), LIFT.carH / 2, (cf + cb) / 2]),
  [2 * ci, LIFT.carH, 0.04, C.wood, 0, LIFT.carH / 2, cb + 0.02],
  [2 * ci - 0.1, 0.14, 0.012, C.kick, 0, 0.07, cb + 0.046],
  ...[-1, 1].map((sd) => [ci - LIFT.door / 2, LIFT.carH, 0.04, C.steel, (sd * (ci + LIFT.door / 2)) / 2, LIFT.carH / 2, cf - 0.02]),
  [LIFT.door, LIFT.carH - LIFT.doorH, 0.04, C.steel, 0, (LIFT.carH + LIFT.doorH) / 2, cf - 0.02],
  [2 * ci - 0.3, 0.04, 0.04, C.rail, 0, 0.92, cb + 0.1],
  ...[-1, 1].map((sd) => [0.03, 0.03, 0.06, C.rail, sd * (ci - 0.3), 0.92, cb + 0.06]),
  ...[-1, 1].map((sd) => [0.04, 0.04, cf - cb - 0.5, C.rail, sd * (ci - 0.1), 0.92, (cf + cb) / 2]),
  ...[-1, 1].map((sd) => [0.012, 0.14, cf - cb - 0.04, C.kick, sd * (ci - 0.046), 0.07, (cf + cb) / 2]),
  ...[-1, 1].flatMap((sd) => [-1, 1].map((k) => [0.008, LIFT.carH - 0.2, 0.012, C.kick, sd * (ci - 0.044), LIFT.carH / 2 + 0.07, (cf + cb) / 2 + (k * (cf - cb)) / 6])),
  [0.2, 0.5, 0.015, C.plate, (ci + LIFT.door / 2) / 2, 1.25, cf - 0.048],
  ...[0, 1, 2, 3].map((j) => [0.04, 0.04, 0.008, C.ring, (ci + LIFT.door / 2) / 2, 1.08 + j * 0.1, cf - 0.058, 1.4]),
];

let carGeo = null, unitGeo = null;

/** Boxes ([w, h, d, color, u, y, v, gain]) as one non-indexed geometry with position, normal and colour. */
function boxes(list) {
  const unit = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), U = unit.attributes.position.array, N = unit.attributes.normal.array, n = U.length;
  const P = new Float32Array(n * list.length), M = new Float32Array(P.length), Col = new Float32Array(P.length), c = new THREE.Color();
  list.forEach(([w, h, d, color, u, y, v, gain = 1], k) => {
    c.set(color).multiplyScalar(gain);
    for (let i = 0; i < n; i += 3) {
      P[k * n + i] = U[i] * w + u;
      P[k * n + i + 1] = U[i + 1] * h + y;
      P[k * n + i + 2] = U[i + 2] * d + v;
      M.set([N[i], N[i + 1], N[i + 2]], k * n + i);
      Col.set([c.r, c.g, c.b], k * n + i);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(M, 3));
  g.setAttribute('color', new THREE.BufferAttribute(Col, 3));
  g.computeBoundingSphere();
  return g;
}

/** The meshes a room's lifts move (shared geometries; Room.building adds them): the cars, and the leaves, buttons and markers. */
export function liftMeshes(room) {
  carGeo ||= boxes(CAR);
  unitGeo ||= boxes([[1, 1, 1, '#ffffff', 0, 0, 0]]);
  const n = room.lifts.reduce((a, l) => a + 2 + PER * l.levels.length, 0);
  const cars = new THREE.InstancedMesh(carGeo, room.materials.prop, room.lifts.length);
  const parts = new THREE.InstancedMesh(unitGeo, room.materials.prop, n);
  cars.userData = { shared: true, lifts: 'cars' };
  parts.userData = { shared: true, lifts: 'parts' };
  const box = new THREE.Box3(), p = new THREE.Vector3();
  for (const l of room.lifts) {
    for (const [u, v] of [[-hw, 0.2], [hw, 0.2], [-hw, -LIFT.depth], [hw, -LIFT.depth]]) {
      const [s, t] = liftAt(l, u, v);
      box.expandByPoint(p.set(s, room.ly(l.levels[0]) - 0.2, t)).expandByPoint(p.set(s, room.top(l.levels.at(-1)) + 0.2, t));
    }
  }
  for (const m of [cars, parts]) {
    m.receiveShadow = true;
    m.castShadow = false;
    m.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  }
  const bank = new LiftBank(room, { cars, parts }, 0);
  bank.pose(true);
  return [cars, parts];
}

const ease = (x) => x * x * (3 - 2 * x);

/**
 * The lifts of an open interior: their cars, doors, calls and the ride. room: its Room; meshes: { cars, parts } from
 * liftMeshes (found in a kept group by their userData); y: the world height of its door level.
 */
export class LiftBank {
  constructor(room, meshes, y) {
    this.room = room;
    this.y = y;
    this.cars = meshes.cars || null;
    this.parts = meshes.parts || null;
    this.ride = null;
    this.held = false;
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.p = new THREE.Vector3();
    this.sc = new THREE.Vector3();
    let base = 0;
    this.list = room.lifts.map((l, i) => {
      const at = liftHome(room, l), c = { l, i, base, at, y: room.ly(l.levels[at]), k: 0, mode: 'shut', timer: 0, call: -1, armed: -1, to: at, y0: 0, y1: 0, T: 1, t: 0, gate: false, lit: -2 };
      base += 2 + PER * l.levels.length;
      return c;
    });
  }

  /** Finds the lift meshes in an interior's group. */
  static of(room, group, y) {
    const cars = group.children.find((o) => o.userData.lifts === 'cars'), parts = group.children.find((o) => o.userData.lifts === 'parts');
    return new LiftBank(room, { cars, parts }, y);
  }

  /** The car's world floor height. */
  floorY(c) {
    return this.y + c.y + RIDE.floor;
  }

  /** (u, v) of a world point in lift c's frame. */
  uv(c, x, z) {
    const [s, t] = this.room.local(x, z);
    return liftUV(c.l, s, t);
  }

  /** Whether pos stands in c's car (on its floor). */
  inCar(c, pos) {
    if (Math.abs(pos.y - this.floorY(c)) > 0.6) return false;
    const [u, v] = this.uv(c, pos.x, pos.z);
    return Math.abs(u) < ci - 0.1 && v < -LIFT.wall - 0.1 && v > cb;
  }

  /** Whether pos stands in c's doorway at the floor the car is at, or close enough before it to be in the doors' way. */
  inDoor(c, pos) {
    if (Math.abs(pos.y - this.floorY(c)) > 0.6) return false;
    const [u, v] = this.uv(c, pos.x, pos.z);
    return Math.abs(u) < LIFT.door / 2 + 0.15 && v > -LIFT.wall - 0.45 && v < 0.5;
  }

  /**
   * What E does for a player at pos on floor f (a room level), or null: { c, kind, f } with kind 'call' (at a landing
   * the car isn't open at), 'ride' (in a car, f the floor E would pick), 'armed' (a floor picked, f it; E steps to the
   * next), 'closing' (its doors closing on the ride to f; E does nothing) or 'riding' (on the way to f; E does nothing).
   */
  target(pos, f) {
    if (this.ride) return { c: this.ride.c, kind: 'riding', f: this.ride.c.l.levels[this.ride.c.to] };
    for (const c of this.list) {
      const { l } = c;
      if (c.mode !== 'moving' && this.inCar(c, pos)) {
        if (c.armed >= 0) return { c, kind: c.mode === 'closing' || c.mode === 'shut' ? 'closing' : 'armed', f: l.levels[c.armed] };
        return { c, kind: 'ride', f: l.levels[(c.at + 1) % l.levels.length] };
      }
      const j = l.levels.indexOf(f);
      if (j < 0 || Math.abs(pos.y - (this.y + this.room.ly(f))) > 0.6) continue;
      const [u, v] = this.uv(c, pos.x, pos.z);
      if (v < 0 || v > RIDE.reach || Math.abs(u) > LIFT.door / 2 + 0.6) continue;
      if (c.call === j || (c.at === j && c.mode !== 'moving' && c.mode !== 'shut' && c.mode !== 'closing')) return null;
      return { c, kind: 'call', f };
    }
    return null;
  }

  /** E on a target. */
  act(a) {
    const c = a.c, j = c.l.levels.indexOf(a.f);
    if (a.kind === 'call') {
      if (c.at === j && c.mode !== 'moving') c.mode = 'opening';
      else {
        c.call = j;
        if (c.mode === 'open' && c.armed < 0) c.timer = Math.min(c.timer, 0.6);
      }
    } else if (a.kind === 'ride') {
      c.armed = j;
      c.timer = RIDE.dwell;
      if (c.mode === 'shut' || c.mode === 'closing') c.mode = 'opening';
    } else if (a.kind === 'armed') {
      const n = c.l.levels.length;
      c.armed = (c.armed + 1) % n === c.at ? (c.armed + 2) % n : (c.armed + 1) % n;
      if (c.mode === 'open') c.timer = RIDE.dwell;
    }
    return a.kind !== 'riding' && a.kind !== 'closing';
  }

  /** Sends c to served floor j (index into its levels). */
  move(c, j) {
    c.to = j;
    c.y0 = c.y;
    c.y1 = this.room.ly(c.l.levels[j]);
    c.T = RIDE.base + RIDE.perM * Math.abs(c.y1 - c.y0);
    c.t = 0;
    c.mode = 'moving';
  }

  /** Moves a car along its ride by dt; on arrival its doors open and a rider is let go. */
  advance(c, dt) {
    c.t = Math.min(c.T, c.t + dt);
    c.y = c.y0 + (c.y1 - c.y0) * ease(c.t / c.T);
    if (c.t < c.T) return;
    c.at = c.to;
    c.y = c.y1;
    c.mode = 'opening';
    if (c.call === c.at) c.call = -1;
    if (this.ride?.c === c) this.ride = null;
  }

  /** A frame: doors, cars and calls, with the player at pos; then the instances that moved. */
  update(dt, pos) {
    for (const c of this.list) this.step(c, dt, pos);
    this.held = false;
    this.pose();
  }

  step(c, dt, pos) {
    if (c.mode === 'moving') {
      if (!(this.ride?.c === c && this.held)) this.advance(c, dt);
    } else if (c.mode === 'opening') {
      c.k = Math.min(1, c.k + dt / RIDE.slide);
      if (c.k >= 1) {
        c.mode = 'open';
        c.timer = c.armed >= 0 ? RIDE.dwell : RIDE.open;
      }
    } else if (c.mode === 'open') {
      const inside = pos && this.inCar(c, pos);
      if (c.armed >= 0 && !inside) c.armed = -1;
      if (pos && this.inDoor(c, pos)) c.timer = Math.max(c.timer, 0.8);
      if (inside && c.armed < 0) c.timer = Math.max(c.timer, 1);
      c.timer -= dt;
      if (c.timer <= 0) c.mode = 'closing';
    } else if (c.mode === 'closing') {
      const inside = pos && this.inCar(c, pos);
      if (pos && this.inDoor(c, pos)) c.mode = 'opening';
      else {
        c.k = Math.max(0, c.k - dt / RIDE.slide);
        if (c.k <= 0) {
          c.mode = 'shut';
          if (c.armed >= 0 && inside) {
            const [u, v] = this.uv(c, pos.x, pos.z);
            this.ride = { c, u: Math.max(-ci + 0.35, Math.min(ci - 0.35, u)), v: Math.max(cb + 0.35, Math.min(cf - 0.3, v)) };
            this.move(c, c.armed);
          }
          c.armed = -1;
        }
      }
    }
    if (c.mode === 'shut' && c.call >= 0) {
      if (c.call === c.at) {
        c.call = -1;
        c.mode = 'opening';
      } else this.move(c, c.call);
    }
    const open = c.mode !== 'moving' && c.k > 0.8, gate = c.l.gates[c.l.levels[c.at]];
    if (open !== c.gate) {
      if (gate) open ? colliders.knock(gate) : colliders.restore(gate);
      c.gate = open;
    }
  }

  /**
   * Holds the rider in the car for one physics step of dt (main.js step, before the player moves): steps the ride,
   * stands them on the car's floor and poses the avatar standing. False when nobody rides; a rider taken elsewhere
   * (a teleport) is let go.
   */
  hold(P, avatar, dt) {
    const r = this.ride;
    if (!r) return false;
    const c = r.c, [s, t] = liftAt(c.l, r.u, r.v), [x, z] = this.room.at(s, t);
    if (Math.hypot(P.pos.x - x, P.pos.z - z) > 2 || Math.abs(P.pos.y - this.floorY(c)) > 3) {
      this.ride = null;
      return false;
    }
    this.held = true;
    if (c.mode === 'moving') this.advance(c, dt);
    P.pos.set(x, this.floorY(c), z);
    P.vel.set(0, 0, 0);
    P.grounded = true;
    P.air = 0;
    P.sprinting = false;
    if (avatar) {
      avatar.queue('idle');
      avatar.root.position.copy(P.pos);
      avatar.root.rotation.set(0, P.heading, 0);
    }
    return true;
  }

  /** The highest floor under (s, t) at or below y + step: a car's floor (world h otherwise). */
  ground(s, t, y, h, step) {
    for (const c of this.list) {
      const [u, v] = liftUV(c.l, s, t), top = this.floorY(c);
      if (Math.abs(u) < hw - LIFT.wall && v < -LIFT.wall && v > -LIFT.depth + LIFT.wall && top <= y + step && top > h) h = top;
    }
    return h;
  }

  /** The lowest car ceiling over (s, t) at or above y (world c otherwise). */
  ceiling(s, t, y, cap) {
    for (const c of this.list) {
      const [u, v] = liftUV(c.l, s, t), under = this.y + c.y + LIFT.carH;
      if (Math.abs(u) < hw - LIFT.wall && v < -LIFT.wall && v > -LIFT.depth + LIFT.wall && under >= y && under < cap) cap = under;
    }
    return cap;
  }

  /** Sets lift i at served floor j (a fraction: on the way to the next) with its doors k open (captures). */
  set(i, j, k) {
    const c = this.list[i], a = Math.min(Math.floor(j), c.l.levels.length - 1), b = Math.min(a + 1, c.l.levels.length - 1), y0 = this.room.ly(c.l.levels[a]);
    Object.assign(c, { at: a, to: a, y: y0 + (j - a) * (this.room.ly(c.l.levels[b]) - y0), k, mode: k > 0 ? 'open' : 'shut', timer: RIDE.open, lit: -2 });
    this.pose(true);
  }

  /** Writes the instances of every lift that moved (all with force). */
  pose(force = false) {
    const { cars, parts, m4, q, p, sc } = this;
    if (!cars || !parts) return;
    let moved = false, lit = false;
    for (const c of this.list) {
      const key = c.y * 1000 + c.k;
      if (!force && key === c.key && c.lit === c.call) continue;
      if (c.lit !== c.call) lit = true;
      c.key = key;
      c.lit = c.call;
      moved = true;
      const { l } = c, room = this.room, n = l.levels.length;
      q.setFromAxisAngle(UP, l.rot);
      const at = (u, y, v) => {
        const [s, t] = liftAt(l, u, v);
        return p.set(s, y, t);
      };
      cars.setMatrixAt(c.i, m4.compose(at(0, c.y, 0), q, sc.set(1, 1, 1)));
      const k = ease(c.k), leaf = LIFT.door / 2 + 0.01;
      for (const sd of [0, 1]) {
        const u = (sd ? 1 : -1) * (LIFT.door / 4 + k * LIFT.door * 0.48);
        parts.setMatrixAt(c.base + sd, m4.compose(at(u, c.y + LIFT.doorH / 2, cf + 0.015), q, sc.set(leaf, LIFT.doorH, 0.025)));
      }
      let frac = 0;
      for (let j = 0; j + 1 < n; j++) {
        const a = room.ly(l.levels[j]), b = room.ly(l.levels[j + 1]);
        if (c.y >= a) frac = j + Math.min(1, (c.y - a) / (b - a));
      }
      for (let j = 0; j < n; j++) {
        const y = room.ly(l.levels[j]), o = c.base + 2 + j * PER, kj = j === c.at && c.mode !== 'moving' ? k : 0;
        for (const sd of [0, 1]) {
          const u = (sd ? 1 : -1) * (LIFT.door / 4 + kj * LIFT.door * 0.48);
          parts.setMatrixAt(o + sd, m4.compose(at(u, y + LIFT.doorH / 2, -0.045), q, sc.set(leaf, LIFT.doorH, 0.035)));
        }
        parts.setMatrixAt(o + 2, m4.compose(at(LIFT.door / 2 + 0.3, y + 1.1, 0.03), q, sc.set(0.04, 0.04, 0.02)));
        parts.setMatrixAt(o + 3, m4.compose(at(dotU(n, frac), y + LIFT.doorH + 0.24, 0.03), q, sc.set(0.045, 0.045, 0.02)));
        if (force || lit) {
          parts.setColorAt(o, LEAF);
          parts.setColorAt(o + 1, LEAF);
          parts.setColorAt(o + 2, c.call === j ? LIT : DIM);
          parts.setColorAt(o + 3, MARK);
        }
      }
      if (force || lit) {
        parts.setColorAt(c.base, LEAF);
        parts.setColorAt(c.base + 1, LEAF);
      }
    }
    if (!moved) return;
    cars.instanceMatrix.needsUpdate = true;
    parts.instanceMatrix.needsUpdate = true;
    if (force || lit) parts.instanceColor.needsUpdate = true;
  }
}
