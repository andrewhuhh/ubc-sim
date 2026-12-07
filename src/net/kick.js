// A staff kick (server/bans.js adminKick): every socket closes with STAFF.kick.close and stays closed. Each socket's
// close handler hands its reopen to staffKicked, which holds it (any other close while the kick holds is held too)
// and tells the listeners once; reconnect() reopens them all at once. Nothing on the server refuses the reconnect.
import { STAFF } from './protocol.js';

const held = new Set(), fns = new Set();
let out = false;

/** For a socket about to open: true when a kick is holding, and `resume` then waits for reconnect() instead. */
export function holdOpen(resume) {
  if (!out) return false;
  held.add(resume);
  return true;
}

/**
 * For a socket's close handler: true when `code` is a staff kick, or a kick is already holding, in which case
 * `resume` (the socket's reopen, if it has one) waits for reconnect() and the socket must not retry on its own.
 */
export function staffKicked(code, resume) {
  if (code !== STAFF.kick.close && !out) return false;
  if (resume) held.add(resume);
  if (!out) {
    out = true;
    for (const fn of fns) fn();
  }
  return true;
}

/** Reopens every held socket. */
export function reconnect() {
  if (!out) return;
  out = false;
  const list = [...held];
  held.clear();
  for (const r of list) r();
}

/** Calls fn when a kick starts holding the sockets. */
export function onKick(fn) {
  fns.add(fn);
  return () => fns.delete(fn);
}
