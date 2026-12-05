// The signed-in account's net worth and the highest it has been, kept by the server (server/save.js worthOf).
import { account, call } from './account.js';

/** { worth, peak } in cents, or null offline, on failure, or before the server keeps it. */
export const netWorth = () => (account.online ? call('GET', '/worth').then((r) => (r.ok && Number.isFinite(r.data?.worth) ? r.data : null), () => null) : Promise.resolve(null));
