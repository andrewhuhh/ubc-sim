// Quests' client (server/quests.js): the account's quest state, and asking the server to settle the current step.
import { call } from './account.js';

/** GET /api/quests: { off } or { quests: [{ id, step, done }] }; null offline. */
export async function fetchQuests() {
  const r = await call('GET', '/quests').catch(() => null);
  return r?.ok ? r.data : null;
}

/** POST /api/quests: { id, step, done, passed?, xp?, level? }, or null when refused or offline. */
export async function questAct(id, op) {
  const r = await call('POST', '/quests', { id, op }).catch(() => null);
  return r?.ok ? r.data : null;
}
