// Courier handoffs on the client (activities/courier/courier.js, courierfolk.js): one job run the way a player runs it.
// The job is taken away from the pickup, the player walks to the sender and presses E, then walks the leg and presses E
// beside the recipient. Every frame must run, the sender and the recipient must each offer their handoff, and both
// the pickup and the drop must reach the server (a stand-in API answering as server/courier.js does).
// node tools/courierfolk-check.mjs
import './browserish.mjs';

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const THREE = await import('three');
const { Courier } = await import('../src/activities/courier/courier.js');
const { handOf, parOf, distOf } = await import('../src/activities/courier/courierdata.js');

const from = 'bookstore', to = 'ponderosa', dist = distOf(from, to), now = Date.now();
const job = { id: '1.near.0', tier: 'near', from, to, dist, pay: 300, par: parOf('near', dist), state: 'taken', took: now, picked: null };
const sent = [];
const api = (data) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
const disk = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  if (!String(url).includes('/courier')) return disk(url, opts);
  const action = opts?.body ? JSON.parse(opts.body).action : 'board';
  sent.push(action);
  if (action === 'take') return api({ job });
  if (action === 'pick') return api({ job: { ...job, state: 'picked', picked: Date.now() } });
  if (action === 'drop') return api({ pay: 300, paid: 300, tip: 0, late: false, job: null });
  return api({ board: [], job: null, today: 0, cool: {}, next: now + 60e3, level: 1 });
};

const player = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), riding: false, driving: null, swimming: false };
const noop = () => {};
const net = { on: noop, send: noop };
const courier = new Courier({
  player, marks: { list: [], track: noop, remove: noop }, toast: noop, tips: { show: noop }, sync: noop, mark: noop,
  scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), avatar: null, net, players: { entries: new Map() }, stowed: () => false, play: () => false,
});
courier.bag.hang = noop;

let threw = null;
const frames = async (n) => {
  for (let i = 0; i < n; i++) {
    try { courier.update(1 / 30); } catch (e) { threw ||= e.message; }
    await new Promise((r) => setTimeout(r, 0));
  }
};
/** Walks the player in a straight line to beside the stop's handoff person, a frame each 2 m. */
const walk = async (stop) => {
  const h = handOf(stop), end = new THREE.Vector3(h.x + Math.sin(h.heading) * 1.2, 0, h.z + Math.cos(h.heading) * 1.2), start = player.pos.clone();
  const n = Math.ceil(start.distanceTo(end) / 2);
  for (let i = 1; i <= n; i++) {
    player.pos.lerpVectors(start, end, i / n);
    await frames(1);
  }
  await frames(5);
};
/** Presses E on the handoff, then waits for the server's answer. */
const press = async () => {
  const t = courier.target('E');
  if (t) t.act();
  for (let i = 0; i < 60 && (courier.pending || courier.busy); i++) await frames(1);
  return t;
};

const s = handOf(from);
player.pos.set(s.x + 300, 0, s.z);
await courier.take(job.id);
await frames(5);
await walk(from);
const atSender = await press();
check(atSender?.prompt === 'E Collect order', 'the sender offers the pickup after a walk from where the job was taken');
check(courier.job?.state === 'picked' && sent.includes('pick'), 'the pickup reaches the server');
await walk(to);
const atRecipient = await press();
check(atRecipient?.prompt === 'E Hand over order', 'the recipient offers the drop at the end of the leg');
check(sent.includes('drop') && courier.job === null, 'the drop reaches the server and closes the job');
check(!threw, 'every frame runs' + (threw ? ' (threw: ' + threw + ')' : ''));
process.exit(failed ? 1 : 0);
