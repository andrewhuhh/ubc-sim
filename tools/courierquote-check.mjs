// The Courier client on quoted jobs (COURIER_QUOTES, server/courier.js): a take sends the whole quote its row showed and
// an unquoted row sends none; a `requote` refusal puts the server's quote on the row and takes nothing until the player
// taps again; the drop toast names the medal and keeps pay the wallet ceiling held back apart as pending; the tracker's
// medal countdown runs only while a quoted job in hand can still earn Gold or Silver. No map, no network: fetch is stubbed.
// node tools/courierquote-check.mjs
import './browserish.mjs';

let failed = 0;
const check = (ok, what, got) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what + (ok || got === undefined ? '' : '  ' + JSON.stringify(got))); };

const posts = [];
let answer = null;
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
globalThis.fetch = async (url, init = {}) => {
  if (!String(url).includes('/courier')) return reply(404, { error: 'none' });
  if (init.method === 'POST') {
    const body = JSON.parse(init.body);
    posts.push(body);
    return answer(body);
  }
  return reply(200, board);
};

const { Courier, deliveredLine } = await import('../src/activities/courier/courier.js');
const { medalsOf } = await import('../src/activities/courier/courierdata.js');
const par = 120000, quote = { on: 400, silver: 500, gold: 600, late: 200, tip: 120, ...medalsOf(par) };
const board = { board: [{ id: 'w.near.0', tier: 'near', from: 'bluechip', to: 'totem', dist: 400, pay: 400, par, quote }, { id: 'w.near.1', tier: 'near', from: 'bluechip', to: 'totem', dist: 400, pay: 400, par }], job: null, today: 0, cool: {}, next: 0 };
const toasts = [];
const courier = new Courier({ player: { pos: { x: 0, z: 0 } }, marks: { list: [], remove() {}, track() {} }, toast: (t) => toasts.push(t), tips: { show() {} }, sync() {}, mark() {}, play: () => true });
await courier.refresh();

const lower = { ...quote, on: 360, silver: 450, gold: 540, late: 180 };
answer = () => reply(409, { error: 'requote', quote: lower });
await courier.take('w.near.0');
check(JSON.stringify(posts[0]?.quote) === JSON.stringify(quote), 'a quoted take sends the whole quote the row showed', posts[0]);
check(courier.job === null && courier.data.board[0].quote.on === 360, 'a requote takes nothing and shows the new quote on the row', { job: courier.job, row: courier.data.board[0].quote });
check(toasts.at(-1) === 'Pay updated' && posts.length === 1, 'the player is told, and nothing is retried for them', { toasts, posts: posts.length });

answer = (b) => reply(200, { job: { ...board.board[0], state: 'taken', took: Date.now(), picked: null, quote: b.quote } });
await courier.take('w.near.0');
check(JSON.stringify(posts[1]?.quote) === JSON.stringify(lower) && courier.job?.quote.on === 360, 'the second tap takes on the new quote it shows', posts[1]);

courier.job = null;
answer = () => reply(200, { job: { ...board.board[1], state: 'taken', took: Date.now(), picked: null } });
await courier.take('w.near.1');
check(posts[2] && !('quote' in posts[2]), 'an unquoted row sends no quote', posts[2]);

check(deliveredLine({ pay: 600, paid: 600, pending: 0, tip: 0, medal: 'gold', late: false }) === 'Gold · $6.00', 'a quoted Gold drop paid in full', deliveredLine({ pay: 600, paid: 600, pending: 0, tip: 0, medal: 'gold', late: false }));
check(deliveredLine({ pay: 620, paid: 100, pending: 520, tip: 20, medal: 'silver', late: false }) === 'Silver · $1.00 · $5.20 pending', 'credited and pending stay apart', deliveredLine({ pay: 620, paid: 100, pending: 520, tip: 20, medal: 'silver', late: false }));
check(deliveredLine({ pay: 200, paid: 200, pending: 0, tip: 0, medal: null, late: true }) === 'Late · $2.00', 'a late quoted drop');
check(deliveredLine({ pay: 400, paid: 400, pending: 0, tip: 30, medal: 'bronze', late: false }) === 'Delivered · $4.00 with tip', 'an on-time quoted drop with a tip');
check(deliveredLine({ pay: 500, paid: null, tip: 0 }) === 'Delivered · $5.00 pending' && deliveredLine({ pay: 500, paid: 300, tip: 0 }) === 'Delivered · $3.00 of $5.00', 'unquoted drops read as before');

const now = Date.now();
courier.job = { id: 'x', from: 'bluechip', to: 'totem', state: 'picked', took: now - 9000, picked: now - 1000, par, quote };
check(courier.medal(now)?.text === 'Gold in', 'a quoted job in hand counts down to Gold', courier.medal(now));
courier.job.picked = now - quote.goldMs - 1000;
check(courier.medal(now)?.text === 'Silver in', 'then to Silver', courier.medal(now));
courier.job.picked = now - quote.silverMs - 1000;
check(courier.medal(now) === null, 'and stops once only on-time pay is left');
courier.job = { ...courier.job, picked: now - 1000, quote: undefined };
check(courier.medal(now) === null, 'an unquoted job shows no medal countdown');
courier.job = { id: 'x', from: 'bluechip', to: 'totem', state: 'taken', took: now, picked: null, par, quote };
check(courier.medal(now) === null, 'nor does one not yet picked up');

const { courierApp, payOf } = await import('../src/ui/phone/courier.js');
const { COURIER } = await import('../src/economy/prices.js');
const cut = payOf({ pay: 406, quote: { ...quote, on: 150, gold: 150, late: 75, tip: 0, full: 406, wait: 307000 } });
check(cut.includes('$1.50') && cut.includes('Normally $4.06') && !/min|refill|in \d/i.test(cut), 'a cut quote shows its pay beside the normal amount, with no refill promise', cut);
const zero = payOf({ pay: 406, quote: { ...quote, on: 0, silver: 0, gold: 0, late: 0, tip: 0, full: 406, wait: 487000 } });
check(cut.includes('Late $0.75'), 'a cut quote keeps its lower late pay', cut);
const even = payOf({ pay: 406, quote: { ...quote, on: 150, gold: 150, late: 150, tip: 0, full: 406, wait: 1 } });
check(!even.includes('Late'), 'and drops the late line where it pays the same', even);
check(!zero.includes('Late'), 'a zero quote has no late line');
check(zero.includes('$0.00') && zero.includes('Pay limit reached') && zero.includes('Normally $4.06'), 'a quote the limit funds nothing says so', zero);
check(!payOf({ pay: 400, quote }).includes('Normally') && payOf({ pay: 400 }) === '<b>$4.00</b>', 'a full quote and an unquoted row read as before');

const pane = { innerHTML: '' }, root = { innerHTML: '', querySelector: (q) => (q === '.cx-pane' ? pane : null), querySelectorAll: () => [], addEventListener() {} };
const app = courierApp({ courier });
app.render(root);
courier.job = null;
courier.data = { ...board, today: COURIER.max, pending: 310 };
app.onOpen();
app.onLeave();
check(pane.innerHTML.indexOf('Pending pay') >= 0 && pane.innerHTML.indexOf('$3.10') < pane.innerHTML.indexOf('No more jobs today'), 'at the day limit, pending pay still shows above the cap message', pane.innerHTML);
courier.data = { ...board, board: [{ ...board.board[0], quote: { ...quote, on: 150, gold: 150, late: 75, tip: 0, full: 400, wait: 1 } }], today: 3 };
app.onOpen();
app.onLeave();
check(pane.innerHTML.includes('Normally $4.00') && !pane.innerHTML.includes('Pending pay'), 'the Jobs tab shows a cut quote, and no pending card when nothing is owed', pane.innerHTML);

if (failed) process.exit(1);
