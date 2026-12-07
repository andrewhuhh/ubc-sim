// Courier's client (server/courier.js): the board and the open job, and the actions the server checks.
import { call } from './account.js';

/** GET /api/courier, or null offline. */
export async function fetchCourier() {
  const r = await call('GET', '/courier').catch(() => null);
  return r?.ok ? r.data : null;
}

/** POST /api/courier: { ok, status, data } with the server's error in data.error when refused. */
export async function courierAct(action, room, id) {
  const r = await call('POST', '/courier', { action, room, ...(id ? { id } : {}) }).catch(() => null);
  return r || { ok: false, status: 0, data: { error: 'offline' } };
}
