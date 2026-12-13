// The boot beacon: every load reports its boot stages (core/bootclock.js) to POST /api/boot (server/boot.js), once when
// the loader unlocks play and, for a load that never gets there, when the page is hidden or closed (quit: the stage it
// was in). Both carry the load's random id, so a load that is hidden and then finishes replaces its own row. With the
// stages go the device class, tier, cores, memory, connection, the GPU probe's software flag and fill time, whether the
// files came from the HTTP cache and what the loader first estimated. No account, name or IP is sent or kept. Started by the shell, so it stays light.
import { STAGES, onStage, currentStage, stageTimes, hiddenMs } from '../core/bootclock.js';
import { gpuFamily } from '../core/diag.js';
import { store } from '../core/store.js';
import { CANVAS_ARM } from '../core/quality.js';
import { API, BOOT } from './protocol.js';
import { bootProgress } from './bootprogress.js';

const ID = Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => n.toString(16).padStart(8, '0')).join('');
let sent = false, named = false, ret = 0, est = () => null, device = () => ({});
export let progress = null;

/** This release's sha, from the pinned page's base (tools/pin-release.mjs), or 'dev'. */
const sha = () => (document.baseURI.match(/\/r\/([0-9a-f]{7,40})\//) || [])[1] || 'dev';

/** Same-origin bytes so far: { kb transferred, cache: % of the files' bytes that came from the HTTP cache }. */
function bytes() {
  let all = 0, cached = 0, moved = 0;
  for (const e of performance.getEntriesByType?.('resource') ?? []) {
    if (!e.name.startsWith(location.origin) || !(e.encodedBodySize > 0)) continue;
    all += e.encodedBodySize;
    moved += e.transferSize;
    if (e.transferSize < e.encodedBodySize * 0.1) cached += e.encodedBodySize;
  }
  return { kb: Math.round(moved / 1024), cache: all ? Math.round((cached / all) * 100) : null };
}

/** The GPU's name, from the game canvas's context once the game made it (never makes one). */
function gpu() {
  if (STAGES.indexOf(currentStage() ?? 'finish') <= STAGES.indexOf('start')) return '';
  try {
    const gl = document.getElementById('scene')?.getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return gl ? gpuFamily(String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '')) : '';
  } catch {
    return '';
  }
}

export function bootReport(quit) {
  const d = device();
  return {
    id: ID, sha: sha(), dev: d.dev, tier: d.tier, cores: d.cores, mem: d.mem, ect: d.ect, dl: d.downlink,
    sw: d.software ? 1 : 0, fill: d.fill, ret, named: named ? 1 : 0, ...bytes(), gpu: (gpu() + ' ' + CANVAS_ARM).trim(), st: stageTimes(), hid: hiddenMs(), est: est(), quit,
  };
}

function post(report) {
  const body = JSON.stringify(report);
  try {
    if (navigator.sendBeacon?.(API + BOOT.path, new Blob([body], { type: 'application/json' }))) return;
  } catch {}
  fetch(API + BOOT.path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}

/** This load reports nothing: the shell is replacing it before it boots (a replaced release). */
export function bootSkip() {
  sent = true;
  progress = null;
}

/** Starts the beacon. estimate(): the loader's first estimate; deviceNow(): the device facts (ui/loader.js deviceNow). */
export function trackBoot({ estimate, deviceNow }) {
  est = estimate;
  device = deviceNow;
  ret = store.get('bootTimes', null) ? 1 : 0;
  if (/\biPhone\b/.test(navigator.userAgent)) {
    const { dev, tier } = device();
    let finish = null;
    progress = bootProgress(navigator.userAgent, performance.getEntriesByType('navigation')[0]?.type, (beat) => {
      const quit = currentStage();
      if (!quit) finish ??= bootReport(null);
      const report = finish ?? (beat.vis === 'hidden' ? bootReport(quit) : {
        id: ID, sha: sha(), dev, tier, ret, named, gpu: CANVAS_ARM, st: stageTimes(), hid: hiddenMs(), quit,
      });
      post({ ...report, ...beat });
    });
    addEventListener('pageshow', (e) => { if (e.persisted) progress?.visibility(document.hidden); });
  }
  onStage((stage) => {
    if (sent) return;
    if (progress && ['name', 'start', 'systems', 'link', 'frame', 'finish'].includes(stage)) progress.checkpoint(document.hidden);
    if (stage !== 'finish') return;
    if (!progress) post(bootReport(null));
    sent = true;
    console.info('[boot] stages ' + JSON.stringify(stageTimes()));
  });
  const visibility = (hidden) => {
    if (progress) progress.visibility(hidden);
    else if (hidden && !sent && currentStage()) post(bootReport(currentStage()));
  };
  addEventListener('pagehide', () => visibility(true));
  document.addEventListener('visibilitychange', () => visibility(document.hidden));
}

/** The shell asked this player for a name. */
export const bootNamed = () => { named = true; };
