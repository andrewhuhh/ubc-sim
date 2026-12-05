// Voice connection telemetry: each peer connection's outcome (connected, failed, lost, back, dropped) with the ICE
// candidate types and transport it used, batched to POST /api/rtc (server/rtcstats.js) at most a few times a session.
// Also noted in the diagnostics log. Candidate types only: no addresses, codes or names.
import { build } from '../core/version.js';
import { note } from '../core/diag.js';

const BATCH = 10, FLUSH_MS = 60000, MAX_POSTS = 4;
const dev = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'touch' : 'desktop';
const queue = [];
let posts = 0, timer = 0;

/** e: { k: 'prox' | 'party' | 'call', e: 'up' | 'fail' | 'lost' | 'back' | 'drop', ms, l, r, p, rp, turn, g, rtt } */
export function rtcEvent(e) {
  note('rtc', e.k + ' ' + e.e + (e.l ? ' ' + e.l + '/' + e.r + ' ' + e.p + (e.rp ? ' turn-' + e.rp : '') : ''), e);
  if (posts >= MAX_POSTS) return;
  queue.push(e);
  if (queue.length >= BATCH) flush();
  else timer ||= setTimeout(flush, FLUSH_MS);
}

function flush() {
  clearTimeout(timer);
  timer = 0;
  if (!queue.length || posts >= MAX_POSTS) return;
  posts++;
  const body = JSON.stringify({ sha: build.sha || 'dev', dev, events: queue.splice(0, BATCH) });
  if (!navigator.sendBeacon?.('/api/rtc', new Blob([body], { type: 'application/json' }))) fetch('/api/rtc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}

addEventListener('pagehide', flush);
