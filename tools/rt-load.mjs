// Realtime load test: holds N headless players in one region over /api/rt and reports message rates,
// client bandwidth, view sizes, relay latency and (for a local wrangler dev) the workerd process CPU.
// node tools/rt-load.mjs --url http://localhost:8787 --bots 100 --seconds 60 [--room loadtest] [--at x,z] [--spread 120] [--sessions 10] [--pid <workerd pid>]
import fs from 'node:fs';
import { RT, stateBytes, writeState, stateSizeAt, readState } from '../src/net/protocol.js';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const URL_ = arg('url', 'http://localhost:8787');
const BOTS = Number(arg('bots', 100));
const SECONDS = Number(arg('seconds', 60));
const ROOM = arg('room', 'loadtest');
const SPREAD = Number(arg('spread', 120));
const [AX, AZ] = arg('at', '0,0').split(',').map(Number);
const SESSIONS = Number(arg('sessions', 10));
const PID = arg('pid', null);
const HZ = 12;
const LOOK = { build: 'slim', top: 'tee', hair: 'short', bag: 'none', topColor: '#3366cc', pantsColor: '#222222', skin: '#c68642', hairColor: '#222222' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cpu = () => {
  if (!PID) return null;
  const f = fs.readFileSync('/proc/' + PID + '/stat', 'utf8').split(') ')[1].split(' ');
  return (Number(f[11]) + Number(f[12])) / 100;
};
const pct = (xs, p) => (xs.length ? xs.sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))] : 0);

async function session() {
  const res = await fetch(URL_ + '/api/session', { method: 'POST', headers: { 'X-UBCSim-Protocol': '2' } });
  const set = res.headers.getSetCookie().find((c) => c.startsWith('ubcsim_session='));
  if (!set) throw new Error('session failed: ' + res.status);
  return set.split(';')[0];
}

function bot(i, cookie, stats, b = { view: new Set(), up: false, timer: null, ws: null, done: false }) {
  const ang = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * SPREAD;
  const cx = AX + Math.cos(ang) * r, cz = AZ + Math.sin(ang) * r, loop = 8 + Math.random() * 20, speed = 2 + Math.random() * 4, phase = Math.random() * 6.28;
  const ws = new WebSocket(URL_.replace(/^http/, 'ws') + RT.path + '?room=' + ROOM, { headers: { Cookie: cookie } });
  ws.binaryType = 'arraybuffer';
  b.ws = ws;
  const out = (data) => {
    ws.send(data);
    stats.outMsgs++;
    stats.outBytes += typeof data === 'string' ? Buffer.byteLength(data) : data.byteLength;
  };
  const pos = (t) => {
    const a = phase + (t / 1000) * (speed / loop);
    return [Math.round(t), cx + Math.cos(a) * loop, 2, cz + Math.sin(a) * loop, a + Math.PI / 2, 1, speed, 0];
  };
  ws.onmessage = ({ data }) => {
    stats.inMsgs++;
    if (typeof data !== 'string') {
      stats.inBytes += data.byteLength;
      const dv = new DataView(data);
      let o = 1;
      const now = performance.now();
      while (o < dv.byteLength) {
        const size = stateSizeAt(dv, o + 2);
        if (!size) break;
        stats.states++;
        if (stats.sampling && Math.random() < 0.02) stats.lat.push(((Math.round(now) - readState(dv, o + 2)[0]) >>> 0));
        o += 2 + size;
      }
      return;
    }
    stats.inBytes += Buffer.byteLength(data);
    const m = JSON.parse(data);
    if (m[0] === 'w') {
      b.up = true;
      stats.connected++;
      out(JSON.stringify([0, ['h', 'bot' + i, 'Bot ' + i, LOOK, pos(performance.now()), 0, null]]));
      b.timer = setInterval(() => {
        const a = pos(performance.now());
        const buf = new ArrayBuffer(1 + stateBytes(a));
        const dv = new DataView(buf);
        dv.setUint8(0, 1);
        writeState(dv, 1, a);
        out(buf);
        if (Math.random() < 1 / (HZ * 30)) out(JSON.stringify([0, ['e', 'chat', 'hello from bot ' + i]]));
        if (Math.random() < 1 / (HZ * 15)) out(JSON.stringify([0, ['e', 'emote', 'wave']]));
      }, 1000 / HZ);
    } else if (m[0] === '+') b.view.add(m[1]);
    else if (m[0] === '-') b.view.delete(m[1]);
    else if (m[1]?.[0] === 'e') stats.events++;
  };
  ws.onclose = () => {
    clearInterval(b.timer);
    if (b.up) stats.dropped++;
    else if (!b.done) stats.failed++;
    b.up = false;
    b.view.clear();
    if (!b.done) setTimeout(() => bot(i, cookie, stats, b), 1000);
  };
  return b;
}

const stats = { connected: 0, dropped: 0, failed: 0, inMsgs: 0, outMsgs: 0, inBytes: 0, outBytes: 0, states: 0, events: 0, lat: [], sampling: false };
const cookies = [];
for (let i = 0; i < Math.min(SESSIONS, BOTS); i++) cookies.push(await session());
const bots = [];
for (let i = 0; i < BOTS; i++) {
  bots.push(bot(i, cookies[i % cookies.length], stats));
  await sleep(20);
}
const t0 = performance.now();
while (bots.filter((b) => b.up).length < BOTS && performance.now() - t0 < 30000) await sleep(100);
await sleep(5000);
const snap = { ...stats, lat: null };
const c0 = cpu(), w0 = performance.now();
stats.sampling = true;
await sleep(SECONDS * 1000);
const secs = (performance.now() - w0) / 1000, c1 = cpu();
const d = (k) => (stats[k] - snap[k]) / secs;
const views = bots.filter((b) => b.up).map((b) => b.view.size);
const report = {
  url: URL_, room: ROOM, bots: BOTS, connected: stats.connected, held: bots.filter((b) => b.up).length, dropped: stats.dropped, failedConnects: stats.failed, seconds: Math.round(secs),
  server: {
    inMsgsPerSec: Math.round(d('outMsgs')),
    outMsgsPerSec: Math.round(d('inMsgs')),
    cpuPercent: c0 == null ? null : Math.round(((c1 - c0) / secs) * 1000) / 10,
  },
  perClient: {
    downKBps: Math.round((d('inBytes') / BOTS / 1024) * 10) / 10,
    upKBps: Math.round((d('outBytes') / BOTS / 1024) * 10) / 10,
    msgsInPerSec: Math.round((d('inMsgs') / BOTS) * 10) / 10,
    statesPerSec: Math.round(d('states') / BOTS),
    eventsPerSec: Math.round((d('events') / BOTS) * 10) / 10,
    viewMedian: pct(views, 0.5),
    viewMax: Math.max(0, ...views),
  },
  relayLatencyMs: { p50: Math.round(pct(stats.lat, 0.5)), p95: Math.round(pct(stats.lat, 0.95)), p99: Math.round(pct(stats.lat, 0.99)) },
};
console.log(JSON.stringify(report, null, 2));
for (const b of bots) {
  b.done = true;
  clearInterval(b.timer);
  b.up = false;
  b.ws.close();
}
await sleep(500);
process.exit(0);
