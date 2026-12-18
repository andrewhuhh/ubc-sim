// Courier's client (server/courier.js): the board and the open job, and the actions the server checks.
import { call } from './account.js';

/** GET /api/courier, or null offline. */
export async function fetchCourier() {
  const r = await call('GET', '/courier?v=2').catch(() => null);
  return r?.ok ? r.data : null;
}

/** POST /api/courier: { ok, status, data } with the server's error in data.error when refused. `more` adds to the body (a take's `quote`). */
export async function courierAct(action, id, more = {}) {
  const r = await call('POST', '/courier?v=2', { action, ...(id ? { id } : {}), ...more }).catch(() => null);
  return r || { ok: false, status: 0, data: { error: 'offline' } };
}
