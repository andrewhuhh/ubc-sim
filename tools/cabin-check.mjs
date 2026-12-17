// Checks the hidden aircraft as the game wires them (src/world/crafts.js, world/craftworld.js, player/pilot.js,
// player/cabin.js) in Node, with the real terrain and trees and no browser: a player at a door is offered the seat
// (the controls first), takes it, rides rigidly in it as the craft flies (the body, the movement state and the
// first-person eye inside the cabin), cannot get out in the air, lands and gets out at the door; another player's
// seated state draws in the same seat of the craft as drawn here; and the seated frame stays inside the main thread's
// budget with the forest around the helicopter's clearing.
// Run: node tools/cabin-check.mjs
import fs from 'node:fs';
import './browserish.mjs';

const T = await import('../src/world/terrain.js');
await T.loadTerrain('data/terrain.bin');
const THREE = await import('three');
const { Physics } = await import('../src/world/physics.js');
const D = await import('../src/world/craftdata.js');
const { Crafts } = await import('../src/world/crafts.js');
const { CraftWorld } = await import('../src/world/craftworld.js');
const { Pilot } = await import('../src/player/pilot.js');
const { Cabin } = await import('../src/player/cabin.js');
const { seatRoot, seatEye } = await import('../src/player/craftpose.js');

const fails = [], notes = [];
const fail = (m) => fails.push(m);
const data = JSON.parse(fs.readFileSync('data/campus.json', 'utf8'));
const physics = new Physics({ buildings: data.buildings });
const scene = new THREE.Scene();
const crafts = new Crafts({ scene });
const world = new CraftWorld({ trees: data.trees, physics, poses: crafts.poses, players: () => [] });
crafts.world = world;
const P = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: 0, grounded: true, air: 0, seat: null, deck: null };
const queued = [];
const avatar = { root: new THREE.Object3D(), queue: (m, s, o) => queued.push([m, o]) };
const sent = [];
const net = { tid: 0, peers: new Map(), send: (t, d) => sent.push([t, d]), steer: () => {} };
let ms = 1000000;
const toasts = [];
const pilot = new Pilot({ crafts, world, net, clock: () => ms });
const cabin = new Cabin({ crafts, world, pilot, player: P, avatar, net, clock: () => ms, toast: (t) => toasts.push(t), tips: null, hint: () => '[E]', swapHint: () => '[U]', teleport: () => {}, openGround: () => true, nearestOpen: () => null });
const DT = 1 / 60;
const frame = (keys = {}) => {
  cabin.hold(keys.fwd || 0, keys.side || 0, !!keys.sprint, !!keys.jump, !!keys.crouch);
  ms += DT * 1000;
  cabin.frame(ms, DT, true, net.peers, P.pos, false);
};
crafts.update(ms, P.pos);
const W = (i, v) => new THREE.Vector3(...D.toWorld(crafts.poses[i], v.x, v.y, v.z));

for (const i of [0, 1]) {
  const kind = D.CRAFTS[i].kind, S = D.SHAPE[kind], name = D.CRAFTS[i].id;
  crafts.update(ms, P.pos);
  const d = S.doors.find((o) => o.seats.includes(0));
  const [dx, dy, dz] = D.toWorld(crafts.poses[i], d.lx, d.ly, d.lz);
  P.pos.set(dx, dy, dz);
  crafts.update(ms, P.pos);
  const t = cabin.target();
  if (!t || !/Fly/.test(t.prompt)) fail(name + ': no Fly prompt at the pilot\'s door (' + t?.prompt + ')');
  t?.act();
  if (cabin.on?.i !== i || cabin.on.seat !== 0 || pilot.on !== i) { fail(name + ': E at the door did not take the controls'); continue; }
  const y0 = crafts.poses[i].y;
  let worst = 0, eyeOut = 0, deck = true;
  const keys = kind === D.FLOAT ? { sprint: true } : { jump: true };
  const t0 = performance.now();
  let frames = 0;
  for (let k = 0; k < 60 * (kind === D.FLOAT ? 40 : 10); k++) {
    const pull = kind === D.FLOAT && crafts.speed[i] > 24 ? { fwd: -1 } : {};
    frame({ ...keys, ...pull });
    frames++;
    const want = W(i, seatRoot(kind, 0));
    worst = Math.max(worst, want.distanceTo(avatar.root.position));
    const e = D.toCraft(crafts.poses[i], ...cabin.view().eye);
    const inside = S.hull.some((b) => e[0] > b[0] && e[0] < b[3] && e[1] > b[1] && e[1] < b[4] && e[2] > b[2] && e[2] < b[5]);
    if (!inside) eyeOut++;
    if (!(P.deck && P.deck[1] === D.CABIN && P.deck[0] === i && P.deck[2] === 0)) deck = false;
  }
  const per = (performance.now() - t0) / frames;
  notes.push(name + ': seated frame ' + per.toFixed(3) + ' ms (hold + flight tick + frame)');
  if (per > 2) fail(name + ': a seated frame costs ' + per.toFixed(2) + ' ms, over 2 ms of the 4 ms guard');
  const climbed = crafts.poses[i].y - y0;
  notes.push(name + ': climbed ' + climbed.toFixed(1) + ' m; body off its seat by at most ' + worst.toFixed(3) + ' m; eye outside the cabin in ' + eyeOut + ' frames');
  if (climbed < 10) fail(name + ': only climbed ' + climbed.toFixed(1) + ' m');
  if (worst > 0.01) fail(name + ': the body drifts ' + worst.toFixed(3) + ' m off its seat');
  if (eyeOut) fail(name + ': the first-person eye left the cabin in ' + eyeOut + ' frames');
  if (!deck) fail(name + ': the movement state is not [craft, CABIN, seat, ...] while seated');
  toasts.length = 0;
  cabin.act();
  if (!cabin.on || !toasts.includes('Land first')) fail(name + ': got out in the air');
  // Down again: the helicopter on its collective, the floatplane by putting it back on the water.
  if (kind === D.HELI) for (let k = 0; k < 60 * 30 && !cabin.resting(i); k++) frame({ crouch: true });
  else {
    pilot.s.y = crafts.homeY[i] + 1;
    pilot.s.vx = pilot.s.vy = pilot.s.vz = pilot.s.pitch = pilot.s.roll = 0;
    pilot.s.throttle = 0;
    for (let k = 0; k < 60 * 30 && !cabin.resting(i); k++) frame({ crouch: true });
  }
  if (!cabin.resting(i)) { fail(name + ': never came to rest to get out'); continue; }
  cabin.act();
  if (cabin.on || P.seat || pilot.on != null) fail(name + ': E at rest did not get out');
  const [lx, ly, lz] = D.toCraft(crafts.poses[i], P.pos.x, P.pos.y, P.pos.z);
  if (Math.hypot(lx - d.lx, lz - d.lz) > 1) fail(name + ': got out ' + Math.hypot(lx - d.lx, lz - d.lz).toFixed(2) + ' m from the door');
  if (S.hull.some((b) => lx > b[0] && lx < b[3] && ly + 0.5 > b[1] && ly + 0.5 < b[4] && lz > b[2] && lz < b[5])) fail(name + ': got out inside the hull');
  // Another player's seated state draws in that seat of the craft as drawn here.
  const peer = { state: { drive: [i, D.CABIN, 2, 1, 0, 0] } }, out = {};
  cabin.crew[i][2] = 7;
  cabin.place(peer, out);
  const want = W(i, seatRoot(kind, 2));
  if (Math.hypot(out.x - want.x, out.y - want.y, out.z - want.z) > 1e-6) fail(name + ': a remote passenger is drawn off their seat');
  if (!cabin.seatOf(peer.state.drive)?.craft) fail(name + ': no seated body targets for a remote passenger');
  cabin.crew[i][2] = 0;
}
for (const n of notes) console.log('  ' + n);
if (fails.length) {
  console.error('cabin-check: ' + fails.length + ' failure(s)\n  ' + fails.join('\n  '));
  process.exit(1);
}
console.log('cabin-check: OK');
