// Timed events for the browser (server/events.js): the list GET /api/events reports, fetched once as the page starts,
// and each event's board. The server names the next announcement or state change; Presence invalidates on edits.
import { call, serverNow } from './account.js';

const RETRY_MS = 15e3;
const list = { events: [], note: false };
const listeners = new Set();
let timer = 0, loading = null, request = 0, retry = 2000;

const fetchList = () => call('GET', '/events').then((r) => (r.ok && Array.isArray(r.data.events) ? r.data : null), () => null);

export async function refreshEvents() {
  clearTimeout(timer);
  const id = ++request;
  const data = await fetchList();
  if (id !== request) return list.events;
  if (!data) {
    timer = setTimeout(refreshEvents, retry);
    retry = Math.min(retry * 2, RETRY_MS);
    return list.events;
  }
  retry = 2000;
  list.events = data.events;
  list.note = data.note === true;
  if (data.next) timer = setTimeout(refreshEvents, Math.min(2 ** 31 - 1, Math.max(250, data.next - serverNow() + 50)));
  for (const fn of listeners) fn(list.events, data.now);
  return list.events;
}

/**
 * Fetches the shown events once: the shell starts it as the page starts, alongside the game's download, and main.js
 * awaits the same fetch only where the world's event props are built. Never rejects.
 */
export const loadEvents = () => (loading ??= refreshEvents());

/** The events shown now: [{ id, kind, name, title, start, end, state: 'soon' | 'live' | 'over' }]. */
export const events = () => list.events;

/** Whether the login notice is due (the account was active lately and an event is coming or live). */
export const noteDue = () => list.note;

/** Calls fn(events, now) on each confirmed schedule, including shout boundaries. */
export function onEvents(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** An event's board ({ event, now, board }), or null when it isn't shown or the server can't be reached. */
export const fetchBoard = (id) => call('GET', '/events/board?id=' + encodeURIComponent(id)).then((r) => (r.ok ? r.data : null), () => null);
