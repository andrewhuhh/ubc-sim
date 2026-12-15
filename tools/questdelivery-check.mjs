// The Homecoming Courier step after a handoff (UBCS-622): the real Courier's confirmed drop asks the quest server at once,
// the tracker reads "Delivered · checking" (never "Take a job") until the server answers, only the server's step moves
// it, a slow answer sends no second ask, a refused or missing one retries and then leaves the fact check to it, a drop
// the Courier server refused asks nothing, a quest untracked in the Notebook stays untracked, and main.js wires the drop to the quests. No map, no network: fetch is stubbed.
// node tools/questdelivery-check.mjs
import fs from 'node:fs';
import './browserish.mjs';

let failed = 0;
const check = (ok, what, got) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what + (ok || got === undefined ? '' : '  ' + JSON.stringify(got))); };

const posts = [];
let quest = null, drop = null;
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
globalThis.fetch = async (url, init = {}) => {
  const path = String(url).replace(/^.*\/api/, '');
  if (path.startsWith('/quests') && init.method === 'POST') {
    const d = { body: JSON.parse(init.body) };
    posts.push(d);
    const r = await new Promise((res) => (d.answer = res, quest?.(d)));
    if (r === 'offline') throw new TypeError('offline');
    return r;
  }
  if (path.startsWith('/courier')) return drop();
  return reply(404, { error: 'none' });
};

const THREE = await import('three');
const els = {};
const el = (id) => (els[id] ||= { id, hidden: true, dataset: {}, style: { setProperty() {}, transform: '' }, innerHTML: '', textContent: '', offsetHeight: 0 });
globalThis.document.getElementById = el;
globalThis.document.hidden = false;
const { QuestTracker } = await import('../src/ui/tracker.js');
const { Quests } = await import('../src/activities/quests/quests.js');
const { Courier } = await import('../src/activities/courier/courier.js');
const { QUEST } = await import('../src/activities/quests/questdata.js');
const Q = QUEST.homecoming, DEL = Q.steps.findIndex((s) => s.id === 'deliver');

const tick = async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); };
const tracker = new QuestTracker();
const marks = { list: [], remove() {}, track() {} };
let courier;
const quests = new Quests({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), player: { pos: new THREE.Vector3() }, toast() {}, tips: { show() {} }, tracker, job: () => courier.job, inside: () => false, state: () => 'play' }, { riders: [] });
quests.out.hud = quests.in.hud = () => {};
courier = new Courier({ player: {}, marks, toast() {}, tips: { show() {} }, sync() {}, mark() {}, play: () => true, delivered: () => quests.delivered() });
courier.folk = { say() {}, set() {}, update() {}, active: 'n' };
const detail = () => [...el('tk-list').innerHTML.matchAll(/<li[^>]*><span>([^<]*)<\/span>/g)].map((m) => m[1])[1];
const frames = async (s, dt = 0.5) => { for (let t = 0; t < s; t += dt) { quests.update(dt); await tick(); } quests.update(0); };
const handOver = async (ok = true) => {
  courier.job = { id: 'j' + posts.length, state: 'picked', from: 'bluechip', to: 'totem', picked: Date.now(), par: 600000 };
  courier.pending = 'n';
  drop = () => (ok ? reply(200, { pay: 500, paid: 500 }) : reply(409, { error: 'too_soon' }));
  await courier.arrive();
};
const at = async (step) => { quests.set(step); quests.settling = 0; quests.checking = false; quests.t = 0; posts.length = 0; quest = null; await frames(0.5); };

await at(DEL);
await handOver();
quests.update(0);
check(posts.length === 1 && posts[0].body.op === 'check' && posts[0].body.id === Q.id, 'a confirmed handoff asks the quest server at once', posts.map((p) => p.body));
check(detail() === 'Delivered · checking', 'until it answers, the step reads as checking, not "Take a job"', detail());
await frames(10);
check(posts.length === 1 && quests.step === DEL && detail() === 'Delivered · checking', 'a slow answer: no second ask, no advance, still checking', { posts: posts.length, step: quests.step, detail: detail() });
posts[0]?.answer(reply(200, { id: Q.id, step: DEL + 1, done: false, passed: DEL }));
await frames(0.5);
check(quests.step === DEL + 1 && el('tk-list').innerHTML.includes(Q.steps[DEL + 1].name) && !el('tk-list').innerHTML.includes('checking'), 'the server\'s answer moves it to the next step', { step: quests.step });

await at(DEL);
quest = (d) => d.answer(reply(200, { id: Q.id, step: DEL, done: false }));
await handOver();
await frames(0.5);
check(quests.step === DEL && detail() === 'Take a job in Courier on your phone' && posts.length === 1, 'the server keeps the step: back to taking a job, asked once', { step: quests.step, detail: detail(), posts: posts.length });

await at(DEL);
quest = (d) => d.answer(reply(409, { error: 'busy' }));
await handOver();
await frames(20);
check(quests.step === DEL && posts.length === 3, 'refused: never advances, tries three times', { step: quests.step, posts: posts.length });
check(detail() === 'Delivered · checking', 'refused: the step stays checking, not "Take a job"', detail());
await frames(31);
check(posts.length === 4, 'then the regular fact check takes over', posts.length);
quest = (d) => d.answer(reply(200, { id: Q.id, step: DEL + 1, done: false, passed: DEL }));
await frames(31);
check(quests.step === DEL + 1, 'and its answer moves it', quests.step);

await at(DEL);
quest = (d) => d.answer('offline');
await handOver();
await frames(10);
check(quests.step === DEL && posts.length === 3 && detail() === 'Delivered · checking', 'offline: no advance, three tries, still checking', { step: quests.step, posts: posts.length, detail: detail() });

await at(DEL);
await handOver(false);
await frames(5);
check(posts.length === 0 && detail() === 'Hand over the order · Totem Park', 'a handoff the Courier server refused asks nothing', { posts: posts.length, detail: detail() });

await at(DEL);
quest = (d) => { posts.held = d; };
quests.t = 29.6;
await frames(0.5);
check(posts.length === 1, 'a fact check is in flight');
await handOver();
await frames(1);
check(posts.length === 1 && detail() === 'Delivered · checking', 'meanwhile a drop waits for it, still checking', { posts: posts.length, detail: detail() });
posts.held.answer(reply(200, { id: Q.id, step: DEL, done: false }));
quest = (d) => d.answer(reply(200, { id: Q.id, step: DEL + 1, done: false, passed: DEL }));
await frames(1);
check(detail() !== 'Take a job in Courier on your phone' && posts.length === 2 && quests.step === DEL + 1, 'an answer to the earlier check never flashes "Take a job"; the drop\'s own check moves it', { posts: posts.length, step: quests.step });

await at(DEL - 1);
await handOver();
await frames(5);
check(posts.length === 0, 'off the delivery step a drop asks nothing', posts.length);

await at(DEL);
quests.book.load([{ id: Q.id, step: DEL, done: false }], 'acct');
quests.book.toggle(Q.id);
quest = (d) => { posts.held = d; };
await handOver();
await frames(1);
check(el('tracker').hidden && posts.length === 1 && quests.book.selected === null, 'untracked in the Notebook: the drop still asks, and nothing shows while it checks', { hidden: el('tracker').hidden, posts: posts.length });
posts.held.answer(reply(200, { id: Q.id, step: DEL + 1, done: false, passed: DEL }));
await frames(1);
check(el('tracker').hidden && quests.step === DEL + 1 && quests.book.selected === null, 'untracked: the answer moves the step and it stays untracked', { hidden: el('tracker').hidden, step: quests.step });
quests.book.toggle(Q.id);
await frames(0.5);
check(!el('tracker').hidden && el('tk-list').innerHTML.includes(Q.steps[DEL + 1].name), 'tracked again, the new step shows');

const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
check(/new Courier\(\{[^\n]*delivered: \(\) => quests\.delivered\(\)/.test(main), 'main.js hands the Courier\'s confirmed drop to the quests');
process.exit(failed ? 1 : 0);
