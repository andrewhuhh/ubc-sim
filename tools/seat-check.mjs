// Seat check: a seated avatar rides its vehicle rigidly and sits inside it.
// 1. Transforms: two clients (each with its own vehicles, Driving and a copy of the main.js frame loop, swapping
//    states once a frame) share a car and a motorcycle on a slope: one drives a turn, the other rides along. At 30, 60,
//    144 Hz and a jittery rate, after every frame each seated avatar (the local driver, the local passenger in the remote
//    driver's car, the remote driver and the remote passenger) has exactly the transform its vehicle was drawn with
//    times its seat offset, and the passenger's copy of the vehicle is where the driver's is.
// 2. Fit: in every seat of every vehicle kind the posed avatar's hips rest on the seat, its soles on the floor, and in
//    cars and buses its head stays under the roof.
// node tools/seat-check.mjs
import assert from 'node:assert/strict';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const THREE_URL = pathToFileURL(path.join(ROOT, 'vendor/three.module.min.js')).href;
register('data:text/javascript,' + encodeURIComponent('export async function resolve(s, c, n) { return n(s === "three" ? ' + JSON.stringify(THREE_URL) + ' : s, c); }'));

const mem = new Map();
const any = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any),
  apply: () => any,
  construct: () => any,
  set: () => true,
});
Object.assign(globalThis, {
  location: { search: '', hostname: 'localhost', href: 'http://localhost/' },
  localStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) },
  window: globalThis, document: any, addEventListener() {}, innerWidth: 1280, innerHeight: 720, matchMedia: () => any, requestAnimationFrame() {},
});

const src = (p) => import(pathToFileURL(path.join(ROOT, 'src', p)).href);
const THREE = await import(THREE_URL);
const { FixedStep, Track, STEP } = await src('core/fixedstep.js');
const { Driving } = await src('player/driving.js');
const { Avatar } = await src('player/avatar.js');
const { addVehicles, TYPES } = await src('world/vehicles.js');

let checks = 0;
const check = (name, fn) => { fn(); checks++; console.log('ok  ' + name); };

const ground = (x, z) => 0.06 * x + 0.1 * Math.sin(z * 0.15);
const CAR = 0, MOTO = 1;

function client(id) {
  const group = new THREE.Group();
  const vehicles = addVehicles({ vehicles: { car: [0, 0, 0], bus: [] } }, group, (m) => m, { moto: [{ x: 30, z: 0, a: 0, n: 1 }] });
  const mesh = group.children.find((o) => o.name === 'vehicles');
  const P = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: 0, grounded: true, air: 0 };
  const avatar = { root: new THREE.Object3D(), queue() {} };
  const others = new Map();
  const drive = new Driving({
    player: P, avatar, vehicles, selfId: id, physics: { groundAt: (x, z) => ground(x, z), resolve() {} }, water: () => null,
    open: () => true, busy: () => false, clubGear: { active: false }, sound: {}, tip() {}, toast() {}, send() {}, bail() {},
    players: { avatarOf: (pid) => others.get(pid) },
  });
  Object.assign(drive, { collide() {}, allowed: () => true });
  for (const it of vehicles.items) {
    it.y = ground(it.x, it.z);
    vehicles.pose(it);
  }
  const root = new Track((v) => {
    v.length = 0;
    v.push(avatar.root.position.x, avatar.root.position.y, avatar.root.position.z, ...avatar.root.quaternion.toArray());
  }, (v) => {
    avatar.root.position.set(v[0], v[1], v[2]);
    avatar.root.quaternion.set(v[3], v[4], v[5], v[6]);
  }, { quat: 3 });
  return { id, vehicles, mesh, P, avatar, others, drive, root, cars: new Map(), clock: new FixedStep(), peers: new Map() };
}

const carFields = (it) => new Track((v) => {
  v.length = 0;
  v.push(it.x, it.y, it.z, it.a, it.pitch, it.roll);
}, (v) => {
  [it.x, it.y, it.z, it.a, it.pitch, it.roll] = v;
}, { angles: [3] });

/** main.js's frame() for what a seat needs, in its order. */
function frame(C, elapsed, side) {
  const { drive, vehicles, clock, cars } = C;
  C.root.restore();
  for (const it of cars.keys()) vehicles.place(it);
  drive.syncRemote(C.peers);
  const n = clock.advance(elapsed);
  for (let i = 0; i < n; i++) {
    if (i === n - 1) {
      C.root.begin();
      const live = drive.it ? [drive.it] : [];
      for (const it of cars.keys()) if (!live.includes(it)) cars.delete(it);
      for (const it of live) (cars.get(it) || cars.set(it, carFields(it)).get(it)).begin();
    }
    drive.step(STEP, drive.idx ? 0 : 1, drive.idx ? 0 : side, false);
  }
  if (n) {
    C.root.end();
    for (const t of cars.values()) t.end();
  }
  C.root.show(clock.alpha);
  for (const [it, t] of cars) t.lend(clock.alpha, () => vehicles.place(it));
  for (const [pid, p] of C.peers) C.others.get(pid).root.position.set(p.state.x, p.state.y, p.state.z);
  drive.attach();
}

const state = (C) => ({ mode: 'drive', x: C.P.pos.x, y: C.P.pos.y, z: C.P.pos.z, heading: C.P.heading, vx: C.drive.vx, vz: C.drive.vz, drive: C.drive.net.map((v, i) => (i === 3 || i === 4 ? Math.round(v * 100) / 100 : v)) });

const drawn = new THREE.Matrix4(), want = new THREE.Vector3(), wq = new THREE.Quaternion(), ws = new THREE.Vector3();
/** How far (m, rad) `obj` is from seat `i` of `it` as the vehicle's mesh was drawn. */
function gap(C, obj, it, i) {
  C.mesh.getMatrixAt(it.id, drawn);
  const seat = it.T.seats[i];
  want.set(seat.x, seat.y + 0.04, seat.z).applyMatrix4(drawn);
  drawn.decompose(ws, wq, ws);
  return [obj.position.distanceTo(want), obj.quaternion.angleTo(wq)];
}

function ride(slot, frames) {
  const A = client('a'), B = client('b');
  A.others.set('b', { root: new THREE.Object3D() });
  B.others.set('a', { root: new THREE.Object3D() });
  A.drive.enter(A.vehicles.items[slot], 0);
  B.drive.enter(B.vehicles.items[slot], 1);
  let worst = 0, apart = 0, turned = 0, tilt = 0, sent = null;
  for (const dt of frames) {
    frame(A, dt, 0.8);
    frame(B, dt, 0);
    for (const [C, R, seat, other] of [[A, A.avatar.root, 0], [B, B.avatar.root, 1], [A, A.others.get('b').root, 1, 'b'], [B, B.others.get('a').root, 0, 'a']]) {
      if (other && !C.peers.has(other)) continue;
      const [d, q] = gap(C, R, C.vehicles.items[slot], seat);
      worst = Math.max(worst, d, q);
    }
    const a = A.vehicles.items[slot], b = B.vehicles.items[slot];
    if (sent && B.drive.remote.has('a')) apart = Math.max(apart, Math.hypot(sent.x - b.x, sent.y - b.y, sent.z - b.z));
    A.peers.set('b', { state: state(B) });
    B.peers.set('a', { state: state(A) });
    sent = { x: a.x, y: a.y, z: a.z };
    turned = a.a;
    tilt = Math.max(tilt, Math.abs(a.pitch) + Math.abs(a.roll));
  }
  return { worst, apart, turned, tilt, A, B };
}

const fixed = (hz) => Array.from({ length: 3 * hz }, () => 1 / hz);
let seed = 11;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const rates = { '30 Hz': fixed(30), '60 Hz': fixed(60), '144 Hz': fixed(144), '70-160 Hz jitter': Array.from({ length: 300 }, () => 1 / 160 + rand() * (1 / 70 - 1 / 160)) };

for (const [label, slot] of [['car', CAR], ['motorcycle', MOTO]]) {
  check(label + ': driver and passenger, local and remote, sit exactly where the drawn ' + label + ' puts them at every rate', () => {
    for (const [name, frames] of Object.entries(rates)) {
      const r = ride(slot, frames);
      assert.ok(Math.abs(r.turned) > 0.3 && r.tilt > 0.02, name + ': the ' + label + ' turned on the slope');
      assert.ok(r.B.drive.remote.has('a') && r.A.drive.remoteSeat.has('b'), name + ': each client sees the other seated');
      assert.ok(r.worst < 1e-3, name + ': seated avatar off its seat by ' + r.worst.toFixed(4));
      assert.ok(r.apart < 0.03, name + ": the passenger's copy is " + r.apart.toFixed(3) + " m from where the driver's state put it");
    }
  });
}

check('a remote driver who got off this frame is left where their own stream put them, not pulled back to the seat', () => {
  const { B } = ride(CAR, fixed(60).slice(0, 60)), av = B.others.get('a').root;
  assert.ok(B.drive.remote.has('a'), 'B still has the driver seated from the last sync');
  B.peers.set('a', { state: { ...B.peers.get('a').state, mode: 'ride', drive: null } });
  av.position.set(1, 2, 3);
  B.drive.attach();
  assert.deepEqual(av.position.toArray(), [1, 2, 3]);
});

check('E at any seat of an empty vehicle takes the driver\'s seat (not of another player\'s own car); U still rides along; an occupied driver\'s seat leaves the passenger seat', () => {
  const C = client('a'), { drive, P } = C, kinds = TYPES.filter((T) => T.seats.length > 1);
  const items = kinds.map((T, k) => ({ T, slot: 900 + k, x: 0, y: 0, z: 0, a: 0.4, driver: null, pax: [], paint: 0 }));
  assert.ok(['sedan', 'bus', 'motorcycle', 'rowboat', 'motorboat'].every((k) => kinds.some((T) => T.kind === k)), 'every kind with passengers is covered');
  for (const it of items) {
    C.vehicles.near = (x, z, fn) => fn(it);
    it.T.seats.forEach((seat, i) => {
      drive.local(it, seat.board[0], seat.board[1], P.pos);
      P.pos.y = it.y;
      it.driver = null;
      drive.scan();
      assert.equal(drive.cand, it, it.T.kind + ' seat ' + i + ': no vehicle in reach');
      assert.equal(drive.candSeat, 0, it.T.kind + ': E at seat ' + i + "'s door of an empty vehicle takes seat " + drive.candSeat);
      if (i) assert.ok(drive.paxCand === it && drive.paxSeat > 0 && /Ride along/.test(drive.prompt), it.T.kind + ': U no longer rides along from seat ' + i + "'s door");
      if (i) {
        Object.assign(it, { own: true, mine: false });
        drive.scan();
        assert.ok(drive.candSeat > 0, it.T.kind + ": someone else's own car offers its driver's seat from seat " + i + "'s door");
        Object.assign(it, { own: false, mine: false });
      }
      it.driver = 'b';
      drive.scan();
      if (i) assert.ok(drive.cand === it && drive.candSeat > 0, it.T.kind + ': with a driver, seat ' + i + "'s door offers seat " + drive.candSeat);
      it.driver = null;
    });
  }
});

check('two players boarding an empty car at once: one drives, the other is moved to a free seat; a late claim on a held driver\'s seat rides along', () => {
  for (const late of [false, true]) {
    const A = client('a'), B = client('b'), net = [];
    for (const [C, other] of [[A, 'b'], [B, 'a']]) {
      C.drive.ctx.send = (t, d, to) => to === other && net.push([C === A ? B : A, t, d, C.id]);
      C.peers.set(other, { state: { x: 0, y: 0, z: 0 } });
      C.drive.syncRemote(C.peers);
    }
    const flush = () => { for (let k = 0; k < 6 && net.length; k++) for (const [C, t, d, from] of net.splice(0)) if (t === 'seat') C.drive.claim(d, from); };
    B.drive.enter(B.vehicles.items[CAR], 0);
    if (late) {
      flush();
      B.drive.sat -= 1000;
    }
    A.drive.enter(A.vehicles.items[CAR], 0);
    flush();
    assert.deepEqual([A.drive.idx, B.drive.idx].sort(), [0, 1], (late ? 'late: ' : '') + 'seats ' + A.drive.idx + ' and ' + B.drive.idx);
    if (late) assert.equal(B.drive.idx, 0, 'the driver seated first was moved by a late claim');
  }
});

const posed = (seat) => {
  const av = new Avatar();
  for (let i = 0; i < 240; i++) av.animate(1 / 60, seat.pose ?? 'sit', 0, { vy: 0, floor: seat.floor, lean: seat.lean });
  av.root.position.set(seat.x, seat.y, seat.z);
  av.root.updateMatrixWorld(true);
  let lo = Infinity, hi = -Infinity;
  const v = new THREE.Vector3();
  av.root.traverse((o) => {
    if (!o.isSkinnedMesh || !o.visible) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld);
      lo = Math.min(lo, v.y);
      hi = Math.max(hi, v.y);
    }
  });
  return { lo, hi, hip: av.hips.getWorldPosition(v).y };
};

check('every seat of every vehicle kind: hips on the seat, soles on or above the floor, heads under car and bus roofs', () => {
  const bad = [];
  for (const T of TYPES) {
    const seen = new Set();
    T.seats.forEach((seat, i) => {
      const key = [seat.pose, seat.y, seat.floor, seat.lean].join();
      if (seen.has(key)) return;
      seen.add(key);
      const p = posed(seat), name = T.kind + ' seat ' + i;
      if (seat.cy != null && Math.abs(p.hip - (seat.cy + 0.08)) > 0.035) bad.push(name + ': hips ' + (p.hip - seat.cy).toFixed(2) + ' m above the cushion centre');
      if (seat.floor != null && p.lo < seat.y + seat.floor - 0.01) bad.push(name + ': soles ' + (seat.y + seat.floor - p.lo).toFixed(2) + ' m through the floor');
      if ((T.cls === 'car' || T.cls === 'bus') && seat.kind !== 'bed' && p.hi > T.H + 0.01) bad.push(name + ': head ' + (p.hi - T.H).toFixed(2) + ' m through the roof');
    });
  }
  assert.deepEqual(bad, []);
});

check('bench idles plant the supporting foot, cycle through all props, and clear them when standing', () => {
  for (const build of ['slim', 'broad']) {
    const av = new Avatar({ build }), seen = new Set(), ankle = new THREE.Vector3();
    for (let frame = 0; frame < 50 * 30; frame++) {
      av.animate(1 / 30, 'sit', 0, { bench: true });
      if (frame < 30) continue;
      assert.ok(Math.abs(av.feet[0].getWorldPosition(ankle).y - 0.07) < 0.005);
      if (av.feet[1].getWorldPosition(ankle).y > 0.55) seen.add('cross');
      for (const [kind, prop] of Object.entries(av.benchProps)) {
        if (prop.parent === av.body) seen.add(kind);
      }
    }
    assert.deepEqual(seen, new Set(['book', 'phone', 'cup', 'cross']));
    av.animate(1 / 30, 'walk', 2);
    assert.ok(Object.values(av.benchProps).every((prop) => !prop.parent));
  }
});

console.log(checks + ' seat checks passed');
