// Checks the out-of-bounds return (src/world/bounds.js) with stand-ins for the game: inside SAFE nothing counts; outside,
// the HUD counts OUT.count s down, then the region is asked once and the return runs on its grant (leave activities, get
// out of a vehicle and park it, land at the fountain, in that order); a refusal asks again, and too many refusals, no
// answer or no region (peer to peer) still return; coming back inside clears the count; another rule owning the player
// (the ball fight) or a stopped game holds it; a passenger whose driver has gone returns at once; the edge tip shows
// only heading out within OUT.warn m.
// Run: node tools/bounds-return-check.mjs
import { Bounds } from '../src/world/bounds.js';
import { SAFE, OUT } from '../src/world/bounddata.js';

const fails = [];
const check = (name, fn) => { try { fn(); } catch (e) { fails.push(name + ': ' + e.message); } };
const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(what + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };

function rig({ relay = true, held = false, alone = false } = {}) {
  const log = [], on = {}, shown = [];
  const P = { pos: { x: SAFE[2] - 100, z: 0 } };
  const ctx = {
    player: P, toast: (t) => log.push('toast:' + t),
    hud: { show: (left) => shown.push(left), hide: () => log.push('hide') },
    tips: { show: (id) => log.push('tip:' + id) },
    net: { on: (type, cb) => { on[type] = cb; }, send: (type) => log.push('send:' + type) },
    live: () => true, held: () => r.held, alone: () => r.alone, relay: () => r.relay,
    wall: (x, z) => log.push('wall:' + x + ',' + z), stop: () => log.push('stop'), park: () => log.push('park'), land: () => { log.push('land'); r.in(); },
  };
  const r = { relay, held, alone, P, log, shown, on, b: new Bounds(ctx) };
  r.run = (secs, dt = 1 / 60) => { for (let t = 0; t < secs - 1e-9; t += dt) r.b.update(dt); };
  r.out = () => { P.pos.x = SAFE[2] + 20; };
  r.in = () => { P.pos.x = SAFE[2] - 100; };
  r.went = () => log.filter((l) => ['stop', 'park', 'land'].includes(l) || l.startsWith('toast'));
  return r;
}
const BACK = ['stop', 'park', 'land', 'toast:Back at the fountain'];

check('inside SAFE nothing counts', () => {
  const r = rig();
  r.run(10);
  eq(r.shown.length, 0, 'counts shown');
  eq(r.went(), [], 'return');
});
check('outside, the count runs down and the region is asked once, then the grant sends the player back', () => {
  const r = rig();
  r.out();
  r.run(OUT.count - 0.1);
  eq([...new Set(r.shown)], [4, 3, 2, 1], 'count');
  eq(r.log.filter((l) => l === 'send:back').length, 0, 'asked early');
  r.run(0.2);
  eq(r.log.filter((l) => l === 'send:back').length, 1, 'asks');
  r.run(0.5);
  eq(r.log.filter((l) => l === 'send:back').length, 1, 'asks again while waiting');
  r.on.back(1, 'peer');
  eq(r.went(), [], 'a peer answered');
  r.on.back(1);
  eq(r.went(), BACK, 'return');
});
check('a refusal asks again; three refusals still return', () => {
  const r = rig();
  r.out();
  r.run(OUT.count + 0.05);
  r.on.back(0);
  eq(r.went(), [], 'returned on the first refusal');
  r.run(0.6);
  eq(r.log.filter((l) => l === 'send:back').length, 2, 'asks again');
  r.on.back(0);
  r.run(0.6);
  r.on.back(0);
  eq(r.went(), BACK, 'return');
});
check('no answer, or no region, still returns', () => {
  const r = rig();
  r.out();
  r.run(OUT.count + 0.05);
  r.run(1.6);
  eq(r.went(), BACK, 'return after the wait');
  const p = rig({ relay: false });
  p.out();
  p.run(OUT.count + 0.05);
  eq(p.log.includes('send:back'), false, 'asked with no region');
  eq(p.went(), BACK, 'return with no region');
});
check('coming back inside clears the count', () => {
  const r = rig();
  r.out();
  r.run(3);
  r.in();
  r.run(0.1);
  r.out();
  r.run(3);
  eq(r.went(), [], 'returned');
  eq(r.log.includes('send:back'), false, 'asked');
});
check('another rule owning the player holds the count', () => {
  const r = rig({ held: true });
  r.out();
  r.run(10);
  eq(r.shown.length, 0, 'counts shown');
  eq(r.went(), [], 'return');
});
check("the region's hard-wall answer puts the player where it holds them; a peer's is ignored", () => {
  const r = rig();
  r.on.wall([10, 1, 20], 'peer');
  r.on.wall([10, 1, 20]);
  eq(r.log.filter((l) => l.startsWith('wall')), ['wall:10,20'], 'wall');
});
check('a passenger whose driver has gone returns at once', () => {
  const r = rig({ alone: true });
  r.out();
  r.run(0.05);
  eq(r.went(), BACK, 'return');
});
check('the edge tip shows heading out near the edge, not heading in or far inside', () => {
  const r = rig();
  r.P.pos.x = SAFE[2] - OUT.warn - 50;
  r.run(0.1);
  for (let i = 0; i < 40; i++) { r.P.pos.x += 2; r.b.update(1 / 60); }
  eq(r.log.filter((l) => l === 'tip:bounds').length > 0, true, 'tip heading out');
  const q = rig();
  q.P.pos.x = SAFE[2] - 5;
  q.run(0.1);
  for (let i = 0; i < 40; i++) { q.P.pos.x -= 2; q.b.update(1 / 60); }
  eq(q.log.includes('tip:bounds'), false, 'tip heading in');
});

if (fails.length) {
  for (const f of fails) console.error('bounds-return-check: ' + f);
  process.exit(1);
}
console.log('bounds-return-check: count, ask, grant, retries, fallbacks, holds, passengers and the edge tip: OK');
