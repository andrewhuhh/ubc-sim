// Race passenger end to end, against a running API dev server (wrangler dev on :8787, with short race timings:
// RACE_LOBBY_MS=1800, RACE_COUNT_MS=1000 and RACE_RIDE_MS=600 in .dev.vars). Two scripted sessions (POST /api/session with
// the protocol header): the driver joins the Grand Loop lobby over a raw race socket and confirms its passenger with the
// real activities/races/racing.js Racing.confirmRider; the passenger runs the real client code in
// Node (activities/races/ridealong.js RideAlong, player/driving.js Driving over world/vehicles.js, and the lock in
// activities/races/meets.js seatLocked/seatTarget), seated in a club coupe in the lot whose driver is the driver's net id.
// It checks: the passenger waits for the driver's confirmation and then boards (aboard), a stranger is refused, gets the go naming the driver, can't get out or switch seats during the race,
// the driver streams through every gate and finishes, the passenger is dropped (unride done) and released, and D1 has a
// race_records row for the driver and none for the passenger (wrangler d1 execute --local).
// Not a *-check: verify doesn't run it. node tools/raceride-e2e.mjs [--base http://127.0.0.1:8787]
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.argv.includes('--base') ? process.argv[process.argv.indexOf('--base') + 1] : 'http://127.0.0.1:8787';
const THREE_URL = pathToFileURL(path.join(ROOT, 'vendor/three.module.min.js')).href;
register('data:text/javascript,' + encodeURIComponent('export async function resolve(s, c, n) { return n(s === "three" ? ' + JSON.stringify(THREE_URL) + ' : s, c); }'));
const mem = new Map();
const any = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any),
  apply: () => any,
  construct: () => any,
  set: () => true,
});
const base = new URL(BASE);
Object.assign(globalThis, {
  location: { search: '', hostname: base.hostname, host: base.host, protocol: base.protocol, href: BASE + '/' },
  localStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) },
  window: globalThis, document: any, addEventListener() {}, innerWidth: 1280, innerHeight: 720, matchMedia: () => any, requestAnimationFrame() {},
});
const src = (p) => import(pathToFileURL(path.join(ROOT, 'src', p)).href);
const THREE = await import(THREE_URL);
const { PROTOCOL, SESSION_COOKIE, RACE } = await src('net/protocol.js');
const { COURSES } = await src('activities/races/coursedata.js');
const { course } = await src('activities/races/racerules.js');

const log = (s) => console.log(s);
let checks = 0;
const ok = (name, v) => { assert.ok(v, name); checks++; log('ok  ' + name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (name, fn, ms = 8000) => {
  for (const t0 = Date.now(); ; await sleep(20)) {
    const v = fn();
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error('timed out: ' + name);
  }
};

/** A guest session: its cookie and account id. */
async function session() {
  const res = await fetch(BASE + '/api/session', { method: 'POST', headers: { 'X-UBCSim-Protocol': String(PROTOCOL), 'Content-Type': 'application/json' } });
  const data = await res.json();
  assert.ok(res.ok, 'POST /api/session ' + res.status + ': ' + JSON.stringify(data));
  const token = new RegExp(SESSION_COOKIE + '=([^;]*)').exec(res.headers.get('set-cookie'))[1];
  return { cookie: SESSION_COOKIE + '=' + token, id: data.account.id };
}

const ROUTE = 'grandloop', room = 'e2e' + Math.random().toString(36).slice(2, 8);
const [drv, pax] = [await session(), await session()];
log('sessions: driver ' + drv.id + ', passenger ' + pax.id + ', room ' + room);

// The passenger's race socket is the client's own (net/race.js raceSocket); the browser would send its cookie.
const NodeSocket = globalThis.WebSocket;
globalThis.WebSocket = class extends NodeSocket {
  constructor(url) {
    super(url, { headers: { Cookie: pax.cookie } });
  }
};

// The driver: a raw race socket, the lobby, ready, then positions through every gate after the go.
const dws = new NodeSocket(BASE.replace(/^http/, 'ws') + RACE.path + '?room=' + room + '&route=' + ROUTE + '&pid=drv', { headers: { Cookie: drv.cookie } });
const dmsgs = [];
dws.onmessage = (e) => dmsgs.push(JSON.parse(e.data));
const dsend = (m) => dws.send(JSON.stringify(m));
const dme = (await until('driver hi', () => dmsgs.find((m) => m[0] === 'hi')))[3];
await until('driver lobby', () => dmsgs.find((m) => m[0] === 'lobby'));
ok('driver ' + dme + ' is in the ' + ROUTE + ' lobby', true);

// The passenger client: real Driving over real vehicles, a club coupe in the Grand Loop lot, passenger seat.
const { Driving } = await src('player/driving.js');
const { addVehicles } = await src('world/vehicles.js');
const { RideAlong } = await src('activities/races/ridealong.js');
const { Meets } = await src('activities/races/meets.js');
const { Racing } = await src('activities/races/racing.js');
const { account } = await src('net/account.js');
account.online = true;
const def = COURSES.find((c) => c.id === ROUTE), [lx, lz] = def.lot;
const group = new THREE.Group();
const vehicles = addVehicles({ vehicles: { car: [], bus: [] } }, group, (m) => m, { loan: [{ kind: 'coupe', x: lx, z: lz, a: 0 }] });
const coupe = vehicles.items[0];
const P = { pos: new THREE.Vector3(lx, 0, lz), vel: new THREE.Vector3(), heading: 0, grounded: true, air: 0 };
const toasts = [];
const toast = (t) => toasts.push(t);
const meets = Object.create(Meets.prototype);
const drive = new Driving({
  player: P, avatar: { root: new THREE.Object3D(), queue() {} }, vehicles, selfId: 'pax', physics: { groundAt: () => 0, resolve() {} }, water: () => null,
  open: () => true, busy: () => false, clubGear: { active: false }, sound: {}, toast, send() {}, bail() {}, players: { avatarOf: () => null },
  locked: () => meets.seatLocked,
});
Object.assign(drive, { collide() {}, allowed: () => true });
const routes = [{ def, id: def.id, name: def.name, short: 'Grand Loop', plan: course(ROUTE) }];
const ride = new RideAlong({ net: { room, selfId: 'pax' }, player: P, toast }, routes);
Object.assign(meets, { ctx: { player: P, toast }, run: null, ride, racing: { race: null } });
const heard = [];
const on = ride.on.bind(ride);
ride.on = (m) => { heard.push(m); on(m); };
drive.enter(coupe, 1);
coupe.driver = 'drv';
P.pos.set(lx, 0, lz);
ok('passenger sits in seat 1 of a club coupe in the lot', drive.it === coupe && drive.idx === 1 && P.driving === drive);
const tick = setInterval(() => ride.update(true), 50);

// The driver's side of the seat: the real Racing.confirmRider over its raw socket, its coupe holding 'pax' in seat 1.
const dcar = {}, driver = Object.assign(Object.create(Racing.prototype), { sock: { send: dsend }, me: dme, lobby: {}, race: null, rider: { sock: null, pid: null, at: 0 } });
const DP = { driving: { it: dcar, idx: 0, remoteSeat: new Map() } };
driver.confirmRider(DP);
await new Promise((r) => setTimeout(r, 300));
ok('unconfirmed, the passenger waits: no aboard, no noride', !heard.some((m) => m[0] === 'aboard' || m[0] === 'noride') && !!ride.sock);
DP.driving.remoteSeat.set('pax', [dcar, 1]);
await new Promise((r) => setTimeout(r, 350));
driver.confirmRider(DP);
const aboard = await until('aboard', () => heard.find((m) => m[0] === 'aboard'));
ok('the driver confirms pax and the server seats them: aboard ' + aboard[1], aboard[1] === dme && ride.ride?.driver === dme);
const zws = new NodeSocket(BASE.replace(/^http/, 'ws') + RACE.path + '?room=' + room + '&route=' + ROUTE + '&pid=zed&ride=drv', { headers: { Cookie: (await session()).cookie } });
const zmsgs = [];
zws.onmessage = (e) => zmsgs.push(JSON.parse(e.data));
await until('stranger noride', () => zmsgs.find((m) => m[0] === 'noride'));
ok('a stranger asking to ride the same driver is refused', !zmsgs.some((m) => m[0] === 'aboard'));
ok('before the go the passenger is not locked in', !meets.seatLocked);
dsend(['ready', true]);
const go = await until('driver go', () => dmsgs.find((m) => m[0] === 'go'));
const pgo = await until('passenger go', () => heard.find((m) => m[0] === 'go'));
ok('the passenger gets the go naming the driver (ride ' + pgo[1].ride + ')', pgo[1].ride === dme && pgo[1].at === go[1].at);
ok('the passenger is not a racer: racers ' + JSON.stringify(go[1].racers.map((r) => r[0])), go[1].racers.length === 1 && go[1].racers[0][0] === dme);
ok('locked in during the countdown', meets.seatLocked && !!ride.run);

const before = toasts.length;
ok('an E tap is refused (Driving.press)', drive.press() === false && P.driving === drive && drive.idx === 1);
const target = meets.seatTarget();
ok('the seat target has no hold to get out and an empty prompt', target && !target.hold && target.prompt === '');
target.act();
ok('its tap toasts "' + toasts.at(-1) + '"', toasts.at(-1) === 'Riding until the finish');
const swapped = drive.swap();
ok('a seat swap is refused (Driving.swap) with "' + toasts.at(-1) + '"', swapped === false && drive.idx === 1 && toasts.at(-1) === 'Not during a race' && toasts.length === before + 2);
ok('the clear course and traffic ghost apply (racers ' + [...(meets.racers() || [])].join(',') + ', ghost is the coupe)', meets.racers()?.has('drv') && meets.ghost() === coupe);

// The driver: on the slot during the countdown, then through every gate after the go.
const slot = go[1].racers[0][3], at = go[1].at, offset = Date.now() - (dmsgs.find((m) => m[0] === 'hi')[1]);
const serverNow = () => Date.now() - offset;
await until('the go', () => serverNow() > at + 30, 5000);
ok('the race is on: the passenger run is in phase ' + ride.run?.phase, ride.run?.phase === 'go' && meets.seatLocked);
ok('still refused after the go', drive.press() === false && drive.swap() === false && P.driving === drive);
const { seq } = course(ROUTE);
let t = serverNow();
dsend(['p', slot[0], 0, slot[1], slot[2], t, 0]);
for (const g of seq) {
  await sleep(8);
  t = Math.max(t + 1, serverNow());
  dsend(['p', g.x, g.y ?? 0, g.z, 0, t, 0]);
}
const f = await until('passenger hears the finish', () => heard.find((m) => m[0] === 'f' && m[1] === dme), 10000);
ok('the passenger hears the driver finish in ' + f[3] + ' ms (' + seq.length + ' gates)', f[3] >= 0);
const un = await until('unride', () => heard.find((m) => m[0] === 'unride'));
ok('the passenger is dropped: unride ' + un[1], un[1] === 'done');
await until('released', () => !ride.ride);
ok('released: no ride, the lock is off', !meets.seatLocked && !meets.seatTarget() && meets.racers() == null);
ok('E now gets out (Driving.press)', drive.press() === true && !P.driving);
await until('driver results', () => dmsgs.find((m) => m[0] === 'res'));
const res = dmsgs.find((m) => m[0] === 'res')[1];
ok('results list only the driver: ' + JSON.stringify(res), res.length === 1 && res[0][3] === dme);
clearInterval(tick);
try { dws.close(); } catch {}

const sql = "SELECT account_id, route, name, ms FROM race_records WHERE route = '" + ROUTE + "' AND account_id IN ('" + drv.id + "', '" + pax.id + "')";
const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'ubc-sim', '--local', '--json', '--command', sql], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
log('d1: ' + sql);
log(out.trim());
const rows = JSON.parse(out)[0].results;
ok('D1 has the driver\'s race_records row', rows.some((r) => r.account_id === drv.id && r.ms === f[3]));
ok('D1 has no race_records row for the passenger', !rows.some((r) => r.account_id === pax.id));
log('raceride-e2e: ' + checks + ' checks ok');
process.exit(0);
