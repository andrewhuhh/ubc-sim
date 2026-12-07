// The Transcript's client (server/transcript.js): the account's courses, credits and standing.
import { call } from './account.js';

/** GET /api/transcript, or null offline. */
export async function fetchTranscript() {
  const r = await call('GET', '/transcript').catch(() => null);
  return r?.ok ? r.data : null;
}
