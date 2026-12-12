// Hub realm check: enters the Nest's hub realm the way the game does (activities/hubs/hubs.js and the residence Realm,
// with a region that grants at once) on a stub GL, twice: first built behind the loading scene, then from the meshes the
// first visit kept. Fails if a frame of the load stalls the loading scene (over 80 ms), the player lands with no
// floor under them, a program links once the loading scene is gone, a frame inside takes over 4 ms of work (this thread's CPU clock), the open
// listeners (venues, shop staff) don't see the interior or its shop staff aren't drawn, a Level 1 seat can't be sat on and
// freed, a lift can't be called and ridden from Level 1 to Level 2 and called back down (its doors open, the ride holds
// the player in the car on states the region's hub gate takes, they land on Level 2's floor, no program links and no
// frame of it passes 4 ms in both visits), or leaving doesn't land outside the door used.
// First, as a player whose welcome has no hubs cap (hubs are staff only): fails if hubs are on, the Nest is shut in place,
// its door stand-ins show (or its shell is holed for them, or its glass shows the faux interior), its doors offer the
// realm or anything is sent.
// Then the ways a load goes wrong: a window view whose faces never come (and one that comes after the realm shows) must
// not hold the black past VIEW_MS and the build, nor decode, upload or link anything once the loading scene is gone; and
// the region putting the player out (or the socket going) mid-load must put the campus back and the player outside the
// door it names, with nothing of the hub shown or left registered, and the next ask in must still open the hub.
// node tools/hub-realm-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';

await import('./browserish.mjs');
const { stubGL } = await import('./stubgl.mjs');
const THREE = await import('three');
await import('../src/render/instancecolor.js');
const { loadTerrain } = await import('../src/world/terrain.js');
const { addLandmarks } = await import('../src/landmarks/landmarks.js');
const { prepareNorthShore } = await import('../src/landmarks/northshore.js');
const { prepareMacInnes } = await import('../src/landmarks/macinnes.js');
const { addStorefronts } = await import('../src/buildings/storefronts.js');
const { initClearance } = await import('../src/world/clear.js');
const { planSupports } = await import('../src/buildings/supports.js');
const { indexLots } = await import('../src/world/lotdata.js');
const { addBuildings } = await import('../src/buildings/buildings.js');
const { Physics } = await import('../src/world/physics.js');
const { Interiors } = await import('../src/interiors/interiors.js');
const { drawnColliders } = await import('../src/world/drawn.js');
const { useStorefronts } = await import('../src/interiors/types/shops.js');

await loadTerrain('data/terrain.bin');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
data.lots = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/lots.json'), 'utf8'));
const special = addLandmarks.prepare(data);
prepareNorthShore(data);
prepareMacInnes(data);
initClearance(data);
planSupports(data);
addBuildings({ data, group: new THREE.Group(), renderer: { capabilities: { getMaxAnisotropy: () => 1 } }, special, lots: indexLots(data.lots, data.buildings) });
const marks = new THREE.Group(), fronts = new THREE.Group();
const { nestGlass: glass } = addLandmarks({ data, group: marks, paint: (m) => m });
const world = { group: new THREE.Group() };
world.storefronts = addStorefronts({ data, group: fronts });
useStorefronts(world.storefronts);
const physics = new Physics(data);
for (const run = drawnColliders([marks, fronts], physics); !run.next().done; );
const scene = new THREE.Scene();
const interiors = new Interiors(data, world, physics, scene);
location.search = '?hubs';
const { Realm } = await import('../src/activities/residences/realm.js');
const { Hubs, VIEW_MS } = await import('../src/activities/hubs/hubs.js');
const { ownerCounts } = await import('../src/world/owner.js');
const { HUB, HUBS, inHub } = await import('../src/interiors/hubdata.js');
const { liftAt, LIFT } = await import('../src/interiors/lifts.js');
const { TERMINAL } = await import('../src/player/movedata.js');
const { FAUX } = await import('../src/render/fauxroom.js');

const { gl, canvas } = stubGL();
const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 7000);
const sun = new THREE.DirectionalLight();
scene.add(sun, sun.target, new THREE.HemisphereLight());
const lamp = new THREE.PointLight();
scene.add(lamp);
scene.add(world.group, marks, fronts);

const P = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: 0 };
const listeners = new Map();
const sent = [], toasts = [];
const net = {
  room: 'world', caps: {}, peers: new Map(),
  on(type, fn) { listeners.set(type, fn); },
  send(type, data) {
    sent.push([type, data]);
    if (type === 'hub' && data[0] === 1) queueMicrotask(() => listeners.get('hub')?.(data));
    if (type === 'hub' && data[0] === 0) queueMicrotask(() => listeners.get('hub')?.([0, 0]));
    if (type === 'seat' && data) queueMicrotask(() => listeners.get('seat')?.(data, null, null, 1));
  },
  join() { throw new Error('a hub realm must not change rooms'); },
};
const { heightAt } = await import('../src/world/terrain.js');
const hub = HUBS.nest;
const { ShopStaff } = await import('../src/interiors/shopstaff.js');
const shopStaff = new ShopStaff({ scene, camera, player: P }, interiors);
let hubs = null;
const teleport = (x, z) => P.pos.set(x, physics.groundAt(x, z, heightAt(x, z) + 0.1, heightAt(x, z)), z);
const realm = new Realm({ scene, player: P, cam: { yaw: 0 }, physics, net, ready: () => true, keep: () => (hubs?.busy ? interiors.riders : []), teleport, spot: () => {} });
const seats = { seat: null, get sitting() { return !!this.seat; }, sit(s) { this.seat = s; P.pos.set(s.x, s.y - 0.45, s.z); }, stand() { const s = this.seat; this.seat = null; P.pos.set(s.rise.x, s.ground, s.rise.z); } };
hubs = new Hubs({ interiors, realm, net, renderer, scene, camera, player: P, seats, glass, toast: (t) => (toasts.push(t), console.log('toast: ' + t)), teleport, busy: () => false });
const opened = [];
interiors.on('open', (e, st) => opened.push(e.id));
let failed = 0;
const fail = (why) => {
  failed++;
  console.log('failed: ' + why);
};
const DT = 1 / 60, tick = () => new Promise((r) => setImmediate(r));

// A walker up to a hub door: from `from` m out straight in at 3 m/s for `secs`, stepped as main.js steps the player
// (physics.resolve, then the ground snap up to a step's height), so a door whose floor stands over the ground outside
// is reached only up its steps.
const { heightAt: terrainAt, GROUND: GROUND_Y } = await import('../src/world/terrain.js');
const { STEP_UP } = await import('../src/world/colliders.js');
function walkIn(d, from = 6, secs = 3) {
  const pos = new THREE.Vector3(d.x + d.nx * from, 0, d.z + d.nz * from);
  pos.y = physics.groundAt(pos.x, pos.z, terrainAt(pos.x, pos.z) + GROUND_Y + 0.3, terrainAt(pos.x, pos.z) + GROUND_Y);
  for (let t = 0; t < secs; t += DT) {
    const fromY = pos.y;
    pos.x -= d.nx * 3 * DT;
    pos.z -= d.nz * 3 * DT;
    physics.resolve(pos, 0.36, 1.7);
    pos.y = physics.groundAt(pos.x, pos.z, fromY + STEP_UP, terrainAt(pos.x, pos.z) + GROUND_Y);
  }
  return { pos, out: (pos.x - d.x) * d.nx + (pos.z - d.z) * d.nz };
}

interiors.shut = (id) => !!hubs.hubOn(id);
{
  const door = hub.doors[0];
  P.pos.set(door.x + door.nx * 1.2, hub.y, door.z + door.nz * 1.2);
  hubs.update(DT, 0);
  if (hubs.on) fail('player: hubs are on without the welcome\'s hubs cap');
  if (interiors.shut(hub.id)) fail('player: the in-world Nest is shut');
  if (hubs.fronts.visible) fail('player: the door stand-ins show');
  hubs.prime();
  if (FAUX.uFaux.value || interiors.extraCuts.size) fail('player: the Nest\'s glass shows its faux interior or its shell is holed for the stand-ins');
  if (!glass?.meshes.length || glass.fauxes.some((m) => m.parent) || glass.meshes.some((m) => !m.parent)) fail('player: the Nest\'s faux glass is in the scene');
  if (hubs.target()) fail('player: the south door offers the hub realm');
  if (hub.doors.some((d) => physics.groundAt(d.x + d.nx * 0.6, d.z + d.nz * 0.6, hub.y + 0.5, -1e4) > terrainAt(d.x + d.nx * 0.6, d.z + d.nz * 0.6) + GROUND_Y + 0.05)) fail('player: the stand-ins\' steps stand with the Nest open in place');
  if (sent.length) fail('player: sent ' + JSON.stringify(sent));
}

net.caps = { hubs: 1 };
hubs.update(DT, 0);
if (!hubs.on) fail('hubs are not on with ?hubs and the welcome\'s hubs cap');
if (!interiors.shut(hub.id) || !hubs.fronts.visible) fail('staff: the Nest is not shut in place with its door stand-ins');
if (!FAUX.uFaux.value || hub.doors.some((d, i) => !interiors.extraCuts.has('hub:nest:' + i))) fail('staff: the Nest\'s glass shows no faux interior or its shell is not holed at every door');
// Every door is walked up to from the ground outside: up its steps where its floor stands over the ground, to the
// door's own floor at its plane, where the Enter prompt shows.
for (const [i, d] of hub.doors.entries()) {
  const drop = hub.y - terrainAt(d.x + d.nx * 0.7, d.z + d.nz * 0.7) - GROUND_Y, { pos, out } = walkIn(d);
  const P0 = P.pos.clone();
  P.pos.copy(pos);
  const t = hubs.target();
  P.pos.copy(P0);
  if (Math.abs(pos.y - hub.y) > 0.1 || out > 0.6) fail('staff: door ' + i + ' (' + drop.toFixed(2) + ' m over the ground) is not walked up to: the walker stops ' + out.toFixed(2) + ' m out at ' + (pos.y - hub.y).toFixed(2) + ' m from its floor');
  else if (t?.key !== 'hub-in:nest' + i) fail('staff: no Enter prompt for door ' + i + ' at its top step');
  else console.log('hub door ' + i + ': ' + drop.toFixed(2) + ' m over the ground, walked up to ' + out.toFixed(2) + ' m out on its floor');
}
// The cap came after the boot warm (no prime): the glass stays plain until the first hub load compiles the faux glass.
if (glass.fauxes.some((m) => m.parent)) fail('staff: the faux glass is in the scene before a hub load compiled it');
// The Nest from 15 m out at its south door, drawn once with the plain glass so the campus round it has its programs.
const nestView = () => {
  const d = hub.doors[0];
  camera.position.set(d.x + d.nx * 15, hub.y + 1.7, d.z + d.nz * 15);
  camera.lookAt(d.x, hub.y + 3, d.z);
  renderer.render(scene, camera);
  return renderer.info.programs.length;
};
nestView();

const settle = () => new Promise((r) => setTimeout(r, 600));
// Each visit's lift frames (the same ride frame for frame): one slow in one visit only lost the CPU to something else.
const liftMs = [];
for (const visit of ['first', 'kept']) {
  if (visit === 'kept') await settle();
  const door = hub.doors[0];
  P.pos.set(door.x + door.nx * 1.2, hub.y, door.z + door.nz * 1.2);
  const t = hubs.target();
  if (!t) { fail(visit + ': no Enter prompt at the south door'); break; }
  t.act();
  await tick();
  if (!realm.fading) { fail(visit + ': the grant did not start the fade'); break; }
  let frames = 0, loadMs = 0, worst = 0, black = 0, lift = -1;
  const t0 = performance.now();
  while (realm.fading && frames < 5000) {
    const s0 = performance.now();
    realm.update(DT);
    const ms = performance.now() - s0;
    if (realm.fading?.load || (realm.fading && !realm.inside)) {
      black++;
      loadMs += ms;
      worst = Math.max(worst, ms);
    }
    if (lift < 0 && realm.fading?.done && !realm.fading.settle) lift = renderer.info.programs.length;
    hubs.update(DT, 0);
    camera.position.set(P.pos.x, P.pos.y + 1.6, P.pos.z);
    camera.rotation.set(0, P.heading + Math.PI, 0);
    renderer.render(scene, camera);
    frames++;
    await tick();
  }
  const wall = performance.now() - t0;
  if (!realm.inside || !hubs.inside) { fail(visit + ': not inside after ' + frames + ' frames'); break; }
  if (worst > 80) fail(visit + ': a frame of the load took ' + worst.toFixed(1) + ' ms (the loading scene stalls)');
  const floor = physics.groundAt(P.pos.x, P.pos.z, P.pos.y + 0.5, -1e4);
  if (Math.abs(floor - HUB.realmY) > 0.3) fail(visit + ': the floor where the player lands is at ' + floor.toFixed(2) + ', not ' + HUB.realmY);
  if (!opened.includes(hub.id)) fail(visit + ': the open listeners did not see the hub');
  if (interiors.inside?.id !== hub.id) fail(visit + ': Interiors does not have the player inside the hub');
  const staff = [...shopStaff.held.values()].flat();
  if (!staff.length || staff.some((n) => n.y < HUB.realmY - 5) || shopStaff.cast.bodies.people.parent !== scene) fail(visit + ': no shop staff at the realm\'s counters');
  const spots = interiors.hub?.spots ?? [];
  if (!spots.length || spots.some((s) => s.y < HUB.realmY + hub.levels[0] - 1 || s.y > HUB.realmY + hub.top)) fail(visit + ': spots are not at the realm\'s height');
  // Sit at a Level 1 table and stand up: the region is asked for the seat's key, the player sits on its grant, and the
  // seat is freed once they are up.
  const seatList = interiors.hub?.seats ?? [], si = seatList.findIndex((s) => Math.abs(s.ground - HUB.realmY) < 0.05 && s.table != null), sat = seatList[si];
  if (seatList.length !== hub.seats || seatList.some((s) => s.ground < HUB.realmY + hub.levels[0] - 1 || s.y > HUB.realmY + hub.top)) fail(visit + ': the hub has ' + seatList.length + ' seats, not ' + hub.seats + ' at the realm\'s height');
  if (!sat) fail(visit + ': no Level 1 seat at a table');
  else {
    P.pos.set(sat.x + Math.sin(sat.h) * 0.35, sat.ground, sat.z + Math.cos(sat.h) * 0.35);
    const t = hubs.target();
    if (t?.key !== 'hub-seat:' + si) fail(visit + ': no Sit at a Level 1 seat (' + t?.key + ')');
    else {
      t.act();
      await tick();
      if (!seats.sitting || !hubs.seating.held(si) || !sent.some(([k, m]) => k === 'seat' && m === 'h' + si)) fail(visit + ': not seated on h' + si + ' after the grant');
      if (hubs.target()) fail(visit + ': a seat or door offered while seated');
      seats.stand();
      hubs.update(DT, 0);
      if (sent.at(-1)?.[0] !== 'seat' || sent.at(-1)[1] !== null || hubs.seating.held(si)) fail(visit + ': the seat was not freed on standing up');
    }
  }
  // Call Elevator 3 on Level 1, ride it to Level 2, then call it back down from Level 1 (as main.js drives it: E through
  // Interiors.act, Interiors.hold in each physics step, Hubs.update each frame), drawing every frame.
  {
    const bank = interiors.hub?.bank, car = bank?.list[1], room = interiors.hub?.room, avatar = { queue() {}, root: { position: new THREE.Vector3(), rotation: { set() {} } } };
    const L1 = 1, L2 = 2, at = (u, v, level) => {
      const [x, z] = room.at(...liftAt(car.l, u, v));
      return P.pos.set(x, HUB.realmY + room.ly(level), z);
    };
    const prompt = () => {
      hubs.update(DT, 0);
      return interiors.prompt;
    };
    const ms = [], back = P.pos.clone();
    const frame = (n, until = () => false) => {
      for (let i = 0; i < n && !until(); i++) {
        const s0 = performance.now(), y0 = P.pos.y;
        interiors.hold(P, avatar, DT);
        hubs.update(DT, 0);
        ms.push(performance.now() - s0);
        if (Math.abs(P.pos.y - y0) / DT > TERMINAL) fail(visit + ': the ride moved the player ' + (P.pos.y - y0).toFixed(2) + ' m in a frame');
        if (!inHub(hub, P.pos.x, P.pos.y, P.pos.z)) fail(visit + ': a state during the ride is outside the hub (' + P.pos.toArray().map((v) => v.toFixed(1)) + ')');
        camera.position.set(P.pos.x, P.pos.y + 1.6, P.pos.z);
        renderer.render(scene, camera);
      }
    };
    if (!bank?.cars || !bank.parts || bank.cars.parent !== interiors.hub.group) fail(visit + ': the lifts have no cars or doors drawn');
    if (!car || car.l.levels.indexOf(L1) < 0 || car.l.levels.indexOf(L2) < 0) fail(visit + ': no Nest lift serving Levels 1 and 2');
    else {
      at(0, 1.0, L1);
      if (!/Call elevator/.test(prompt())) fail(visit + ': no Call elevator at the Level 1 landing (' + interiors.prompt + ')');
      interiors.act();
      frame(120, () => car.mode === 'open');
      if (car.mode !== 'open' || !car.gate) fail(visit + ': the doors did not open on the call (' + car.mode + ')');
      at(0, -LIFT.depth / 2, L1);
      if (!/Ride to Level 2/.test(prompt())) fail(visit + ': no Ride to Level 2 in the car (' + interiors.prompt + ')');
      interiors.act();
      const armed = prompt();
      if (!/^Level 2 · .*Next floor$/.test(armed) || /Ride to/.test(armed)) fail(visit + ': the prompt does not hold the floor picked (' + armed + ')');
      frame(400, () => car.mode === 'closing');
      if (car.mode !== 'closing' || prompt() !== 'Doors closing' || interiors.action) fail(visit + ': no Doors closing as the ride commits (' + car.mode + ', ' + interiors.prompt + ')');
      frame(400, () => interiors.riding);
      if (!interiors.riding) fail(visit + ': the ride did not start once the doors closed');
      if (interiors.action) fail(visit + ': E acts during the ride');
      frame(600, () => !interiors.riding);
      const floor = physics.groundAt(P.pos.x, P.pos.z, P.pos.y + 0.5, -1e4), want = HUB.realmY + room.ly(L2);
      if (interiors.riding || Math.abs(P.pos.y - want) > 0.05 || Math.abs(floor - want) > 0.05) fail(visit + ': not on Level 2 after the ride (at ' + P.pos.y.toFixed(2) + ', floor ' + floor.toFixed(2) + ')');
      frame(120, () => car.mode === 'open');
      if (car.mode !== 'open' || !car.gate) fail(visit + ': the doors did not open on Level 2');
      at(0, 1.2, L2);
      frame(600, () => car.mode === 'shut');
      if (car.mode !== 'shut' || car.gate) fail(visit + ': the doors did not close behind the player (' + car.mode + ')');
      at(0, 1.0, L1);
      if (!/Call elevator/.test(prompt())) fail(visit + ': no Call elevator on Level 1 with the car on Level 2');
      interiors.act();
      frame(600, () => car.mode === 'open');
      if (car.mode !== 'open' || car.y !== room.ly(L1)) fail(visit + ': the car did not come down to Level 1 on the call');
      const worst = [...ms].sort((a, b) => b - a);
      liftMs.push(ms);
      console.log('hub realm ' + visit + ' lift: ' + ms.length + ' frames, worst ' + worst[0].toFixed(2) + ' ms');
    }
    P.pos.copy(back);
  }
  // Three laps of the Agora, looking about; no program may link, and no frame's work may pass 4 ms in every lap (a
  // frame slow in one lap only lost the CPU to something else: verify runs checks side by side).
  const lap = [], start = P.pos.clone();
  for (let pass = 0; pass < 3; pass++) {
    P.pos.copy(start);
    for (let i = 0; i < 240; i++) {
      const a = (i / 240) * Math.PI * 2;
      P.pos.x += Math.sin(a) * 0.05;
      P.pos.z += Math.cos(a) * 0.05;
      P.pos.y = physics.groundAt(P.pos.x, P.pos.z, P.pos.y + 0.5, -1e4);
      camera.position.set(P.pos.x, P.pos.y + 1.6, P.pos.z);
      camera.rotation.set(0, a * 3, 0);
      const s0 = performance.now();
      realm.update(DT);
      hubs.update(DT, 0);
      hubs.target();
      const ms = performance.now() - s0;
      lap[i] = pass ? Math.min(lap[i], ms) : ms;
      renderer.render(scene, camera);
    }
  }
  const slow = Math.max(...lap);
  const fresh = renderer.info.programs.length - lift;
  if (lift < 0 || fresh) fail(visit + ': ' + fresh + ' program(s) linked once the loading scene lifted');
  if (slow > 4) fail(visit + ': a frame inside took ' + slow.toFixed(2) + ' ms');
  // Out by the door used.
  P.pos.set(door.x - door.nx, HUB.realmY + 0.02, door.z - door.nz);
  const out = hubs.target();
  if (!out) { fail(visit + ': no Leave prompt at the door inside'); break; }
  out.act();
  for (let i = 0; i < 60 && realm.fading; i++) {
    realm.update(DT);
    hubs.update(DT, 0);
    await tick();
  }
  if (realm.inside || hubs.inside || interiors.hub) fail(visit + ': still inside after leaving');
  if (Math.hypot(P.pos.x - door.x, P.pos.z - door.z) > 3 || Math.abs(P.pos.y - hub.y) > 1.5) fail(visit + ': landed at ' + [P.pos.x, P.pos.y, P.pos.z].map((v) => v.toFixed(1)) + ', not outside the door');
  if (scene.children.length < 3) fail(visit + ': the campus did not come back');
  // Back outside, the Nest's glass is the faux glass, compiled behind the loading scene: drawing it links nothing.
  if (glass.fauxes.some((m) => !m.parent) || glass.meshes.some((m) => m.parent)) fail(visit + ': the Nest\'s faux glass is not in place outside');
  const p1 = renderer.info.programs.length, p2 = nestView();
  if (p2 > p1) fail(visit + ': ' + (p2 - p1) + ' program(s) linked drawing the Nest outside after the hub');
  console.log(`hub realm ${visit}: ${black} frames behind the black, ${loadMs.toFixed(0)} ms of work in them (worst ${worst.toFixed(1)} ms), ${(wall / 1000).toFixed(1)} s wall; ${fresh} programs after, worst frame inside ${slow.toFixed(2)} ms`);
}
// Just out, the door waits for the landing state before it asks again (the region would answer 'mode').
const door0 = hub.doors[0], door2 = hub.doors[2];
P.pos.set(door0.x + door0.nx * 1.2, hub.y, door0.z + door0.nz * 1.2);
if (hubs.target()) fail('the door asks again before the leave has landed');
// The region holding the player by another door moves them out there, so they land where it expects.
listeners.get('hub')([0, 2]);
if (Math.hypot(P.pos.x - door2.x, P.pos.z - door2.z) > HUB.land) fail('a leave answered with another door did not move the player there');
// Put out by the region (states outside the hub): back out at the door it names, with no toast.
await settle();
P.pos.set(door0.x + door0.nx * 1.2, hub.y, door0.z + door0.nz * 1.2);
hubs.target()?.act();
await tick();
for (let i = 0; i < 600 && (realm.fading || !realm.inside); i++) {
  realm.update(DT);
  hubs.update(DT, 0);
  await tick();
}
if (!realm.inside) fail('evict: did not get inside');
listeners.get('hub')([0, 2, 'stray']);
for (let i = 0; i < 600 && (realm.inside || realm.fading); i++) {
  realm.update(DT);
  hubs.update(DT, 0);
  await tick();
}
if (realm.inside || hubs.inside) fail('evict: still inside after the region put the player out');
else if (Math.hypot(P.pos.x - door2.x, P.pos.z - door2.z) > 3) fail('evict: not put out at the door the region named');
// A teleport from inside (main.js teleport drops the hub first): out at once, the region told, and its answer moves no one.
await settle();
P.pos.set(door0.x + door0.nx * 1.2, hub.y, door0.z + door0.nz * 1.2);
hubs.target()?.act();
await tick();
for (let i = 0; i < 600 && (realm.fading || !realm.inside); i++) {
  realm.update(DT);
  hubs.update(DT, 0);
  await tick();
}
if (!realm.inside) fail('drop: did not get inside');
const asked = sent.length;
hubs.drop();
P.pos.set(0, heightAt(0, 0), 0);
await tick();
if (realm.inside || hubs.inside || interiors.hub || realm.fading) fail('drop: still in the hub after a teleport out');
if (!sent.slice(asked).some(([t, m]) => t === 'hub' && m[0] === 0)) fail('drop: the region was not told');
if (Math.hypot(P.pos.x, P.pos.z) > 0.01) fail('drop: the leave answer moved the player off the teleport');
if (scene.children.length < 3) fail('drop: the campus did not come back');
// A teleport during the leave's fade-out: the leave goes out first, then the travel, and the player stays at the teleport.
await settle();
P.pos.set(door0.x + door0.nx * 1.2, hub.y, door0.z + door0.nz * 1.2);
hubs.target()?.act();
await tick();
for (let i = 0; i < 600 && (realm.fading || !realm.inside); i++) {
  realm.update(DT);
  hubs.update(DT, 0);
  await tick();
}
P.pos.set(door0.x - door0.nx, HUB.realmY + 0.02, door0.z - door0.nz);
hubs.target()?.act();
realm.update(DT);
if (!realm.fading || !realm.inside) fail('fade drop: the leave did not start fading');
const before = sent.length;
hubs.drop();
P.pos.set(0, heightAt(0, 0), 0);
for (let i = 0; i < 60; i++) {
  realm.update(DT);
  hubs.update(DT, 0);
  await tick();
}
if (realm.inside || hubs.inside || realm.fading) fail('fade drop: still in the hub or fading after a teleport out');
if (sent.slice(before).filter(([t, m]) => t === 'hub' && m[0] === 0).length !== 1) fail('fade drop: the region was not told exactly once');
if (Math.hypot(P.pos.x, P.pos.z) > 0.01) fail('fade drop: the fade-out put the player back at the door');
// Asks in at a door (after the last landing), the grant starting the fade.
const askIn = async (d) => {
  await settle();
  P.pos.set(d.x + d.nx * 1.2, hub.y, d.z + d.nz * 1.2);
  const t = hubs.target();
  if (!t) return false;
  t.act();
  await tick();
  return !!realm.fading;
};
const step = async () => {
  realm.update(DT);
  hubs.update(DT, 0);
  camera.position.set(P.pos.x, P.pos.y + 1.6, P.pos.z);
  renderer.render(scene, camera);
  await tick();
};
// The view's size: the small one on Low, touch, data saver and 2G.
{
  const { viewSize, VIEW_SIZE } = await import('../src/activities/hubs/hubviewdata.js'), S = VIEW_SIZE.low, B = VIEW_SIZE.high;
  const cases = [[[1, false, null], B], [[3, false, { effectiveType: '4g' }], B], [[2, false, { effectiveType: '3g' }], B], [[0, false, null], S], [[2, true, null], S], [[1, false, { saveData: true }], S], [[3, false, { effectiveType: 'slow-2g' }], S], [[1, false, { effectiveType: '2g' }], S]];
  for (const [args, want] of cases) if (viewSize(...args) !== want) fail('view size ' + JSON.stringify(args) + ' is ' + viewSize(...args) + ', not ' + want);
}
// A stalled window view: five faces never arrive (until the fetch is cancelled), one arrives after the realm shows.
{
  const fetch0 = globalThis.fetch, bitmap0 = globalThis.createImageBitmap, init0 = renderer.initTexture;
  let decoded = 0, uploads = 0, lateAt = 0;
  globalThis.fetch = (url, opts) => {
    if (!/assets\/hubs\//.test(String(url))) return fetch0(url, opts);
    if (/-px-/.test(String(url))) return new Promise((r) => setTimeout(() => ((lateAt = performance.now()), r(new Response(new Uint8Array(8)))), VIEW_MS + 400));
    return new Promise((_, no) => opts?.signal?.addEventListener('abort', () => no(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  };
  globalThis.createImageBitmap = async () => (decoded++, { width: 1, height: 1, close() {} });
  renderer.initTexture = (t) => (uploads++, init0.call(renderer, t));
  try {
    const kids = scene.children.length;
    if (!(await askIn(hub.doors[0]))) fail('stalled view: the grant did not start the fade');
    const t0 = performance.now();
    let shown = -1, lift = -1;
    while (realm.fading && performance.now() - t0 < VIEW_MS + 5000) {
      await step();
      if (lift < 0 && realm.fading?.done && !realm.fading.settle) lift = renderer.info.programs.length;
      if (shown < 0 && realm.inside) shown = performance.now() - t0;
    }
    if (!realm.inside || !hubs.inside) fail('stalled view: not inside ' + ((performance.now() - t0) / 1000).toFixed(1) + ' s after the grant');
    else if (shown > VIEW_MS + 1500) fail('stalled view: the realm showed ' + shown.toFixed(0) + ' ms after the grant (view timeout ' + VIEW_MS + ' ms)');
    if (hubs.skyMat.uniforms.map.value || hubs.sky.parent) fail('stalled view: a window view shows');
    while (!lateAt && performance.now() - t0 < VIEW_MS + 3000) await step();
    for (let i = 0; i < 30; i++) await step();
    if (!lateAt) fail('stalled view: the late face never arrived');
    if (decoded || uploads) fail('stalled view: ' + decoded + ' decode(s) and ' + uploads + ' upload(s) of the window view');
    const fresh = renderer.info.programs.length - lift;
    if (lift < 0 || fresh) fail('stalled view: ' + fresh + ' program(s) linked once the loading scene lifted');
    console.log('hub realm stalled view: shown ' + shown.toFixed(0) + ' ms after the grant (timeout ' + VIEW_MS + '), ' + decoded + ' decodes, ' + fresh + ' programs after');
    hubs.drop();
    await tick();
    if (realm.inside || scene.children.length !== kids) fail('stalled view: the drop did not bring the campus back');
  } finally {
    globalThis.fetch = fetch0;
    globalThis.createImageBitmap = bitmap0;
    renderer.initTexture = init0;
  }
}
// Put out mid-load: (1) the region evicts while the kept group is re-laid ('slow', by door 2), (2) the socket goes
// during a fresh build. Each time: the campus back, the player outside the named door (else the one used), no hub
// shown, its colliders gone, the reason toasted.
for (const [name, fresh] of [['evict', false], ['lost', true]]) {
  try {
    const kids = scene.children.length, d0 = hub.doors[0], want = name === 'evict' ? hub.doors[2] : d0, t0 = toasts.length;
    if (fresh) hubs.kept.clear();
    if (!hubs.kept.has('nest') === !fresh) fail(name + ': the kept group is ' + (fresh ? '' : 'not ') + 'there before the visit');
    if (!(await askIn(d0))) { fail(name + ': the grant did not start the fade'); continue; }
    let built = 0;
    for (let i = 0; i < 600 && built < (fresh ? 4 : 1); i++) {
      await step();
      if (hubs.inside?.run.it) built++;
    }
    if (!realm.fading?.load || (fresh && hubs.inside?.run.st) || realm.inside) fail(name + ': the load was not under way when the zone went');
    if (name === 'evict') listeners.get('hub')([0, 2, 'slow']);
    else listeners.get('closed')();
    for (let i = 0; i < 120 && realm.fading; i++) await step();
    if (realm.inside || realm.fading || hubs.inside || hubs.busy || interiors.hub) fail(name + ': still in or loading the hub');
    if (Math.hypot(P.pos.x - want.x, P.pos.z - want.z) > 3 || Math.abs(P.pos.y - hub.y) > 1.5) fail(name + ': landed at ' + [P.pos.x, P.pos.y, P.pos.z].map((v) => v.toFixed(1)) + ', not outside the door');
    if (scene.children.length !== kids || realm.stash.children.length || hubs.root.parent) fail(name + ': the campus did not come back (' + scene.children.length + ' of ' + kids + ' shown, ' + realm.stash.children.length + ' stashed)');
    if (!hubs.load.hidden) fail(name + ': the loading scene still shows');
    if (ownerCounts()['hub:nest']) fail(name + ': the hub\'s colliders are still registered');
    if (!fresh && !hubs.kept.has('nest')) fail(name + ': the kept group was lost');
    const said = toasts.slice(t0);
    if (name === 'evict' ? said.join() !== 'Try again in a moment' : said.length) fail(name + ': toasted ' + JSON.stringify(said));
  } catch (e) {
    fail(name + ': threw ' + (e.stack || e));
  }
}
// And the next ask in opens the hub, floor and all.
if (!(await askIn(hub.doors[0]))) fail('after the aborts: the grant did not start the fade');
for (let i = 0; i < 5000 && realm.fading; i++) await step();
if (!realm.inside || !hubs.inside || Math.abs(physics.groundAt(P.pos.x, P.pos.z, P.pos.y + 0.5, -1e4) - HUB.realmY) > 0.3) fail('after the aborts: not inside on the hub\'s floor');
hubs.drop();
await tick();
if (sent.some(([t]) => t !== 'hub' && t !== 'seat')) fail('sent something other than hub and seat messages: ' + JSON.stringify(sent));
if (liftMs.length === 2) {
  const both = liftMs[0].slice(0, liftMs[1].length).map((v, i) => Math.min(v, liftMs[1][i])).sort((a, b) => b - a);
  if (both[0] > 4) fail('lift frames took ' + both.slice(0, 3).map((v) => v.toFixed(2)).join(', ') + ' ms in both visits');
}
process.exit(failed ? 1 : 0);
