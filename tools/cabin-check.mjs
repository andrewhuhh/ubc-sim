// Checks the hidden aircraft as the game wires them (src/world/crafts.js, world/craftworld.js, player/pilot.js,
// player/cabin.js) in Node, with the real terrain and trees and no browser: a player at a door is offered the seat
// (the controls first), takes it, rides rigidly in it as the craft flies (the body, the movement state and the
// first-person eye inside the cabin), cannot get out in the air, lands and gets out at the door; another player's
// seated state draws in the same seat of the craft as drawn here; the seated frame stays inside the main thread's
// budget with the forest around the helicopter's clearing; the pilot's craft moves evenly on a 120 or 144 Hz display;
// and the chase camera turns with the helicopter in a hover.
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
const { Charters } = await import('../src/world/charters.js');
const F = await import('../src/world/craftfly.js');
const { FLY } = F;
const FLY_HOVER = FLY.heli.hover;
const { Aboard } = await import('../src/player/aboard.js');
const { FixedStep } = await import('../src/core/fixedstep.js');
const { CameraRig } = await import('../src/player/camera.js');

const fails = [], notes = [];
const fail = (m) => fails.push(m);
const data = JSON.parse(fs.readFileSync('data/campus.json', 'utf8'));
const physics = new Physics({ buildings: data.buildings });
const scene = new THREE.Scene();
const crafts = new Crafts({ scene });
const world = new CraftWorld({ trees: data.trees, physics, poses: crafts.poses, players: () => [] });
crafts.env = world;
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
const tw = performance.now();
cabin.warm();
notes.push('warm at boot: ' + (performance.now() - tw).toFixed(1) + ' ms');
// A frame in main.js's order: the seat's hold in the fixed step, the charter deck pass after the steps, then the cabin's
// frame. The movement state a seated player sends is the cabin's (drive[1] = CABIN) after all three.
const aboard = new Aboard({ charters: new Charters({ scene }), player: P, turn: () => {} });
let lostSeat = 0;
const frame = (keys = {}) => {
  cabin.hold(keys.fwd || 0, keys.side || 0, !!keys.sprint, !!keys.jump, !!keys.crouch);
  aboard.update();
  ms += DT * 1000;
  cabin.frame(ms, DT, true, net.peers, P.pos, false);
  if (cabin.seated && P.deck?.[1] !== D.CABIN) lostSeat++;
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
    const tf = performance.now();
    frame({ ...keys, ...pull });
    if (!frames) notes.push(name + ': first flown frame ' + (performance.now() - tf).toFixed(2) + ' ms');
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

// A player standing on a float rides with the floatplane while someone else taxis it (records from the region).
{
  const i = 0, S = D.SHAPE[D.CRAFTS[i].kind], f = S.floors[0];
  crafts.update(ms, P.pos);
  const p0 = { ...crafts.poses[i] }, spot = [(f[0] + f[3]) / 2, f[4], 0.5];
  P.pos.set(...D.toWorld(p0, ...spot));
  P.seat = null;
  let drift = 0, a = p0.a, x = p0.x, z = p0.z;
  const t0 = ms;
  for (let k = 0; k < 60 * 8; k++) {
    ms += DT * 1000;
    a = D.turnTo(0, a + 0.2 * DT);
    x += Math.sin(a) * 6 * DT;
    z += Math.cos(a) * 6 * DT;
    if (k % 6 === 0) crafts.apply([i, D.FLOWN, x, p0.y, z, a, 0, 0, Math.sin(a) * 6, 0, Math.cos(a) * 6, 0.2, ms, 99, p0.y]);
    cabin.frame(ms, DT, true, net.peers, P.pos, false);
    if (ms - t0 > 500) {
      const l = D.toCraft(crafts.poses[i], P.pos.x, P.pos.y, P.pos.z);
      drift = Math.max(drift, Math.hypot(l[0] - spot[0], l[1] - spot[1], l[2] - spot[2]));
    }
  }
  const moved = Math.hypot(crafts.poses[i].x - p0.x, crafts.poses[i].z - p0.z);
  notes.push('floatplane taxi: moved ' + moved.toFixed(1) + ' m turning; a player on the float drifts ' + drift.toFixed(3) + ' m off their spot');
  if (moved < 20) fail('floatplane taxi: only moved ' + moved.toFixed(1) + ' m');
  if (drift > 0.02) fail('floatplane taxi: a player on the float slides ' + drift.toFixed(3) + ' m');
  // A swimmer in its way is pushed out of the hull.
  const sw = new THREE.Vector3(...D.toWorld(crafts.poses[i], 0, 0, 3.8)), r = 0.35;
  crafts.resolve(sw, r, 1.6);
  const l = D.toCraft(crafts.poses[i], sw.x, sw.y, sw.z);
  const inside = S.hull.some((b) => l[1] + 1.6 > b[1] && l[1] < b[4] - 0.35 && l[0] > b[0] - r + 0.01 && l[0] < b[3] + r - 0.01 && l[2] > b[2] - r + 0.01 && l[2] < b[5] + r - 0.01);
  if (inside) fail('a swimmer in the taxiing floatplane\'s way is left inside its hull');
  crafts.apply(D.homeCraft(i));
}
// Two moving craft meet: the flown helicopter is driven into the drawn floatplane and pushed back out.
{
  const H = 1, F = 0;
  P.pos.set(...D.toWorld(crafts.poses[H], D.SHAPE[1].doors[0].lx, 0, D.SHAPE[1].doors[0].lz));
  crafts.update(ms, P.pos);
  cabin.claim(H, 0);
  const f = crafts.poses[F];
  Object.assign(pilot.s, { x: f.x + 14, y: f.y + 3, z: f.z, vx: -12, vy: 0, vz: 0, onGround: false, onWater: false });
  let worst = 0;
  for (let k = 0; k < 60 * 3; k++) {
    cabin.hold(1, 0, false, false, false);
    ms += DT * 1000;
    cabin.frame(ms, DT, true, net.peers, P.pos, false);
  }
  const hit = world.hit(pilot.s);
  worst = hit ? hit.depth : 0;
  notes.push('helicopter driven into the floatplane at 12 m/s: left ' + worst.toFixed(3) + ' m inside it');
  if (worst > 0.05) fail('a flown craft ends ' + worst.toFixed(3) + ' m inside another craft');
  pilot.stop(false);
  cabin.on = null;
  P.seat = null;
}
// A craft settling over higher ground than the pilot reported is drawn resting on it, never in it.
{
  ms += 1000;
  const i = 1, rec = [i, D.SETTLING, 1600, 30, 1700, 0, 0, 0, 0, 0, 0, 0, ms, 0, 10];
  crafts.apply(rec);
  crafts.update(ms + 30000, { x: 1600, z: 1700 });
  const sf = world.surface(1600, 1700), rest = D.restOn(i, sf.h, sf.water);
  if (crafts.poses[i].y < rest - 1e-6) fail('a settling craft sinks ' + (rest - crafts.poses[i].y).toFixed(2) + ' m into the ground drawn here');
  notes.push('settling onto ground ' + (rest - 10).toFixed(1) + ' m above the reported surface: drawn at ' + (crafts.poses[i].y - rest).toFixed(3) + ' m above it');
}
// Online, a pilot who lets go mid-air (a seat swap) or after landing sees the craft stay where it was until the
// region's record, never back at its home for a frame, and is not told it rests while it is still in the air.
{
  const i = 1;
  crafts.reset();
  crafts.update(ms, P.pos);
  net.tid = 7;
  pilot.start(i, null, ms);
  for (let k = 0; k < 120; k++) { pilot.tick(0.4, 0, 1); ms += DT * 1000; pilot.frame(ms, DT); crafts.update(ms, P.pos); }
  const at = { ...pilot.drawn };
  pilot.stop(false);
  let off = 0;
  for (let k = 0; k < 30; k++) { ms += DT * 1000; crafts.update(ms, P.pos); off = Math.max(off, Math.hypot(crafts.poses[i].x - at.x, crafts.poses[i].y - at.y, crafts.poses[i].z - at.z)); }
  notes.push('pilot lets go ' + (at.y - D.restOn(i, world.surface(at.x, at.z).h, false)).toFixed(1) + ' m up, online: drawn up to ' + off.toFixed(3) + ' m from where it was until the region\'s record');
  if (off > 0.05) fail('a craft its pilot let go of is drawn ' + off.toFixed(1) + ' m from where it was (home?) before the region\'s record');
  if (cabin.resting(i)) fail('a craft let go of in the air rests for its pilot before the region\'s record');
  crafts.reset();
  net.tid = 0;
}
// The helicopter let down onto the forest canopy (where it once perched on the crowns 20 m up and could not be left)
// sinks through the foliage on its collective, eased toward the clearance rather than pinned or flung, and never rests
// on a trunk's top or sinks into one. Over the forest floor it lands where the ground allows; where it doesn't (too
// steep) it hovers over its highest skid's ground and the pilot and a passenger agree it is not landed, and it climbs
// back out on its collective. Let down over the edge of the reserve clearing, it lands, and both agree it has. Let down
// onto a building's wall top (where it once stuck 4 m up), it slides off the ledge beside the wall.
{
  const i = 1, home = D.CRAFTS[i].home;
  const scan = (s) => world.brush?.(s).w ?? 0;
  for (const [x, z, up, land] of [[815.3, 1950.8, 23.5, false], [819, 1954, 26, false], [842, 1962, 30, false], [1515, 1865, 78, true], [home.x + 4, home.z - 19, 78, true], [1206.25, 1887.22, 50.3, false]]) {
    crafts.reset();
    crafts.update(ms, P.pos);
    pilot.start(i, null, ms);
    Object.assign(pilot.s, { x, y: up, z, vx: 0, vy: 0, vz: 0, w: 0, pitch: 0, roll: 0, onGround: false, onWater: false });
    let t = 0, fast = 0;
    const under = () => F.support(i, pilot.s.x, pilot.s.z, pilot.s.a, world, {}), floor = () => F.restAt(under(), 0, 0), ledge = () => !!(under().sx || under().sz);
    const where = '(' + x + ', ' + z + ')', high = up - floor();
    for (; t < 40 && !(pilot.s.onGround || (pilot.s.y - floor() < 0.5 && !ledge())); t += DT) {
      pilot.tick(0, 0, -1);
      fast = Math.max(fast, Math.hypot(pilot.s.vx, pilot.s.vz));
    }
    for (let k = 0; k < 120; k++) { pilot.tick(0, 0, -1); fast = Math.max(fast, Math.hypot(pilot.s.vx, pilot.s.vz)); ms += DT * 1000; pilot.frame(ms, DT); crafts.update(ms, P.pos); }
    const s = pilot.s, above = s.y - floor(), deep = world.hit(s)?.depth ?? 0, moved = Math.hypot(s.x - x, s.z - z);
    const seen = F.rests(i, crafts.poses[i], crafts.speed[i], world), flown = pilot.resting();
    let out = 0;
    for (; out < 20 && (scan(s) > 0 || s.y - floor() < 10); out += DT) pilot.tick(0, 0, 1);
    notes.push('helicopter let down ' + high.toFixed(0) + ' m at ' + where + ': ' + above.toFixed(2) + ' m above the ground after ' + t.toFixed(1) + ' s, ' + moved.toFixed(1) + ' m aside (at most ' + fast.toFixed(1) + ' m/s), ' + deep.toFixed(3) + ' m into a trunk; landed for pilot ' + flown + ', passenger ' + seen + '; climbed clear in ' + out.toFixed(1) + ' s');
    if (above > FLY_HOVER + 0.05) fail('helicopter held up ' + above.toFixed(1) + ' m above the ground at ' + where + ' after collective down');
    if (fast > 8) fail('the canopy flung the helicopter at ' + fast.toFixed(1) + ' m/s at ' + where);
    if (deep > 0.05) fail('the helicopter ended ' + deep.toFixed(2) + ' m into a trunk at ' + where);
    if (flown !== seen) fail('pilot (' + flown + ') and passenger (' + seen + ') disagree on the helicopter landed at ' + where);
    if (land && !flown) fail('the helicopter let down over the clearing\'s edge at ' + where + ' did not land');
    if (out >= 20) fail('the helicopter could not climb back out of the canopy at ' + where);
    pilot.stop(false);
    crafts.reset();
  }
}
// On a flat roof whose interior is open here (the West Parkade, as when a player is near it) the helicopter sets down on
// its skids at once: pilot and passenger agree it has landed, the prompt offers the way out and the pilot steps out onto
// the roof. Letting go while setting down (a seat swap) and taking the controls back, again and again, keeps every foot
// on or over the roof as drawn here, and the floatplane let go on the roof is drawn on it too.
{
  const i = 1, at = { x: -770, z: -215 }, b = physics.buildingAt(at.x, at.z);
  b.open = true;
  crafts.reset();
  crafts.update(ms, P.pos);
  for (const c of cabin.crew) c.fill(0);
  cabin.take(i, 0, null, ms);
  Object.assign(pilot.s, { x: at.x, z: at.z, y: b.top + 6, vx: 0, vy: 0, vz: 0, w: 0, pitch: 0, roll: 0, onGround: false });
  const under = () => Math.max(...D.SHAPE[D.HELI].feet.map(([lx, lz]) => { const w = D.toWorld(crafts.poses[i], lx, 0, lz); return world.surface(w[0], w[2]).h - w[1]; }));
  let into = 0, t = 0;
  for (; t < 15 && !cabin.resting(i); t += DT) { frame({ crouch: true }); into = Math.max(into, under()); }
  const landedY = pilot.s.y - b.top, prompt = cabin.prompt, seen = F.rests(i, crafts.poses[i], crafts.speed[i], world);
  if (!cabin.resting(i) || !seen || Math.abs(landedY) > 0.01 || pilot.s.righted || pilot.s.hits || !/Get out/.test(prompt)) fail('helicopter on the open West Parkade roof: resting ' + cabin.resting(i) + ' for the pilot, ' + seen + ' for a passenger, ' + landedY.toFixed(2) + ' m over the roof, righted ' + (pilot.s.righted || 0) + ', hits ' + pilot.s.hits + ', prompt "' + prompt + '"');
  let swaps = 0;
  for (let k = 0; k < 4; k++) {
    for (let f = 0; f < 60 && pilot.on === i; f++) frame({ jump: f < 30 });
    for (let f = 0; f < 600 && pilot.s && pilot.s.y - b.top > 0.6 + k * 0.3; f++) { frame({ crouch: true }); into = Math.max(into, under()); }
    cabin.claim(i, 1 + (k % 4));
    for (let f = 0; f < 90; f++) { frame(); into = Math.max(into, under()); }
    if (crafts.poses[i].y < b.top - 0.01) into = Math.max(into, b.top - crafts.poses[i].y);
    cabin.claim(i, 0);
    for (let f = 0; f < 30; f++) { frame({ crouch: true }); into = Math.max(into, under()); }
    if (pilot.on === i) swaps++;
  }
  for (let f = 0; f < 300 && !cabin.resting(i); f++) frame({ crouch: true });
  if (into > 0.01 || swaps < 4 || !cabin.resting(i) || Math.abs(crafts.poses[i].y - b.top) > 0.01) fail('helicopter swapping seats over the open West Parkade roof: a foot drawn ' + into.toFixed(2) + ' m under it, ' + swaps + ' of 4 swaps back to the controls, resting ' + cabin.resting(i) + ' at ' + (crafts.poses[i].y - b.top).toFixed(2) + ' m');
  cabin.act();
  const out = P.pos.y - b.top;
  if (cabin.on || out < -0.01 || out > 0.2) fail('helicopter on the open West Parkade roof: got out ' + out.toFixed(2) + ' m over the roof');
  notes.push('helicopter on the open West Parkade roof: landed in ' + t.toFixed(1) + ' s at ' + landedY.toFixed(3) + ' m, ' + swaps + ' seat swaps setting down with no foot under the roof (' + into.toFixed(3) + ' m), got out ' + out.toFixed(2) + ' m over it');
  crafts.reset();
  crafts.update(ms, P.pos);
  for (const c of cabin.crew) c.fill(0);
  cabin.take(0, 0, null, ms);
  Object.assign(pilot.s, { x: at.x, z: at.z, y: b.top + D.SHAPE[0].rest, vx: 0, vy: 0, vz: 0, w: 0, pitch: 0, roll: 0, onGround: true, onWater: false });
  frame();
  cabin.claim(0, 2);
  for (let f = 0; f < 30; f++) frame();
  const plane = crafts.poses[0].y - (b.top + D.SHAPE[0].rest);
  if (Math.abs(plane) > 0.01) fail('floatplane let go on the open West Parkade roof: drawn ' + plane.toFixed(2) + ' m off it');
  cabin.leave(false);
  crafts.reset();
  for (const c of cabin.crew) c.fill(0);
  b.open = false;
}
// The pilot's craft is drawn between its fixed steps (the step's alpha), so on a 120 or 144 Hz display it moves an even
// distance every frame instead of every other one.
{
  const i = 1, home = D.CRAFTS[i].home;
  crafts.reset();
  pilot.start(i, null, ms);
  Object.assign(pilot.s, { x: home.x, y: 400, z: home.z, a: 0, vx: 0, vy: 0, vz: D.FLIGHT[D.HELI].top, onGround: false });
  for (const hz of [60, 120, 144]) {
    const clock = new FixedStep(), per = [];
    let last = null;
    for (let k = 0; k < hz * 3; k++) {
      const n = clock.advance(1 / hz);
      for (let j = 0; j < n; j++) pilot.tick(1, 0, 0);
      ms += 1000 / hz;
      pilot.frame(ms, 1 / hz, clock.alpha);
      crafts.update(ms, crafts.poses[i]);
      const p = crafts.poses[i];
      if (last && k > hz / 2) per.push(Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z));
      last = { x: p.x, y: p.y, z: p.z };
    }
    const mean = per.reduce((a, b) => a + b, 0) / per.length, cv = Math.sqrt(per.reduce((a, b) => a + (b - mean) ** 2, 0) / per.length) / mean;
    notes.push('pilot\'s helicopter at ' + hz + ' Hz: ' + mean.toFixed(3) + ' m a frame, varying ' + (cv * 100).toFixed(1) + '%');
    if (!(cv < 0.1)) fail('the pilot\'s craft at ' + hz + ' Hz moves unevenly frame to frame (' + (cv * 100).toFixed(0) + '% variation, over 10%)');
  }
  pilot.stop(false);
  crafts.reset();
}
// The chase camera turns with the helicopter in a hover: after D for 1.5 s it is still behind the nose, so W flies
// screen-forward; a look the player turned stays where they left it while the craft holds its heading.
{
  const i = 1, view = { dist: 4.2, side: 0.55 }, dir = new THREE.Vector3(), stub = () => {};
  const camera = new THREE.PerspectiveCamera(77, 1, 0.1, 5000);
  const cam = { yaw: 0, pitch: 0.2, view: 0, shoulder: 1, fpView: false, ads: 0, lastMouse: -1e9 };
  const rig = new CameraRig({ camera, cam, views: [view, { fp: true }], player: P, bike: { speed: 0 }, avatar: { setVisible: stub, hide: stub, show: stub, tag: {}, w: { wallrun: 0 }, land: 0 }, vehicles: { cockpit: stub }, interiors: { inside: false }, clubGear: { aiming: false, zoomed: false, active: false }, knockcam: { active: false }, settings: { shake: false, speedFx: 'full', fov: 77 }, baseFov: 77, physics: { solidAt: () => false, groundAt: (x, z, y, h) => h, terrainAt: (x, z) => T.heightAt(x, z) }, state: () => 'play', selfie: () => null, drone: () => null, focus: () => null, held: () => null, flip: () => 0, rolling: () => false, tumble: () => null, speed: () => 0, surge: () => 0, speedFov: () => 0, fpArms: () => false, craft: () => cabin.view() });
  crafts.reset();
  crafts.update(ms, P.pos);
  cabin.claim(i, 0);
  if (pilot.on !== i) fail('camera: could not take the helicopter\'s controls');
  else {
    Object.assign(pilot.s, { y: pilot.s.y + 60, onGround: false });
    cam.yaw = pilot.s.a + Math.PI;
    const go = (keys, n) => { for (let k = 0; k < n; k++) { frame(keys); rig.update(DT); } };
    const off = () => { camera.getWorldDirection(dir); return Math.abs(D.turnTo(crafts.poses[i].a, Math.atan2(dir.x, dir.z))) / (Math.PI / 180); };
    go({}, 120);
    const a0 = crafts.poses[i].a;
    go({ side: 1 }, 90);
    const turned = Math.abs(D.turnTo(a0, crafts.poses[i].a)) / (Math.PI / 180), behind = off();
    notes.push('chase camera in a hover: D for 1.5 s turned the helicopter ' + turned.toFixed(0) + '°; screen-forward is ' + behind.toFixed(1) + '° off its nose');
    if (turned < 60) fail('camera: D for 1.5 s in a hover turned the helicopter only ' + turned.toFixed(0) + '°');
    if (behind > 20) fail('camera: after D for 1.5 s in a hover, screen-forward is ' + behind.toFixed(0) + '° off the nose, over 20°');
    go({}, 60);
    cam.yaw += Math.PI / 2;
    cam.lastMouse = performance.now() - 1000;
    go({}, 90);
    const looked = off();
    notes.push('chase camera in a hover: a look turned 90° stays at ' + looked.toFixed(1) + '° with the craft holding its heading');
    if (Math.abs(looked - 90) > 2) fail('camera: a look turned 90° in a hover drifted to ' + looked.toFixed(0) + '° off the nose');
  }
  cabin.leave(false);
  crafts.reset();
}
// Boarding an empty craft from either door takes the controls; online the region's seat is the one taken, even when
// another seat's news arrives first; a full door side boards a free seat across the cabin.
{
  crafts.reset();
  for (const c of cabin.crew) c.fill(0);
  crafts.update(ms, P.pos);
  for (const i of [0, 1]) {
    const S = D.SHAPE[D.CRAFTS[i].kind], name = D.CRAFTS[i].id;
    crafts.update(ms, crafts.poses[i]);
    for (const d of S.doors) {
      P.pos.set(...D.toWorld(crafts.poses[i], d.lx, d.ly, d.lz));
      const t = cabin.target();
      if (!t || !/Fly/.test(t.prompt)) fail(name + ': the door to seats ' + d.seats + ' of the empty craft offers "' + t?.prompt + '", not the controls');
      t?.act();
      if (cabin.on?.seat !== 0) fail(name + ': boarding the empty craft at the door to seats ' + d.seats + ' took seat ' + cabin.on?.seat);
      cabin.leave(true);
    }
    net.tid = 7;
    cabin.crew[i].fill(0);
    const d = S.doors.find((o) => !o.seats.includes(0));
    P.pos.set(...D.toWorld(crafts.poses[i], d.lx, d.ly, d.lz));
    sent.length = 0;
    cabin.ask = null;
    cabin.target().act();
    if (JSON.stringify(sent.at(-1)) !== JSON.stringify(['seat', [i, 0, 2]])) fail(name + ': boarding sends ' + JSON.stringify(sent.at(-1)) + ', not a board claim for the controls');
    cabin.heardCrew([i, 9, 0, 0, 0, 0, 0].slice(0, S.seats.length + 1), ms);
    if (cabin.on) fail(name + ': another player taking the controls seated this one');
    cabin.heardCrew([i, 9, ...S.seats.slice(1).map((s, k) => (k + 1 === d.seats[0] ? 7 : 0))], ms);
    if (cabin.on?.seat !== d.seats[0]) fail(name + ': the region seated this boarder in seat ' + d.seats[0] + ' after another took the controls first, but they sit in ' + cabin.on?.seat);
    cabin.heardCrew([i, 9, ...S.seats.slice(1).map(() => 0)], ms);
    if (cabin.on) fail(name + ': a crew without this player left them seated');
    cabin.crew[i] = S.seats.map((s, k) => (k === 0 || d.seats.includes(k) ? 9 : 0));
    const across = cabin.target();
    if (!across || !/Board/.test(across.prompt)) fail(name + ': with the near side full, the door offers "' + across?.prompt + '"');
    cabin.crew[i].fill(0);
    cabin.ask = null;
    net.tid = 0;
  }
}
// The chase camera, in every seat of both craft and every third-person view: the camera's arm reaches out of the cabin
// (it was stopped by the craft's own hull and sat in the back seats) and never ends inside a hull.
{
  const { CameraRig } = await import('../src/player/camera.js');
  physics.extra.push(crafts);
  crafts.reset();
  crafts.update(ms, P.pos);
  const views = [{ name: 'Close', dist: 4.2, side: 0.55 }, { name: 'Wide', dist: 8.5, side: 0.2 }, { name: 'Drone', dist: 32, side: 0, minPitch: 0.75 }, { name: 'First person', fp: true }];
  const camera = new THREE.PerspectiveCamera(77, 16 / 9, 0.1, 5000), cam = { view: 0, yaw: 0, pitch: 0.2, lastMouse: 0, shoulder: 1, ads: 0, fpView: false };
  const body = { root: avatar.root, head: new THREE.Object3D(), w: { ground: 1, climb: 0, swim: 0, wallrun: 0 }, land: 0, tag: {}, setVisible() {}, hide() {}, show() {} };
  const rig = new CameraRig({
    camera, cam, views, player: P, bike: { speed: 0 }, avatar: body, vehicles: { cockpit() {}, view() {} }, physics, interiors: { inside: false }, clubGear: {}, knockcam: {},
    settings: { shake: false, fov: 77, speedFx: 0 }, baseFov: 77, state: () => 'play', selfie: () => null, drone: () => null, focus: () => null, held: () => null,
    flip: () => 0, rolling: () => false, tumble: () => null, speed: () => 0, surge: () => 0, speedFov: () => 0, fpArms: () => false, craft: () => cabin.view(),
  });
  const rows = [];
  for (const i of [0, 1]) {
    const S = D.SHAPE[D.CRAFTS[i].kind], name = D.CRAFTS[i].id;
    crafts.update(ms, crafts.poses[i]);
    for (let k = 0; k < S.seats.length; k++) {
      cabin.take(i, k, null, ms);
      for (const v of [0, 1, 2]) {
        cam.view = v;
        for (const yaw of [0, 1.2, Math.PI, -2]) {
          cam.yaw = crafts.poses[i].a + Math.PI + yaw;
          for (let f = 0; f < 90; f++) {
            cabin.hold(0, 0, false, false, false);
            ms += DT * 1000;
            cabin.frame(ms, DT, true, net.peers, P.pos, false);
            rig.update(DT);
          }
          const c = camera.position, view = cabin.view(), target = new THREE.Vector3(view.x, view.y + view.camH, view.z), arm = c.distanceTo(target);
          const l = D.toCraft(crafts.poses[i], c.x, c.y, c.z), inside = S.hull.some((b) => l[0] > b[0] && l[0] < b[3] && l[1] > b[1] && l[1] < b[4] && l[2] > b[2] && l[2] < b[5]);
          const want = v === 0 ? view.camDist : Math.max(views[v].dist, view.camDist * 1.6);
          rows.push(arm / want);
          if (arm < 0.85 * want || inside) fail(name + ' seat ' + k + ', ' + views[v].name + ' view, yaw ' + yaw.toFixed(1) + ': the chase camera is ' + arm.toFixed(2) + ' of ' + want.toFixed(1) + ' m from its target' + (inside ? ', inside the hull' : ''));
        }
      }
      cabin.leave(false);
    }
  }
  notes.push('chase camera: ' + rows.length + ' seat, view and angle cases, its arm at ' + Math.min(...rows).toFixed(2) + '–' + Math.max(...rows).toFixed(2) + ' of its length');
  physics.extra.splice(physics.extra.indexOf(crafts), 1);
}
for (const n of notes) console.log('  ' + n);
if (lostSeat) fail('a seated player\'s movement state lost the cabin seat after the charter deck pass in ' + lostSeat + ' frame(s)');
if (fails.length) {
  console.error('cabin-check: ' + fails.length + ' failure(s)\n  ' + fails.join('\n  '));
  process.exit(1);
}
console.log('cabin-check: OK');
