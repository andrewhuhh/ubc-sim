// Flip cue check: landing a movement flip (a tumble flip on foot, a bike flip) plays no chime. The two-note G5-D6
// triangle "bloop" (Traverse.playClean) was the trick-points award sound and outlived the points (#17); the race
// checkpoint cue (audio/racecues.js gate) keeps the same two notes on purpose. Real Traverse, Tumble and raceCue code
// with browser globals and the Web Audio context stubbed to record every oscillator.
// node tools/flipcue-check.mjs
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
const { Traverse } = await src('player/traverse.js');
const { Tumble } = await src('player/tumble.js');
const { raceCue } = await src('audio/racecues.js');

const TURN = Math.PI * 2;
let tones = [];
const param = (rec) => ({ value: 0, setValueAtTime(v) { rec?.(v); }, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
const node = () => ({ connect: (n) => n, start() {}, stop() {} });
const actx = {
  currentTime: 0,
  createOscillator() {
    const o = { ...node(), type: 'sine' };
    o.frequency = param((f) => tones.push({ type: o.type, f }));
    return o;
  },
  createGain: () => ({ ...node(), gain: param() }),
};
const sound = { ctx: actx, sfx: {}, pink: null, live: () => true, out: () => ({}), grain() {}, thump() {} };
const bloop = () => tones.some((t) => t.type === 'triangle' && t.f === 784) && tones.some((t) => t.type === 'triangle' && t.f === 1175);

function player(riding) {
  const P = { pos: new THREE.Vector3(), vel: new THREE.Vector3(0, -6, riding ? 8 : 5), heading: 0, grounded: true, air: 0, swimming: false, climbing: false, riding };
  const trav = Object.create(Traverse.prototype);
  Object.assign(trav, {
    P, ctx: { sound, avatar: {} }, tumble: new Tumble(), trickQueued: false, kind: null, done: false, flip: 0, goal: 0, tuck: 0, held: false,
    rope: null, mantle: null, slide: null, soft: 0, stun: 0, fwdIn: 0, sideIn: 0,
  });
  return trav;
}

let checks = 0;
const check = (name, fn) => { tones = []; fn(); checks++; console.log('ok  ' + name); };

check('the cue itself (Traverse.playClean) still plays G5 then D6', () => {
  player(false).playClean();
  assert.ok(bloop(), 'playClean no longer plays its two notes');
});

check('a whole tumble flip on foot lands with no chime', () => {
  const trav = player(false);
  trav.tumble.pitch = TURN + 0.1;
  trav.orient(1 / 60, true);
  assert.ok(!bloop(), 'a landed flip played the old trick-points chime');
});

check('a cartwheel on foot lands with no chime', () => {
  const trav = player(false);
  trav.tumble.roll = -TURN + 0.05;
  trav.orient(1 / 60, true);
  assert.ok(!bloop(), 'a landed cartwheel played the old trick-points chime');
});

check('a clean bike flip lands with no chime', () => {
  const trav = player(true);
  Object.assign(trav, { kind: 'bike', goal: TURN, flip: TURN - 0.2 });
  trav.spin(1 / 60, false);
  assert.equal(trav.done, true, 'the bike flip did not land clean');
  assert.ok(!bloop(), 'a landed bike flip played the old trick-points chime');
});

check('the race checkpoint cue still plays G5 then D6', () => {
  raceCue(sound, 'gate');
  assert.ok(bloop(), 'raceCue gate lost its two notes');
});

console.log(checks + ' flip cue checks passed');
