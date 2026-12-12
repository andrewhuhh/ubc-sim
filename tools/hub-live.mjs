// Hub live check, by hand after a deploy that touches hub zones (never CI: it signs up guests on the live site). Opens
// the world Region the way the game does and reads the welcome. As a new guest (POST /api/session, then the /api/rt socket) it fails if the welcome's `hubs` doesn't match
// server/hubzone.js hubsFor for a role-less account (on since the public Nest launch); with
// --session, the ubcsim_session cookie of a signed-in Mod or Dev account (browser devtools, Application, Cookies), it
// fails if that welcome lacks it. Each guest is a new account, so keep --n small (GUEST_LIMIT).
// node tools/hub-live.mjs [origin, default https://ubcsim.ca] [--n 3] [--session <token>]
import { PROTOCOL, SESSION_COOKIE, RT } from '../src/net/protocol.js';
import { hubsFor } from '../server/hubzone.js';

/** Whether a guest should get the hubs cap with HUBS on. */
const OPEN = hubsFor({ HUBS: '1' }, null);

const args = process.argv.slice(2);
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const origin = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) || 'https://ubcsim.ca';
const n = Number(opt('--n') || 3), staff = opt('--session');

async function guest() {
  const res = await fetch(origin + '/api/session', { method: 'POST', headers: { 'X-UBCSim-Protocol': String(PROTOCOL), Origin: origin } });
  const token = (res.headers.getSetCookie?.() || []).map((c) => c.match(new RegExp('^' + SESSION_COOKIE + '=([^;]+)'))?.[1]).find(Boolean);
  if (!res.ok || !token) throw new Error('no guest session: HTTP ' + res.status);
  return token;
}

function welcome(token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(origin.replace(/^http/, 'ws') + RT.path + '?room=world', { headers: { Cookie: SESSION_COOKIE + '=' + token, Origin: origin } });
    const timer = setTimeout(() => (ws.close(), reject(new Error('no welcome in 10 s'))), 10000);
    ws.onmessage = (m) => {
      if (typeof m.data !== 'string' || m.data === 'pong') return;
      const msg = JSON.parse(m.data);
      if (msg[0] !== 'w') return;
      clearTimeout(timer);
      ws.close();
      resolve(msg);
    };
    ws.onerror = () => (clearTimeout(timer), reject(new Error('socket error')));
  });
}

let failed = 0;
for (let i = 0; i < n; i++) {
  const w = await welcome(await guest());
  const bad = (w[3]?.hubs != null) !== OPEN;
  if (bad) failed++;
  console.log((bad ? 'FAIL' : 'ok  ') + ' guest welcome ' + JSON.stringify(w) + (bad ? (OPEN ? ': a guest lacks hubs' : ': a guest has hubs') : ''));
}
if (staff) {
  const w = await welcome(staff);
  const bad = w[3]?.hubs !== 1;
  if (bad) failed++;
  console.log((bad ? 'FAIL' : 'ok  ') + ' staff welcome ' + JSON.stringify(w) + (bad ? ': no hubs for this session (is it a Mod or Dev account, and HUBS on?)' : ''));
}
process.exit(failed ? 1 : 0);
