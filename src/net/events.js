// Timed events for the browser (server/events.js): the list GET /api/events reports, fetched once as the page starts,
// and each event's board. The server alone says which events are shown and whether one is live; the game counts down
// to the next start or end on the server's clock and fetches the list again only when one of them passes.
import { EVENT } from '../activities/events/eventdata.js';
import { call, serverNow } from './account.js';

const RETRY_MS = 15e3;
const list = { events: [], note: false };
const listeners = new Set();
let timer = 0, loading = null;

const fetchList = () => call('GET', '/events').then((r) => (r.ok && Array.isArray(r.data.events) ? r.data : null), () => null);

/** The next start, end or close of a shown event, in server ms, or 0. */
const nextEdge = () => Math.min(...list.events.map((e) => (e.state === 'soon' ? e.start : e.state === 'live' ? e.end : e.end + EVENT.after)), Infinity);

function schedule() {
  clearTimeout(timer);
  const at = nextEdge();
  if (!Number.isFinite(at)) return;
  timer = setTimeout(refresh, Math.min(2 ** 31 - 1, Math.max(1000, at - serverNow() + 1000)));
}

function take(data) {
  list.events = data.events;
  list.note = data.note === true;
  schedule();
  for (const fn of listeners) fn(list.events);
}

async function refresh() {
  const was = JSON.stringify(list.events.map((e) => [e.id, e.state]));
  const data = await fetchList();
  if (!data) return void (timer = setTimeout(refresh, RETRY_MS));
  if (JSON.stringify(data.events.map((e) => [e.id, e.state])) === was && Number.isFinite(nextEdge()) && nextEdge() <= serverNow()) {
    list.note = data.note === true;
    return void (timer = setTimeout(refresh, RETRY_MS));
  }
  take(data);
}

/**
 * Fetches the shown events once: the shell starts it as the page starts, alongside the game's download, and main.js
 * awaits the same fetch only where the world's event props are built. Never rejects.
 */
export const loadEvents = () => (loading ??= fetchList().then((data) => {
  if (data) take(data);
  return list.events;
}));

/** The events shown now: [{ id, kind, name, title, start, end, state: 'soon' | 'live' | 'over' }]. */
export const events = () => list.events;

/** Whether the login notice is due (the account was active lately and an event is coming or live). */
export const noteDue = () => list.note;

/** Calls fn(events) whenever the list changes (a start or end passed). */
export function onEvents(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** An event's board ({ event, now, board }), or null when it isn't shown or the server can't be reached. */
export const fetchBoard = (id) => call('GET', '/events/board?id=' + encodeURIComponent(id)).then((r) => (r.ok ? r.data : null), () => null);
