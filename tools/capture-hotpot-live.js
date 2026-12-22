// Big Way Hot Pot under real input (tools/capture.js interior=bigway&hotpot=live, driven by tools/hotpot-test.mjs): the
// layout in its world frame with its own colliders under the real Physics and interior floors, and the real HotPot, Clubs
// arbitration, Seats, TouchControls, LeaveNudge and ledger with a frame loop. main.js's part runs from its own source with
// stand-in systems: resolveTarget, updatePrompt, the E dispatcher and turnCamera. Still simulated: the walk (3 m/s down
// the stick or the movement keys), the camera (the eye over the feet or the seat), the avatar's body and the wallet HUD.
// The bill is the offline prediction's (net/ledger.js). No terrain, campus or world data.
import * as THREE from 'three';
import { BIGWAY } from '../src/activities/venues/venuedata.js';
import { venues } from '../src/activities/venues/venues.js';
import { Clubs } from '../src/activities/clubs/clubs.js';
import { ClubUI } from '../src/activities/kit/clubkit.js';
import { Interiors } from '../src/interiors/interiors.js';
import { Physics } from '../src/world/physics.js';
import { Seats } from '../src/world/furniture.js';
import { LeaveNudge } from '../src/ui/leave.js';
import { TouchControls } from '../src/ui/touch.js';
import { TOUCH } from '../src/core/quality.js';
import { bindings as K, norm } from '../src/core/bindings.js';
import { pick, facing, BODY, PressHold, stackPrompt } from '../src/core/interact.js';
import { lookDelta } from '../src/player/lookinput.js';
import { earn, spend, balance, heldBalance } from '../src/economy/wallet.js';

const WALK = 3, EYE = 1.6, SEAT_EYE = 0.75, TALL = 1.7, R = 0.36;
const none = () => null, off = () => false;

export async function liveHotpot(room, group, scene, camera, renderer, canvas) {
  const MAIN = await fetch('src/main.js').then((r) => r.text());
  const cut = (from, to) => {
    const a = MAIN.indexOf(from), b = a < 0 ? -1 : MAIN.indexOf(to, a + from.length);
    if (a < 0 || b < 0) throw new Error('main.js no longer has ' + JSON.stringify(from) + ' .. ' + JSON.stringify(to));
    return MAIN.slice(a, b);
  };
  const html = await fetch('index.html').then((r) => r.text()), hudEl = new DOMParser().parseFromString(html, 'text/html').getElementById('hud');
  hudEl.hidden = false;
  document.body.append(hudEl);
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh' });
  group.position.set(room.o.x, room.y, room.o.z);
  group.rotation.set(0, -room.o.a, 0);
  document.getElementById('minimap').hidden = true;

  const handlers = { open: [], close: [] }, it = { frame: room.o, rec: {} }, st = { e: it, room, y: room.y, spots: room.spots };
  const physics = new Physics({ buildings: [] });
  const interiors = Object.assign(Object.create(Interiors.prototype), { physics, rooms: () => [st], inside: it, prompt: '', riders: [], find: (m) => (m.id === BIGWAY.place.id ? it : null), on: (k, fn) => handlers[k].push(fn) });
  physics.extra.push(interiors);
  const player = { pos: new THREE.Vector3(...((p) => [p[0], room.y + room.levels[1], p[1]])(room.at(17, 6))), vel: new THREE.Vector3(), grounded: true, heading: 0 };
  const cam = { yaw: 0, pitch: 0 }, keys = new Set(), log = [], avatar = { queue() {}, root: new THREE.Object3D() };
  const fishing = { equipped: false, prompt: '', touchRod() {}, signTarget: none }, fight = { active: false, prompt: '', call: null, toggle() {}, swing() {} }, clubGear = { active: false, ads: false, list: [], weapon: { name: '' }, releaseFire() {}, select() {} };
  let clubs = null, touch = null, target = null;
  const seats = new Seats({ player, avatar, physics, interiors, sound: null, state: () => 'play', get clubs() { return clubs; }, fishing, bikeNear: off });
  const ctx = { scene, camera, player, cam, interiors, seats, state: () => 'play', toast: (t) => log.push(t), tips: { show: (id) => log.push('tip:' + id), hide() {} }, net: { send: (k, d) => log.push(k + ':' + d.c) } };
  const ui = new ClubUI(), v = venues(ctx, ui).find((x) => x.V.id === BIGWAY.id);
  clubs = Object.assign(Object.create(Clubs.prototype), { ctx, ui, list: [v], festival: { active: null, focus: null, playing: false } });
  const leave = new LeaveNudge([() => clubs.leaving]);

  const target_ = { target: none }, fx = {
    state: 'play', K, PressHold, pick, facing, BODY, stackPrompt, lookDelta, camera, cam, seats, interiors, fishing, fight, clubGear, clubs, P: player, aim: { x: 0, z: -1 }, $: (id) => document.getElementById(id), escHtml: String,
    get target() { return target; }, settings: { invertY: false, fov: 70 }, rig: { firstPerson: true }, focused: off, engaged: new Proxy({}, { get: () => off }),
    busStops: { open: false, prompt: null }, study: { active: false }, drone: { on: false }, meets: { prompt: '', seatTarget: none }, drive: { dist: Infinity, prompt: '' }, bikeDist: () => Infinity, bike: {}, bikeMesh: null, toggleBike() {},
    mp: { net: { peers: new Map() } }, social: {}, openProfile() {}, openLocker() {}, sports: { held: false, target: none }, posters: { placing: false, target: none }, shops: { target: null }, helm: { target: none }, cabin: { target: none }, newsBoard: null,
    lobbies: target_, valet: target_, shopStaff: target_, hubFolk: target_, quests: target_, courier: target_, hubs: target_, units: { target: () => [] }, fungi: { target: () => [] }, world: { crowd: { talkTargets: () => [] } },
    notices: { target: none, onKey: off, update() {}, arm() {} }, farm: { prompt: '' }, lines: { prompt: '' }, farming: { prompt: '' }, realm: {}, decor: {},
  };
  const source = [cut('const isTyping = (e) =>', '\n'), cut('function turnCamera(', 'let partyHud'), cut('const press = new PressHold();', "addEventListener('keydown', (e) => {\n  if (!K.is(e, 'dismiss')"),
    cut('const PLAYER_REACH', '\n'), cut('function resolveTarget() {', 'function updatePrompt() {'), cut('function updatePrompt() {', 'function hourSetting()'), 'return { resolveTarget, updatePrompt, turnCamera };'].join('\n');
  const main = new Function('fx', 'with (fx) { return (() => {\n' + source + '\n})(); }')(new Proxy(fx, { has: (t, k) => k in t }));
  addEventListener('keydown', (e) => keys.add(norm(e.code)));
  addEventListener('keyup', (e) => keys.delete(norm(e.code)));

  if (TOUCH) {
    touch = new TouchControls({
      state: () => 'play', fight, fishing, clubGear, sports: { ready: off, press() {}, release() {} }, fun: off, driving: off, bikeCallable: off, chatty: off, sound: { start() {} }, sling() {}, openMap() {}, phoneOut: off, putAway() {},
      leaving: () => leave.visible, look: (dx, dy, k) => main.turnCamera(dx, dy, k, 1),
    });
  }

  const open = () => { interiors.inside = it; for (const fn of handlers.open) fn(it, st); };
  const close = () => { interiors.inside = null; for (const fn of handlers.close) fn(it, st); };
  open();

  const move = (dt) => {
    const stick = touch?.move ?? { x: 0, y: 0 }, held = (id) => (K.held(keys, id) ? 1 : 0), clamp = (n) => Math.max(-1, Math.min(1, n));
    const fwd = clamp(held('forward') - held('back') + stick.y), side = clamp(held('right') - held('left') + stick.x);
    if (seats.hold(fwd !== 0 || side !== 0)) return;
    const l = Math.max(1, Math.hypot(fwd, side)), P = player.pos, fromY = P.y;
    P.x += ((-Math.sin(cam.yaw) * fwd + Math.cos(cam.yaw) * side) / l) * WALK * dt;
    P.z += ((-Math.cos(cam.yaw) * fwd - Math.sin(cam.yaw) * side) / l) * WALK * dt;
    physics.resolve(P, R, TALL);
    P.y = physics.groundAt(P.x, P.z, fromY, room.y - 1);
    player.grounded = true;
  };
  const eye = () => {
    camera.position.set(player.pos.x, seats.sitting ? seats.seat.y + SEAT_EYE : player.pos.y + EYE, player.pos.z);
    camera.rotation.set(-cam.pitch, cam.yaw, 0, 'YXZ');
    camera.updateMatrixWorld(true);
  };
  const size = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.fov = 70;
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  let last = performance.now(), sized = false, error = null;
  const loop = (now) => {
    try {
      if (!sized) { size(); sized = true; }
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      move(dt);
      eye();
      clubs.update(dt);
      v.cast.tags(camera, false);
      target = main.resolveTarget();
      main.updatePrompt();
      leave.update(true, K.held(keys, 'leave'));
      document.getElementById('cash').textContent = '$' + ((heldBalance() ?? balance()) / 100).toFixed(2);
      touch?.update();
      if (window.pot.draw) renderer.render(scene, camera);
    } catch (e) { error ??= String(e.stack || e); }
    requestAnimationFrame(loop);
  };
  const S = v.site, world = (s, t) => room.at(s, t);
  const head = (x, y, z) => {
    const dx = x - player.pos.x, dz = z - player.pos.z;
    cam.yaw = Math.atan2(-dx, -dz);
    cam.pitch = Math.atan2(player.pos.y + EYE - y, Math.hypot(dx, dz));
  };
  const thing = (role, id) => {
    const at = (role === 'pan' ? v.pans : v.pots).filter((p) => p.id === id).sort((a, b) => Math.hypot(a.sp.x - player.pos.x, a.sp.z - player.pos.z) - Math.hypot(b.sp.x - player.pos.x, b.sp.z - player.pos.z))[0].at;
    return at[Math.floor(at.length / 2)];
  };
  window.pot = {
    draw: true, venue: v,
    view: () => ({
      error, state: v.run?.state ?? null, picks: v.run?.picks.length ?? null, guess: v.run?.guess ?? null, left: v.run?.left ?? null, result: v.run?.result ?? null, focus: v.focus?.id ?? null,
      prompt: document.getElementById('prompt').hidden ? '' : document.getElementById('prompt').textContent.trim(), pills: [...document.querySelectorAll('#touch .t-pill')].map((b) => b.textContent.trim()), hud: document.getElementById('club-hud')?.hidden === false,
      sitting: seats.sitting, at: room.local(player.pos.x, player.pos.z), y: player.pos.y - room.y, floor: room.levels[1], cents: balance(), shown: document.getElementById('cash').textContent, best: { ...v.best }, log: log.slice(-4), said: v.till?.bubble ?? null,
      cast: v.cast.people.length, bowl: v.bowl.mesh.visible && S.group.visible, clear: ((p) => { const q = p.clone(); physics.resolve(q, R, TALL); return q.distanceTo(p) < 1e-3; })(player.pos), kbd: [...document.querySelectorAll('#touch kbd, #club-hud kbd, #prompt kbd, #leave kbd')].filter((k) => k.offsetParent).length,
    }),
    spot: (role) => ((sp) => ({ s: sp.s, t: sp.t }))(S.spot(role)),
    seat: () => ((sp) => { const [ds, dt] = S.dir(sp); return { s: sp.s, t: sp.t, ds, dt }; })(v.seats.find((x) => !x.taken && x.sp.s > 9 && x.sp.t < 8 && x.sp.t > 3).sp),
    put: (s, t) => { const [x, z] = world(s, t); player.pos.set(x, room.y + room.levels[1], z); },
    face: (s, t, y = EYE) => { const [x, z] = world(s, t); head(x, room.y + room.levels[1] + y, z); },
    lookAt: (role, id) => { const p = thing(role, id); head(p.x, p.y, p.z); },
    screen: (role, id) => { const p = thing(role, id).clone().project(camera); return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight }; },
    pay: (cents) => { const d = cents - balance(); if (d > 0) earn(d / 100, 'cairn'); else if (d < 0) spend(-d, 'test'); },
    /** An ordinary seat in the open, as a bench gives one: no use, no point to rise to. */
    stool: () => { const [x, z] = world(16, 6.5); seats.sit({ x, z, y: S.y + 0.45, h: 0, ground: S.y, shape: null }); },
    open, close,
  };
  requestAnimationFrame(loop);
  return { stage: 'live', touch: TOUCH };
}
