// The newsletter for the browser (server/tops.js): the latest issue, this week's tally and the list of past issues,
// fetched once as the page starts (ui/shell.js) and again just after each publish or tally on the shared week clock
// (net/topsclock.js), never polled. Past issues and the Live view are fetched when the app asks.
import { TOPS } from './protocol.js';
import { weekStart, weekEnd, tallyAt } from './topsclock.js';
import { call, serverNow } from './account.js';

/** After an edge, wait up to this long (spread over players) before asking, then retry every RETRY_MS up to TRIES times. */
const SPREAD_MS = 90e3, RETRY_MS = 60e3, TRIES = 10;
const state = { issue: null, tally: null, issues: [] };
const listeners = new Set();
let timer = 0, loading = null;

const fetchList = () => call('GET', TOPS.path).then((r) => (r.ok && Array.isArray(r.data?.issues) ? r.data : null), () => null);

/** The newest published snapshot: this week's tally when it is newer than the latest issue, else that issue. */
export const latest = () => (state.tally && (!state.issue || state.tally.at > state.issue.at) ? state.tally : state.issue);

/** The stored issue, tally and past list. */
export const newsletter = () => state;

function take(data) {
  const was = latest();
  Object.assign(state, { issue: data.issue || null, tally: data.tally || null, issues: data.issues });
  const now = latest();
  if (now && (!was || now.at !== was.at)) for (const fn of listeners) fn(now, !!was);
}

/** Fetches again shortly after the next publish or tally, until the snapshot due then has arrived. */
function schedule() {
  clearTimeout(timer);
  const now = serverNow(), start = weekStart(now);
  const edge = Math.min(...[tallyAt(start), weekEnd(start)].filter((t) => t > now));
  let tries = 0;
  const ask = async () => {
    const data = await fetchList();
    if (data) take(data);
    const got = latest();
    if ((!got || got.at < edge) && ++tries < TRIES) timer = setTimeout(ask, RETRY_MS);
    else schedule();
  };
  timer = setTimeout(ask, Math.min(2 ** 31 - 1, edge - now + 5e3 + Math.random() * SPREAD_MS));
}

/** Fetches the newsletter once: the shell starts it as the page starts and main.js awaits it before the board is built. Never rejects. */
export const loadNewsletter = () => (loading ??= fetchList().then((data) => {
  if (data) take(data);
  schedule();
  return latest();
}));

/** Calls fn(snapshot, live) when a newer issue or tally arrives; live is false for the first one the page loads. */
export function onNewsletter(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** One past issue by number, or null. */
export const fetchIssue = (n) => call('GET', TOPS.path + '?n=' + encodeURIComponent(n)).then((r) => (r.ok ? r.data.issue : null), () => null);

/** This week so far (the server rebuilds it at most every TOPS.liveMs), or null. */
export const fetchLive = () => call('GET', TOPS.path + '/live').then((r) => (r.ok ? r.data.live : null), () => null);

/** Whether this account is off the boards: true, false, or null offline. */
export const fetchHidden = () => call('GET', TOPS.path + '/me').then((r) => (r.ok ? r.data.hidden : null), () => null);

/** Puts this account on or off the boards; resolves with the stored choice, or null when it didn't save. */
export const saveHidden = (hidden) => call('POST', TOPS.path + '/me', { hidden }).then((r) => (r.ok ? r.data.hidden : null), () => null);
