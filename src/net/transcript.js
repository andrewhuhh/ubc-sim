// Progress: the account's XP, level and permanent milestones.
import { call } from './account.js';

/** GET /api/progress, or null offline. */
export async function fetchTranscript() {
  const r = await call('GET', '/progress').catch(() => null);
  return r?.ok ? r.data : null;
}
