// Courier's walk-up order and receipt (activities/courier/courier.js, couriertalk.js, courierfolk.js), gated on quoted
// board rows (COURIER_QUOTES): without quotes no walk-up sender stands; with them the nearest open offer's sender stands
// at its pickup and E on them opens the order: the first time a line and View order, then the terms; on a device that
// has seen a delivery through, the terms at once. Each step needs a fresh press (no repeats, nothing inside the guard),
// Take & collect sends the shown quote with collect, a requote shows the new terms and waits for another press, a
// refused collect keeps the taken job for Collect order and takes nothing else, Esc and a move key close it (the move
// still reaches play), typing and a remapped key are respected, and chat or the phone closes it. A quoted drop shows a
// receipt instead of the toast: credited and pending apart, the nearest open offer with Take (no collect) or Done, which
// closes itself. Keycaps show the live binding on desktop and none on touch. No map, no network: fetch is stubbed.
// node tools/courierwalkup-check.mjs
import './browserish.mjs';

let failed = 0;
const check = (ok, what, got) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what + (ok || got === undefined ? '' : '  ' + JSON.stringify(got))); };

const posts = [];
let answer = null, board = null;
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
globalThis.fetch = async (url, init = {}) => {
  if (!String(url).includes('/courier')) return reply(404, { error: 'none' });
  if (init.method === 'POST') {
    const body = JSON.parse(init.body);
    posts.push(body);
    return answer(body);
  }
  return reply(200, board());
};
globalThis.document.hidden = false;
globalThis.performance ??= { now: () => Date.now() };

const THREE = await import('three');
const { Courier, DONE } = await import('../src/activities/courier/courier.js');
const { CourierTalk, buttonsHtml } = await import('../src/activities/courier/couriertalk.js');
const { medalsOf, handOf, parOf, distOf } = await import('../src/activities/courier/courierdata.js');
const { bindings: K } = await import('../src/core/bindings.js');
const { store } = await import('../src/core/store.js');
const { GUARD_MS } = await import('../src/activities/quests/talk.js');

const views = [];
CourierTalk.prototype.draw = function () { views.push(this.view); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fresh = () => wait(GUARD_MS + 30);
const key = (code, more = {}) => {
  const e = { type: 'keydown', code, key: code, repeat: false, target: globalThis.document.body, defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...more };
  courier.talk.key(e);
  return e;
};
const ui = () => courier.talk.active ? courier.talk.view : null;
const text = (v) => v && [v.line, (v.body || '').replace(/<[^>]+>/g, ' '), v.buttons.map((b) => b.label + ':' + b.key).join(',')].join(' | ').replace(/\s+/g, ' ');

const par = parOf('near', distOf('noodle', 'fountain'));
const q = (on) => ({ on, silver: Math.round(on * 1.25), gold: Math.round(on * 1.5), late: Math.round(on / 2), tip: 100, ...medalsOf(par) });
const row = (id, from, to, tier, quote, more = {}) => ({ id, tier, from, to, dist: distOf(from, to), pay: quote?.on ?? 300, par, ...(quote ? { quote } : {}), ...more });
let rows = [];
let job = null;
board = () => ({ board: rows, job, today: 0, cool: {}, next: Date.now() + 60e3, level: 1 });

const at = handOf('bluechip');
const player = { pos: new THREE.Vector3(at.x + 1.2, 0, at.z), riding: false, driving: null, swimming: false };
const toasts = [];
let busy = false, playing = true;
const marks = { list: [], remove() {}, track(t) { marks.tracked = t; } };
const courier = new Courier({
  player, marks, toast: (t) => toasts.push(t), tips: { show() {} }, sync() {}, mark() {}, play: () => playing, delivered() { courier.deliveredCalls = (courier.deliveredCalls || 0) + 1; },
  scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), hud: {}, touch: false, lock() {}, busy: () => busy,
});
courier.folk.cast.hud = () => {};
const frame = (n = 2) => { for (let i = 0; i < n; i++) courier.update(1 / 60); };
const tick = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };
const reset = async (r, j = null) => {
  if (courier.talk.active) courier.talk.end('state');
  rows = r;
  job = j;
  courier.job = null;
  courier.data = null;
  await courier.refresh();
  frame();
};

// Gate off: rows without quotes stand nobody.
await reset([row('w.near.0', 'bluechip', 'fountain', 'near', null), row('w.near.1', 'noodle', 'fountain', 'near', null)]);
check(courier.folk.offerId === null && !courier.folk.walker.shown && courier.target('E') === null, 'without quotes no walk-up sender stands and E finds nothing', { id: courier.folk.offerId });

// Gate on: the nearest open offer; locked, taken and resting tiers never stand.
const near = row('w.near.0', 'bluechip', 'fountain', 'near', q(344));
await reset([row('w.mid.0', 'bluechip', 'totem', 'mid', q(700), { lock: 3 }), row('w.near.2', 'bluechip', 'gage', 'near', q(300), { taken: true }), row('w.near.1', 'noodle', 'fountain', 'near', q(320)), near]);
check(courier.folk.offerId === 'w.near.0' && courier.folk.walker.shown, 'the nearest unlocked, untaken quoted offer stands its sender at the pickup', courier.folk.offerId);
let t = courier.target('E');
check(t?.prompt === 'E Courier order' && t.key === courier.folk.walker, 'beside them E offers the Courier order', t?.prompt);
player.pos.x += 8;
check(courier.target('E') === null, 'out of reach, no target');
player.pos.x -= 8;

// First time: a line and View order, then the terms.
store.del(DONE);
t = courier.target('E');
t.act();
check(text(ui()) === 'Can you take this to Martha Piper Fountain? | | Decline:esc,View order:interact', 'the first walk-up opens on the line with View order and Decline', text(ui()));
let e = key('KeyE');
check(e.stopped && ui()?.line.startsWith('Can you'), 'a press inside the guard is held and moves nothing', ui()?.line);
await fresh();
e = key('KeyE', { repeat: true });
check(e.stopped && ui()?.line.startsWith('Can you'), 'a held key\u2019s repeat is held and moves nothing');
key('KeyE');
const terms = text(ui());
check(/Order for Martha Piper Fountain/.test(terms) && /Gold · \d:\d\d \$5\.16/.test(terms) && /On time \$3\.44/.test(terms) && /Late \$1\.72/.test(terms) && /Take & collect:interact/.test(terms) && /Decline:esc/.test(terms), 'a fresh press shows the order: route, Gold, on-time and late pay, Take & collect or Decline', terms);
check(posts.length === 0, 'reading the order takes nothing');
key('KeyE');
check(posts.length === 0, 'the step after needs its own fresh press too');

// Requote: the new terms in the panel, nothing taken, a fresh press takes on them.
const lower = q(300);
answer = () => reply(409, { error: 'requote', quote: lower });
await fresh();
key('KeyE');
await tick();
check(posts.length === 1 && posts[0].action === 'take' && posts[0].collect === true && JSON.stringify(posts[0].quote) === JSON.stringify(q(344)), 'Take & collect sends the shown quote with collect', posts[0]);
check(courier.job === null && ui() && /^Pay updated/.test(text(ui())) && /On time \$3\.00/.test(text(ui())), 'a requote shows the new terms in the panel and takes nothing', text(ui()));
key('KeyE');
check(posts.length === 1, 'the new terms need a fresh press');

// Collect refused: the job stays taken, nothing else is taken, Collect order retries.
answer = (b) => reply(200, { job: { ...near, quote: b.quote, state: 'taken', took: Date.now(), picked: null }, collect: 'ambiguous' });
await fresh();
key('KeyE');
await tick();
check(posts.length === 2 && JSON.stringify(posts[1].quote) === JSON.stringify(lower), 'the fresh press takes on the new quote', posts[1]);
frame();
check(!courier.talk.active && courier.job?.state === 'taken' && courier.job.id === 'w.near.0', 'a refused collect closes the panel and keeps the taken job', courier.job);
check(toasts.at(-1) === 'Close your other game tabs to deliver' && courier.target('E')?.prompt === 'E Collect order', 'it says why and the sender now takes Collect order', { toast: toasts.at(-1), prompt: courier.target('E')?.prompt });
check(courier.folk.offerId === null && posts.length === 2, 'no walk-up sender while a job is open, and no second take');
answer = (b) => reply(200, { job: { ...near, state: 'picked', took: Date.now(), picked: Date.now() } });
courier.target('E').act();
frame();
await tick();
check(posts.at(-1).action === 'pick' && courier.job.state === 'picked', 'Collect order picks it up through the normal handoff', posts.at(-1));

// Repeat: the terms at once, one press takes and collects.
store.set(DONE, 1);
await reset([near]);
posts.length = 0;
courier.target('E').act();
check(/Take & collect:interact/.test(text(ui())) && /Gold/.test(text(ui())), 'a repeat walk-up opens on the terms', text(ui()));
answer = (b) => reply(200, { job: { ...near, quote: b.quote, state: 'picked', took: Date.now(), picked: Date.now() } });
await fresh();
key('KeyE');
await tick();
check(posts.length === 1 && posts[0].collect === true && courier.job?.state === 'picked' && toasts.at(-1) === 'Picked up · Martha Piper Fountain', 'one intentional press takes and collects', { posts, toast: toasts.at(-1) });

// Decline, Esc and moving always close cleanly.
await reset([near]);
posts.length = 0;
courier.target('E').act();
courier.talk.onEsc();
check(!courier.talk.active && posts.length === 0, 'Esc declines and takes nothing');
courier.target('E').act();
await fresh();
e = key('KeyW');
check(!courier.talk.active && !e.stopped && !e.defaultPrevented, 'a move key closes it and still reaches play');
courier.target('E').act();
await fresh();
courier.talk.press('no');
check(!courier.talk.active && posts.length === 0, 'Decline closes it');
courier.target('E').act();
player.pos.x += 2;
frame();
check(!courier.talk.active, 'walking off closes it');
player.pos.x -= 2;
courier.target('E').act();
busy = true;
frame();
check(!courier.talk.active, 'chat, a view or the phone closes it');
courier.walkup(near, courier.folk.walker);
check(!courier.talk.active, 'and it never opens over them');
busy = false;
courier.target('E').act();
await fresh();
e = key('KeyE', { target: { tagName: 'INPUT' } });
check(!e.stopped && posts.length === 0, 'typing in a field is never taken');
courier.talk.end('done');

// Remaps: the live binding acts and labels the button; touch shows no keycaps.
K.set('interact', 0, 'KeyF');
check(/KeyF|>F</.test(buttonsHtml([{ id: 'take', label: 'Take', key: 'interact' }], false)) && /Esc/.test(buttonsHtml([{ id: 'no', label: 'Decline', key: 'esc' }], false)), 'desktop buttons show the remapped key and Esc', buttonsHtml([{ id: 'take', label: 'Take', key: 'interact' }], false));
check(!/kbd/.test(buttonsHtml([{ id: 'take', label: 'Take', key: 'interact' }, { id: 'no', label: 'Decline', key: 'esc' }], true)), 'touch buttons show no keycaps');
courier.target('E').act();
await fresh();
const before = ui().line;
e = key('KeyE');
check(!e.stopped && ui()?.line === before, 'the old key no longer acts after a remap');
store.del(DONE);
K.reset();

// Receipt: credited and pending apart, the next job, Done or Take.
const drop = async (d, next = []) => {
  await reset(next, { ...near, state: 'picked', took: Date.now() - 60e3, picked: Date.now() - 24e3, quote: q(344) });
  courier.job = { ...near, state: 'picked', took: Date.now() - 60e3, picked: Date.now() - 24e3, quote: q(344) };
  job = null;
  courier.pending = courier.folk.recipient;
  toasts.length = 0;
  posts.length = 0;
  answer = () => reply(200, d);
  await courier.arrive();
  await tick();
};
const next = row('w.near.1', 'noodle', 'fountain', 'near', q(320));
await drop({ pay: 520, paid: 100, pending: 420, tip: 0, medal: 'silver', late: false, leg: 61e3 }, [next]);
let r = text(ui());
check(/^Silver · 1:01/.test(r) && /Credited \$1\.00/.test(r) && /Pending \$4\.20/.test(r) && !/Credited \$5\.20/.test(r), 'the receipt shows the medal at the server\u2019s leg time (not the time since pickup) with credited and pending apart', r);
check(toasts.length === 0 && courier.deliveredCalls > 0 && store.get(DONE, 0) === 1, 'it replaces the drop toast; the quest still hears the drop and the device flag is set', toasts);
check(/Next Grand Noodle Emporium → Martha Piper Fountain · \d+ m away Gold · \d:\d\d \$4\.80 On time \$3\.20 Late \$1\.60/.test(r) && /Done:esc,Take:interact/.test(r), 'with the nearest open offer\u2019s full terms (Gold, on time, late) to Take, or Done', r);
check(ui()?.free === true, 'the receipt leaves play\u2019s touch controls in place');
courier.talk.onEsc();
check(!courier.talk.active && posts.length === 1, 'Done (Esc) closes it and takes nothing', posts.length);

await drop({ pay: 520, paid: 100, pending: 420, tip: 0, medal: 'silver', late: false }, [next]);
answer = () => reply(409, { error: 'requote', quote: q(280) });
await fresh();
key('KeyE');
await tick();
check(posts.at(-1).action === 'take' && !('collect' in posts.at(-1)) && JSON.stringify(posts.at(-1).quote) === JSON.stringify(q(320)), 'Take sends the next job\u2019s shown quote, without collect', posts.at(-1));
check(/Pay updated/.test(text(ui())) && /\$2\.80/.test(text(ui())) && !courier.job && !toasts.includes('Pay updated'), 'a requote on the next job shows in the receipt and takes nothing', text(ui()));
answer = (b) => reply(200, { job: { ...next, quote: b.quote, state: 'taken', took: Date.now(), picked: null } });
await fresh();
key('KeyE');
await tick();
check(!courier.talk.active && courier.job?.id === 'w.near.1' && courier.job.state === 'taken' && marks.tracked?.name === 'Grand Noodle Emporium', 'a fresh press takes it and points the tracker at its pickup', courier.job);

await drop({ pay: 600, paid: 600, pending: 0, tip: 0, medal: 'gold', late: false });
r = text(ui());
check(/^Gold/.test(r) && /Credited \$6\.00/.test(r) && !/Pending/.test(r) && /Done:interact$/.test(r), 'paid in full: no pending row; without a next job, Done takes the key', r);
courier.update(11);
check(!courier.talk.active, 'it closes itself');

await drop({ pay: 400, paid: 400, pending: 0, tip: 0, medal: null, late: true }, [next]);
await fresh();
key('KeyW');
check(!courier.talk.active && /Late/.test(text(views.at(-1))) && posts.length === 1, 'a late drop reads Late, and a move key closes the receipt');

await drop({ pay: 500, paid: 500 });
check(!courier.talk.active && toasts.at(-1) === 'Delivered · $5.00', 'an unquoted drop keeps the toast', toasts);

// A requote on the receipt's next job to a quote the pay limit cut: its pay, lower late pay and normal amount, before a fresh press.
await drop({ pay: 520, paid: 520, pending: 0, tip: 0, medal: 'gold', late: false, leg: 20e3 }, [next]);
answer = () => reply(409, { error: 'requote', quote: { ...q(320), on: 150, silver: 150, gold: 150, late: 75, tip: 0, full: 320, wait: 1 } });
await fresh();
key('KeyE');
await tick();
const cutNext = text(ui());
check(/Pay updated/.test(cutNext) && /On time \$1\.50/.test(cutNext) && /Late \$0\.75/.test(cutNext) && /Pay limit · normally \$3\.20/.test(cutNext) && !/Gold · \d/.test(cutNext.split('Pay updated')[1]) && !courier.job, 'a cut requote on the next job shows its pay, lower late pay and normal amount, and takes nothing', cutNext);
courier.talk.end('state');
store.set(DONE, 1);
await reset([row('w.near.0', 'bluechip', 'fountain', 'near', q(344))]);
courier.target('E').act();
check(!ui()?.free, 'a walk-up the player opened keeps the touch controls hidden, as Homecoming does');
courier.talk.end('state');

// A mixed board (stable fares on Nearby only): unquoted Across campus and Far never stand, even when nearer; the day
// runs to the server's `max` for the quoted tier, and none stands once it is reached.
store.set(DONE, 1);
const mixed = [row('w.mid.0', 'bluechip', 'totem', 'mid', null), row('w.far.0', 'bluechip', 'wesbrook', 'far', null), row('w.near.1', 'noodle', 'fountain', 'near', q(320))];
const board0 = board;
board = () => ({ ...board0(), today: 35, max: 40 });
await reset(mixed);
check(courier.folk.offerId === 'w.near.1' && courier.target('E') === null, 'on a mixed board only the quoted Nearby offer stands, not the nearer unquoted ones', courier.folk.offerId);
board = () => ({ ...board0(), today: 40, max: 40 });
await reset(mixed);
check(courier.folk.offerId === null, 'at the server\u2019s day limit nobody stands', courier.folk.offerId);
board = () => ({ ...board0(), today: 30 });
await reset(mixed);
check(courier.folk.offerId === null, 'without a server limit the listed day limit holds', courier.folk.offerId);
board = board0;
await drop({ pay: 520, paid: 520, pending: 0, tip: 0, medal: 'gold', late: false, leg: 20e3 }, mixed);
check(/Next Grand Noodle Emporium → Martha Piper Fountain/.test(text(ui())), 'the receipt\u2019s next job is the quoted Nearby one, never an unquoted tier', text(ui()));
courier.talk.end('state');

// A quote the pay limit cut: its pay with the normal amount, the lower late pay, no Gold line that pays the same.
store.set(DONE, 1);
await reset([row('w.near.0', 'bluechip', 'fountain', 'near', { ...q(344), on: 150, silver: 150, gold: 150, late: 75, tip: 0, full: 344, wait: 1 })]);
courier.target('E').act();
let cutText = text(ui());
check(/On time \$1\.50/.test(cutText) && /Late \$0\.75/.test(cutText) && /Pay limit · normally \$3\.44/.test(cutText) && !/Gold/.test(cutText), 'a cut quote shows its pay, its lower late pay and the normal amount', cutText);
await reset([row('w.near.0', 'bluechip', 'fountain', 'near', { ...q(344), on: 0, silver: 0, gold: 0, late: 0, tip: 0, full: 344, wait: 1 })]);
courier.target('E').act();
cutText = text(ui());
check(/On time \$0\.00/.test(cutText) && /Pay limit reached · normally \$3\.44/.test(cutText) && !/Late/.test(cutText), 'a quote the limit funds nothing says so', cutText);
courier.talk.end('state');

if (failed) process.exit(1);
