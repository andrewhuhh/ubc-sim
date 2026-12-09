// Checks that a ball fight throw at another fighter lands, with the real client (activities/ballfight/ballfight.js) and
// avatars in Node: two fighters in a zone, the thrower's camera in first person (fights force it), the
// crosshair on the target's chest at several ranges and angles, a throw, then the ball's flight until it
// lands. A throw on target must report a hit; one aimed well beside the target must not.
// node tools/fight-hit-check.mjs                               the client alone, with the region's replies played in
// node tools/fight-hit-check.mjs --url http://localhost:8787   two clients over the real region (wrangler dev): B must lose a pip on both
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import './browserish.mjs';

const arg = (k) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : null;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const el = () => {
  const e = {
    style: { setProperty() {} }, dataset: {}, children: [], hidden: false, textContent: '', innerHTML: '', offsetWidth: 0,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    append(...c) { e.children.push(...c); }, appendChild(c) { e.children.push(c); return c; }, prepend() {}, insertBefore(c) { return c; }, remove() {},
    closest: () => el(), addEventListener() {}, removeEventListener() {}, setAttribute() {}, removeAttribute() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }), querySelector: () => el(), querySelectorAll: () => [], getContext: () => null,
    get firstChild() { return el(); },
  };
  return e;
};
const canvas = document.createElement;
Object.assign(document, { createElement: (t) => (t === 'canvas' ? canvas(t) : el()), createElementNS: () => el(), createTextNode: () => el(), getElementById: () => el(), querySelector: () => el(), body: el(), documentElement: el(), hidden: false });
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });

const THREE = await import('three');
const { loadTerrain, heightAt } = await import('../src/world/terrain.js');
await loadTerrain();
const { Avatar } = await import('../src/player/avatar.js');
const { BallFight } = await import('../src/activities/ballfight/ballfight.js');
const { ZONES } = await import('../src/activities/ballfight/fightdata.js');

const ZONE = ZONES.findIndex((z) => z.id === 'stadium');
const { x: ZX, z: ZZ } = ZONES[ZONE];
/** The view in a fight: first person, the eyes just above the head height (metres behind the head, to the right and up). */
const VIEWS = [{ name: 'First person', dist: 0, side: 0, up: 0.05 }];
const HEAD = 1.62, CHEST = 1.25;

/** A fighter's client: the real BallFight, its player and avatar, and a camera placed like the game's. */
function client(scene, x, z, net, players) {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
  const P = { pos: new THREE.Vector3(x, heightAt(x, z), z), vel: new THREE.Vector3(), heading: 0, grounded: true, driving: null, riding: false, seat: null };
  const avatar = new Avatar({ name: 'x', top: 'tee' });
  avatar.root.position.copy(P.pos);
  scene.add(avatar.root);
  const physics = { list: [], query() {}, contains: () => false, interiors: null };
  const fight = new BallFight({ scene, camera, canvas: el(), cam: {}, player: P, avatar, physics, buildings: null, sound: null, toast() {}, tips: null, state: () => 'play', busy: () => false, inside: () => false, teleport() {} });
  fight.attachNet(net, players);
  /** Puts the crosshair on `to` from view v, the player facing it. */
  const aim = (to, v) => {
    const yaw = Math.atan2(to.x - P.pos.x, to.z - P.pos.z);
    P.heading = yaw;
    avatar.root.rotation.y = yaw;
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), right = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw));
    camera.position.set(P.pos.x, P.pos.y + HEAD + v.up, P.pos.z).addScaledVector(right, v.side).addScaledVector(fwd, -v.dist);
    camera.lookAt(to);
    camera.updateMatrixWorld(true);
  };
  return { fight, P, avatar, camera, aim };
}

/** Stand-in net: records what the client sends and plays the region's replies to it. */
function fakeNet(selfId) {
  const handlers = new Map();
  const sent = [];
  return {
    selfId, kind: 'relay', sent,
    on(type, cb) { (handlers.get(type) || handlers.set(type, new Set()).get(type)).add(cb); return () => handlers.get(type).delete(cb); },
    send(type, data) { sent.push([type, data]); },
    emit(type, d, from = null) { for (const cb of handlers.get(type) || []) cb(d, from); },
  };
}

function local() {
  const bad = [];
  const cases = [];
  for (const v of VIEWS) for (const [range, angle] of [[10, 0], [10, 35], [18, -20], [6, 60], [60, 0], [80, 15]]) cases.push({ v, range, angle, off: 0, hit: true });
  for (const v of VIEWS) cases.push({ v, range: 10, angle: 0, off: 1.3, hit: false });
  for (const c of cases) {
    const scene = new THREE.Scene();
    const na = fakeNet('ann'), nb = fakeNet('bo');
    const others = new Map();
    const A = client(scene, ZX, ZZ, na, { avatarOf: (id) => others.get(id) || null });
    const a = (c.angle * Math.PI) / 180;
    const bx = ZX + Math.sin(a) * c.range, bz = ZZ + Math.cos(a) * c.range;
    const B = client(scene, bx, bz, nb, { avatarOf: (id) => (id === 'ann' ? A.avatar : null) });
    others.set('bo', B.avatar);
    B.avatar.root.rotation.y = Math.atan2(ZX - bx, ZZ - bz);
    for (const [n, other] of [[na, 'bo'], [nb, 'ann']]) {
      n.emit('bf', { on: 1, zone: ZONE, lock: 0, wait: 0, v: 1 });
      n.emit('bf', { from: other, on: 1, zone: ZONE, v: 1 }, other);
    }
    scene.updateMatrixWorld(true);
    const to = B.avatar.root.position.clone();
    to.y += CHEST;
    to.addScaledVector(new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), c.off);
    A.aim(to, c.v);
    A.fight.throw();
    for (let t = 0; t < 1; t += 1 / 60) {
      scene.updateMatrixWorld(true);
      A.fight.update(1 / 60);
      A.fight.physics(1 / 60);
    }
    const hit = na.sent.some(([t, d]) => t === 'hit' && d.target === 'bo');
    const what = c.v.name + ' view, ' + c.range + ' m at ' + c.angle + '°' + (c.off ? ', ' + c.off + ' m beside' : '');
    if (c.hit && !hit) bad.push('a throw on target missed: ' + what);
    if (!c.hit && hit) bad.push('a throw beside the target hit: ' + what);
  }
  return bad;
}

/** One client process for --url: the real net.js over the relay, RemotePlayers and BallFight, driven by the parent. */
async function remote(url, room, name, x, z) {
  globalThis.location = new URL(url + '/?room=' + room);
  const res = await fetch(url + '/api/session', { method: 'POST', headers: { 'X-UBCSim-Protocol': '2' } });
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith('ubcsim_session=')).split(';')[0];
  const NodeWS = globalThis.WebSocket;
  globalThis.WebSocket = class extends NodeWS { constructor(u) { super(u, { headers: { Cookie: cookie } }); } };
  const { createNet } = await import('../src/net/net.js');
  const { RemotePlayers } = await import('../src/net/players.js');
  const scene = new THREE.Scene();
  const net = createNet({ room, name, look: { name, top: 'tee' } });
  const players = new RemotePlayers(scene, net, el());
  const me = client(scene, x, z, net, players);
  let last = performance.now();
  setInterval(() => {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    net.update(dt, { x: me.P.pos.x, y: me.P.pos.y, z: me.P.pos.z, heading: me.P.heading, mode: 'idle', speed: 0 });
    players.update(dt, me.camera, me.P.pos, true, me.P);
    scene.updateMatrixWorld(true);
    me.fight.update(dt);
    me.fight.physics(dt);
  }, 16);
  process.on('message', (m) => {
    const reply = (v) => process.send({ id: m.id, v });
    if (m.cmd === 'state') return reply({ id: net.selfId, zone: me.fight.zone, pips: me.fight.pips, fighters: Object.fromEntries([...me.fight.fighters].map(([k, f]) => [k, f.pips])), seen: [...net.peers.keys()].filter((k) => players.avatarOf(k)) });
    if (m.cmd === 'join') return reply(me.fight.toggle());
    if (m.cmd === 'throw') {
      const to = players.avatarOf(m.target)?.root.position.clone();
      if (!to) return reply(false);
      to.y += CHEST;
      me.aim(to, VIEWS[0]);
      me.fight.throw();
      return reply(true);
    }
  });
  process.send({ ready: true });
}

async function server(url) {
  const room = 'fightcheck-' + Math.random().toString(36).slice(2, 8);
  const self = fileURLToPath(import.meta.url);
  const spawn = (name, x, z) => {
    const p = fork(self, ['--client', url, room, name, String(x), String(z)], { stdio: 'inherit' });
    let n = 0;
    const waits = new Map();
    const ready = new Promise((r) => p.once('message', r));
    p.on('message', (m) => m.id && waits.get(m.id)?.(m.v));
    return { p, ready, ask: (cmd, extra = {}) => new Promise((r) => { const id = ++n; waits.set(id, r); p.send({ id, cmd, ...extra }); }) };
  };
  const until = async (fn, what, ms = 10000) => {
    for (let t = 0; t < ms; t += 100) {
      const v = await fn();
      if (v) return v;
      await sleep(100);
    }
    throw new Error('timed out: ' + what);
  };
  const A = spawn('Ann', ZX, ZZ), B = spawn('Bo', ZX + 10, ZZ);
  const bad = [];
  try {
    await Promise.all([A.ready, B.ready]);
    const a = await until(async () => { const s = await A.ask('state'); return s.seen.length && s; }, 'A sees B');
    const b = await until(async () => { const s = await B.ask('state'); return s.seen.length && s; }, 'B sees A');
    await A.ask('join');
    await B.ask('join');
    await until(async () => (await A.ask('state')).fighters[b.id] === 3 && (await B.ask('state')).fighters[a.id] === 3, 'both joined');
    await A.ask('throw', { target: b.id });
    await until(async () => (await B.ask('state')).pips === 2 && (await A.ask('state')).fighters[b.id] === 2, 'B loses a pip on both clients', 4000);
  } catch (e) {
    bad.push(e.message + ' (A ' + JSON.stringify(await A.ask('state')) + ', B ' + JSON.stringify(await B.ask('state')) + ')');
  } finally {
    A.p.kill();
    B.p.kill();
  }
  return bad;
}

if (process.argv[2] === '--client') {
  const [url, room, name, x, z] = process.argv.slice(3);
  await remote(url, room, name, Number(x), Number(z));
} else {
  const url = arg('url');
  const bad = url ? await server(url) : local();
  if (bad.length) {
    console.error(bad.join('\n'));
    process.exit(1);
  }
  console.log('fight hits: ' + (url ? 'a throw from 10 m takes a pip on both clients over ' + url : 'throws on target land from every view and range, throws beside miss'));
  process.exit(0);
}
