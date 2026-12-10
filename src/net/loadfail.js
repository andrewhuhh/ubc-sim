// What the first-load shell (ui/shell.js) tells the funnel (server/funnel.js) before the game's own funnel client
// (net/funnel.js) runs: where a new player left (FUNNEL.quits 'inapp', 'name') and how a load failed (FUNNEL.fails), by
// beacon so it survives the page going away. The server keeps a quit only for the page that made the account and a
// failure on the funnel only until the account has loaded; every failure is also kept on its own (load_fails).
import { API, FUNNEL } from './protocol.js';
import { CANVAS_ARM } from '../core/quality.js';

function send(body) {
  const text = JSON.stringify(body);
  if (navigator.sendBeacon?.(API + FUNNEL.path, new Blob([text], { type: 'application/json' }))) return;
  fetch(API + FUNNEL.path, { method: 'POST', body: text, headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', keepalive: true }).catch(() => {});
}

/** The page that made the account is leaving at `state` (FUNNEL.quits). */
export const reportQuit = (state) => send({ s: 1, ms: [], quit: [state, 0] });

/**
 * A load failed or the page was killed: `kind` from FUNNEL.fails, `detail` the boot step or the error's first line, `f`
 * what the server keeps beside it ({ sha, phase, dev, app }, FUNNEL.phases).
 */
export const reportFail = (kind, detail, f = null) => send({ s: 1, ms: [], fail: [kind, (String(detail || '').slice(0, 76) + ' ' + CANVAS_ARM).trim()], f });

/** An error's first line and where it was thrown, without this site's origin. */
export function errorLine(err) {
  const msg = String(err?.message || err || 'unknown').split('\n')[0];
  const at = String(err?.stack || '').split('\n').map((l) => l.trim()).find((l) => /\.js:\d+/.test(l) && !l.includes(msg)) || '';
  const file = at.replace(/^at\s+/, '').replace(/^.*?\(?(https?:\/\/[^/]+)?\/?([^/()\s]*\/)*([^/()\s]+\.js:\d+)(:\d+)?\)?$/, '$3');
  return (msg + (file && file !== at ? ' @' + file : '')).slice(0, 80);
}
