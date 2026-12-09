// The account client (src/net/account.js connect()) when its session is gone, against a fake API: a browser that had an
// email's account makes no guest until the player picks Play as a new guest, a failed or refused session start never asks for
// one, and only signing out does.
// node tools/sessionlost-check.mjs
import './browserish.mjs';

globalThis.screen ??= { width: 1280, height: 720 };

let failed = 0, n = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const acc = (id, email = null) => ({ account: { id, email, name: 'Sam', look: null }, save: { version: 0 }, device: 'device-0000000000000001' });

/** Loads a fresh copy of the client over `api(path, headers)`, which answers each call; resolves { mod, calls }. */
async function page(api) {
  const calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    const path = String(url).replace(/^.*\/api/, '');
    calls.push({ path, how: opts.headers?.['X-Session'] ?? null });
    return api(path, opts.headers || {}, calls);
  };
  return { mod: await import('../src/net/account.js?page=' + ++n), calls };
}
const starts = (calls) => calls.filter((c) => c.path === '/session').map((c) => c.how);

localStorage.clear();
{
  const { mod, calls } = await page(() => answer(200, acc('real', 'sam@example.com')));
  await mod.connect();
  check(mod.account.online && JSON.parse(localStorage.getItem('ubcsim.known')).email === true, 'a session start remembers that this browser has an email account');
  check(starts(calls).join() === '', 'and asks for nothing');
}
{
  let asked = 0;
  const { mod, calls } = await page((path, h) => (h['X-Session'] === 'fresh' ? answer(201, { ...acc('guest'), created: true }) : answer(409, { error: 'session_lost' })));
  mod.onSessionLost(async () => (++asked === 1 ? 'retry' : 'fresh'));
  await mod.connect();
  check(starts(calls).join() === 'known,known,fresh', 'a lost session says known, waits for the player twice and starts fresh only when told: ' + starts(calls).join());
  check(asked === 2 && mod.account.id === 'guest' && !mod.account.lost, 'and the guest starts after Play as a new guest');
}
localStorage.setItem('ubcsim.known', JSON.stringify({ id: 'real', email: true }));
{
  const { mod, calls } = await page(() => answer(409, { error: 'session_lost' }));
  await mod.connect();
  check(!mod.account.online && starts(calls).join() === 'known', 'without the sign-in screen the page stays offline and makes no guest');
}
for (const [what, api] of [['a network error', () => { throw new TypeError('Failed to fetch'); }], ['a 500', () => answer(500, { error: 'internal' })], ['a 401', () => answer(401, { error: 'no_session' })], ['a 429', () => answer(429, { error: 'rate_limited' })]]) {
  const { mod, calls } = await page(api);
  mod.onSessionLost(async () => 'fresh');
  await mod.connect();
  check(!mod.account.online && starts(calls).join() === 'known' && JSON.parse(localStorage.getItem('ubcsim.known')).id === 'real', what + ' at boot leaves the page offline and the known account alone');
}
{
  const { mod, calls } = await page((path, h) => (path === '/auth/logout' ? answer(200, { ok: true }) : answer(h['X-Session'] === 'fresh' ? 201 : 409, h['X-Session'] === 'fresh' ? acc('guest2') : { error: 'session_lost' })));
  check(await mod.logout() && localStorage.getItem('ubcsim.known') === null, 'signing out forgets the account');
  await mod.connect();
  check(starts(calls).join() === 'fresh' && mod.account.id === 'guest2', 'and the next load asks for a fresh guest');
  check(localStorage.getItem('ubcsim.fresh') === null, 'once');
}
if (failed) process.exit(1);
