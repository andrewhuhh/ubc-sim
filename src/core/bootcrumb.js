// Whether the last page load was killed before play unlocked, the way iOS ends a tab that runs out of memory: no
// pagehide, no beacon, and Safari loads the page again. Each load keeps a crumb in localStorage (store key 'boot') with
// the last boot step it finished (bootMark in core/bootperf.js); hiding the page marks it hidden and play unlocking
// (ui/shell.js settle) drops it. A crumb still there, not hidden, from no live page and under STALE old means the load
// before this one died mid-boot. A live page answers on a BroadcastChannel, so a second tab never reads as a crash.
import { store } from './store.js';

const KEY = 'boot', STALE = 10 * 60e3, ASK_MS = 300;
const page = Math.random().toString(36).slice(2, 10);
let crumb = null, channel = null;

/** The crumb the previous load left, read before this load writes its own. */
const prev = store.get(KEY, null);

const keep = () => crumb && store.set(KEY, crumb);

/** Starts this load's crumb; `lean` is whether it boots on the memory floor. Call once, at the shell's start. */
export function crumbStart(lean) {
  channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('ubcsim.boot') : null;
  crumb = { p: page, step: 'shell', t: Date.now(), hidden: document.hidden, lean: !!lean, name: null };
  keep();
  const vis = () => {
    if (!crumb || crumb.lost) return;
    crumb.hidden = document.hidden;
    keep();
  };
  document.addEventListener('visibilitychange', vis);
  addEventListener('pagehide', () => {
    if (!crumb || crumb.lost) return;
    crumb.hidden = true;
    keep();
  });
  channel?.addEventListener('message', (e) => {
    if (crumb && e.data?.ask === page) channel.postMessage({ live: page });
  });
}

/** Records the boot step this load just finished. Does nothing once play has unlocked. */
export function crumbStep(step, extra) {
  if (!crumb) return;
  crumb.step = step;
  crumb.w = null;
  crumb.t = Date.now();
  if (extra) Object.assign(crumb, extra);
  keep();
}

/**
 * How far the running step is (the warm-up: `c` or `e` objects compiled and programs linking, `d` slices drawn with the
 * textures and geometries uploaded and the seconds in), kept with the crumb so a killed load says where in the step it
 * died. Written before the work it names.
 */
export function crumbNote(note) {
  if (!crumb) return;
  crumb.w = note;
  crumb.t = Date.now();
  keep();
}

/** Marks a side job of the load done (`R`: the dressing room's warm-up), shown after the note. */
export function crumbFlag(ch) {
  if (!crumb || (crumb.fl || '').includes(ch)) return;
  crumb.fl = (crumb.fl || '') + ch;
  keep();
}

/** The last boot step this load finished with its note and flags, as a failure's detail carries it. */
export const crumbWhere = () => (crumb ? where(crumb) : null);
const where = (c) => [c.step, c.w, c.fl].filter(Boolean).join(' ');

/** The load lost its WebGL context: the crumb stays as a killed load's would, so the reload retries the way a crash does. */
export function crumbLost() {
  if (!crumb) return;
  crumb.lost = true;
  crumb.hidden = false;
  keep();
}

/** This load is being replaced before it booted anything (ui/shell.js, a replaced release): the previous load's crumb goes back for the next one to read. */
export function crumbUndo() {
  crumb = null;
  if (prev) store.set(KEY, prev);
  else store.del(KEY);
}

/** The last boot step this load finished, or null once play has unlocked. */
export const crumbAt = () => crumb?.step ?? null;

/** Play unlocked: the load finished, so there is nothing left to find on the next one. */
export function crumbDone() {
  crumb = null;
  store.del(KEY);
}

/**
 * The previous load if it was killed mid-boot: { step, where (the step with its note), lean, name }, else null. Asks the other tabs for ASK_MS first,
 * so a load that is still running elsewhere doesn't count.
 */
export async function lastCrash() {
  if (!prev?.step || prev.hidden || !(Date.now() - prev.t < STALE)) return null;
  if (channel) {
    const live = await new Promise((done) => {
      const on = (e) => e.data?.live === prev.p && done(true);
      channel.addEventListener('message', on);
      channel.postMessage({ ask: prev.p });
      setTimeout(() => {
        channel.removeEventListener('message', on);
        done(false);
      }, ASK_MS);
    });
    if (live) return null;
  }
  return { step: String(prev.step), where: where(prev).slice(0, 56), lean: !!prev.lean, name: prev.name || null };
}
