import assert from 'node:assert/strict';
import { register } from 'node:module';

const three = new URL('../vendor/three.module.min.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent('export function resolve(s,c,n){return n(s==="three"?' + JSON.stringify(three) + ':s,c)}'));
const memory = new Map(), elements = new Map();
const any = new Proxy(function () {}, {
  get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any,
  apply: () => any, construct: () => any, set: () => true,
});
const context = new Proxy({ measureText: (text) => ({ width: text.length * 20 }) }, { get: (o, k) => o[k] ?? (() => {}) });
const element = () => ({ hidden: true, dataset: {}, style: {}, attributes: new Set(), innerHTML: '', textContent: '', addEventListener() {}, toggleAttribute(name, on) { if (on) this.attributes.add(name); else this.attributes.delete(name); }, getContext: () => context });
Object.assign(globalThis, {
  window: globalThis, location: { search: '', hostname: 'localhost', href: 'http://localhost/' },
  localStorage: { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) },
  document: new Proxy({ createElement: element, getElementById: (id) => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); } }, { get: (o, k) => o[k] ?? any }),
  addEventListener() {}, innerWidth: 1280, innerHeight: 720, matchMedia: () => any, requestAnimationFrame() {},
});
const THREE = await import(three);
const { TimeTrials } = await import('../src/activities/trials/timetrials.js');
const { saves } = await import('../src/net/saves.js');
const { TRIALS } = await import('../src/activities/trials/trialroutes.js');
let fun = true, view = 1, active = true, driving = null;
const player = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), riding: false, heading: 0 };
const trials = new TimeTrials({
  scene: new THREE.Scene(), player, bike: { speed: 0 }, toast() {}, state: () => 'play', active: () => active, driving: () => driving,
  fun: { get: () => fun, force: (v) => { fun = v; }, restore: (v) => { fun = v; assert.equal(trials.forcedMode, null); assert.equal(trials.firstPerson, false); } },
  view: { get: () => view, force: () => { view = 3; }, restore: (v) => { view = v; } },
  mapImage: { canvas: element(), minx: -3000, minz: -3000, scale: 1 },
});
const mall = trials.routes.find((r) => r.id === 'mall');
player.pos.copy(mall.gates[0].p);
trials.near = mall;
active = false;
assert.equal(trials.press(), false, 'another activity blocks joining a queue');
assert.equal(trials.start(mall), false, 'another activity blocks server start callbacks');
assert.equal(trials.run, null);
active = true;
trials.start(mall);
active = false;
trials.update(0.01);
assert.equal(trials.run, null, 'entering another activity cancels an existing run');
assert.equal(view, 1);
assert.equal(fun, true);
active = true;
trials.start(mall);
assert.equal(trials.forcedMode, false);
assert.equal(trials.firstPerson, true);
assert.equal(fun, false);
assert.equal(view, 3);
fun = true; view = 0;
trials.update(0.01);
assert.equal(fun, false, 'mode is enforced throughout countdown');
assert.equal(view, 3, 'camera is enforced throughout countdown');
trials.stop('abort');
assert.equal(fun, true);
assert.equal(view, 1);
assert.equal(trials.forcedMode, null);
assert.equal(trials.firstPerson, false);

trials.start(mall);
trials.run.time = 12000;
trials.finish(trials.run);
assert.equal(trials.result.practice, true);
assert.equal(trials.best.mall, undefined, 'offline practice never writes ranked bests');
assert.equal(view, 1);
trials.hud();
assert.match(elements.get('run-kind').textContent, /UNRANKED/);

let policy;
trials.racing.update = (p, value) => { policy = value; };
trials.start(mall, { at: trials.racing.now() + 3000 });
trials.update(0.01);
assert.deepEqual(policy, { mode: 'normal', mount: 'foot', firstPerson: true });
trials.netDrop(mall, 'race');
assert.equal(trials.run, null, 'disconnect cancels instead of switching to local ranking');
assert.equal(view, 1);
assert.equal(fun, true);
assert.equal(trials.best.mall, undefined);

trials.start(mall, { at: trials.racing.now() + 3000 });
trials.netFinish(11000);
assert.equal(trials.run.phase, 'wait');
assert.equal(trials.best.mall.t, 11000);
view = 0; fun = true;
trials.update(0.01);
assert.equal(view, 3, 'camera remains locked while waiting for results');
assert.equal(fun, false, 'mode remains locked while waiting for results');
trials.netResults(mall, [{ name: 'Runner', ms: 11000, me: true }]);
assert.equal(trials.result.record, true);
assert.equal(view, 1);
assert.equal(fun, true);
trials.start(mall, { at: trials.racing.now() + 3000 });
trials.netFinish(10500);
trials.netDrop(mall, 'race');
assert.equal(trials.run, null);
assert.equal(trials.result.time, 10500, 'disconnect after verified finish preserves the recorded result');
assert.equal(view, 1);
assert.equal(fun, true);

const canopy = trials.routes.find((r) => r.id === 'canopy');
assert.equal(trials.mapped.has(canopy.id), false);
assert.equal(trials.discoveredPlaces().length, 0);
assert.ok(canopy.markers.every((m) => !m.visible));
player.pos.copy(canopy.gates[0].p);
trials.update(0.01);
assert.equal(trials.mapped.has(canopy.id), true);
assert.deepEqual(saves.get('trialDiscoveries'), ['canopy']);
assert.equal(trials.discoveredPlaces()[0].name, canopy.name);
assert.ok(canopy.markers.every((m) => !m.visible), 'discovery does not expose aerial checkpoints');
trials.start(canopy);
trials.run.phase = 'go';
trials.meetups.update(trials.run);
assert.equal(canopy.markers.filter((m) => m.visible).length, 3);
const gate = canopy.gates[canopy.seq[0]].p;
player.pos.copy(gate).add(new THREE.Vector3(0, -20, 0));
trials.last.copy(player.pos);
trials.step(trials.run, 0.01);
assert.equal(trials.run.k, 0, 'passing underneath an aerial checkpoint does not count');
player.pos.copy(gate);
trials.last.copy(gate);
trials.step(trials.run, 0.01);
assert.equal(trials.run.k, 1, 'aerial checkpoint counts at its actual height');
trials.stop('abort');
assert.ok(canopy.markers.every((m) => !m.visible));
const marine = trials.routes.find((r) => r.id === 'marine');
player.pos.set(marine.def.meetup[0], marine.gates[0].p.y, marine.def.meetup[1]);
driving = 'car';
trials.update(0.01);
assert.equal(trials.near, marine, 'the parking lot board opens the meetup HUD');
assert.match(trials.refusal(marine), /road marks/);
assert.equal(trials.start(marine), false, 'parking lot is not the road starting grid');
player.pos.copy(marine.gates[0].p);
assert.equal(trials.refusal(marine), '');
Object.defineProperty(trials.racing, 'online', { value: true });
trials.racing.leaderboard = async () => ({ route: marine.id, entries: [{ name: '<Runner>', ms: 12345, me: true }] });
await trials.refreshBoard(marine, true);
trials.result = null;
trials.hud();
assert.match(elements.get('run-records').innerHTML, /&#60;Runner&#62;/, 'leaderboard names are escaped');
assert.match(elements.get('run-records').innerHTML, /0:12.3/);
assert(elements.get('run').attributes.has('data-live'), 'the meetup HUD must not swallow the race key as popup dismissal');
trials.racing.lobby = { route: marine, ends: Date.now() + 90000, members: [], wait: false };
trials.hud();
assert(elements.get('run').attributes.has('data-live'), 'the lobby HUD must not swallow the ready key');
trials.racing.lobby = null;
trials.racing.leaderboard = async () => { throw new Error('offline'); };
trials.boards.delete(marine.id);
await trials.refreshBoard(marine, true);
trials.hud();
assert.match(elements.get('run-records').innerHTML, /Records unavailable/);
assert.equal(TRIALS.some((r) => ['loop', 'wreck', 'core', 'thunderbird', 'hop'].includes(r.id)), false);
console.log('trials-client-check: camera/mode locks, restore paths, server policy, unranked practice, discovery and aerial checkpoints OK');
