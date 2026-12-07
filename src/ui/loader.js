// The loader under the title (index.html .bd-load): a bar that fills with the share of the expected load time that has
// passed, and how long is left. The estimate starts from the device (core/bootestimate.js) and corrects itself as each
// boot stage (core/bootclock.js) finishes. Between updates the bar glides toward the current stage's expected end on the
// compositor, so it keeps moving while the main thread builds the world. Imported by the shell, so it stays light.
import { store } from '../core/store.js';
import { STAGES, onStage, currentStage, stageAt, stageTimes, stagePart, hiddenMs } from '../core/bootclock.js';
import { expect, left } from '../core/bootestimate.js';
import { resolvedTier } from '../core/quality.js';
import { gpuProbe } from '../core/gpuprobe.js';
import { devOf } from '../net/arrival.js';

const TICK = 500, KEEP = 'bootTimes';
/** What the loader says while each stage runs. */
const SAYS = { code: 'Catching the 99…', start: 'Catching the 99…', data: 'Grabbing the campus map…', terrain: 'Laying out Point Grey…', world: 'Building campus…', interiors: 'Unlocking buildings…', systems: 'Opening the shops…', link: 'Warming up…', warm: 'Warming up…', frame: 'Warming up…', finish: 'Almost there…' };

const root = document.documentElement;
const stageEl = document.querySelector('#backdrop .bd-stage'), etaEl = document.querySelector('#backdrop .bd-eta'), barEl = document.querySelector('#backdrop .bd-bar > i');
const listeners = [];
let text = '', shown = -1, shownAt = 0, bar = 0, first = null, timer = 0;

/** Whether this release's files came from the HTTP cache: most same-origin scripts loaded so far transferred nothing. */
export function cachedNow() {
  const files = performance.getEntriesByType?.('resource').filter((e) => e.initiatorType === 'script' && e.name.startsWith(location.origin) && e.decodedBodySize > 0) ?? [];
  return files.length > 0 && files.filter((e) => e.transferSize === 0).length * 2 > files.length;
}

/** What is known about this device before any work. */
export function deviceNow() {
  const c = navigator.connection;
  const tier = resolvedTier();
  const last = store.get(KEEP, null), probe = gpuProbe();
  return {
    dev: devOf(matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0, screen.width, screen.height),
    tier, cores: navigator.hardwareConcurrency || 0, mem: navigator.deviceMemory || 0, ect: c?.effectiveType || '', downlink: c?.downlink || 0,
    cached: cachedNow(), software: !!probe?.software, slowFill: !!probe?.slowFill, fill: probe?.fill ?? null, last: last?.tier === tier && last.st ? last.st : null,
  };
}

/** Expected ms per stage, with the name step's time taken off the downloads it overlapped (the shell prefetches them). */
function expected() {
  const exp = expect(deviceNow());
  let overlap = stageTimes().name || 0;
  for (const s of ['code', 'data']) {
    const cut = Math.min(overlap, exp[s] * 0.7);
    exp[s] -= cut;
    overlap -= cut;
  }
  return exp;
}

const after = () => stageAt('name') ?? performance.now();

/** { ms: time left, p: share done, end: share done when the current stage ends } on the clock that starts after the name. */
function measure(exp) {
  const now = performance.now(), cur = currentStage(), since = (stageAt(STAGES[STAGES.indexOf(cur) - 1]) ?? now);
  const { ms, cur: curLeft } = left(exp, STAGES, stageTimes(), cur, now - since, stagePart());
  const gone = Math.max(0, now - after());
  return { ms, p: gone / (gone + ms || 1), end: (gone + curLeft) / (gone + ms || 1), curLeft };
}

const say = (t) => {
  if (t === text) return;
  text = t;
  if (stageEl) stageEl.textContent = t;
  for (const f of listeners) f(t);
};

function eta(ms) {
  if (ms < 4000) return '';
  if (ms >= 90000) return 'About ' + Math.round(ms / 60000) + ' min';
  if (ms >= 50000) return 'About 1 min';
  return 'About ' + Math.max(5, Math.round(ms / 5000) * 5) + ' s';
}

function tick() {
  const cur = currentStage();
  if (!cur) return;
  if (cur === 'shell' || cur === 'name') return;
  const exp = expected();
  const m = measure(exp);
  first ??= Math.round(m.ms);
  say(SAYS[cur] || '');
  const now = performance.now(), sec = Math.round(m.ms / 1000);
  if (shown < 0 || (Math.abs(sec - shown) >= 3 && now - shownAt > 1500)) {
    shown = sec;
    shownAt = now;
    if (etaEl) etaEl.textContent = eta(m.ms);
  }
  const target = Math.max(bar, Math.min(0.98, m.p + (m.end - m.p) * 0.9));
  if (barEl) barEl.style.transitionDuration = Math.round(Math.max(200, m.curLeft)) + 'ms';
  if (target > bar) root.style.setProperty('--load', (bar = target).toFixed(3));
}

/** Calls f with the loader's line now and whenever it changes (the phone shows it on its lock screen). */
export function onLoaderText(f) {
  listeners.push(f);
  if (text) f(text);
}

/** The time left the loader first showed, in ms, or null before it showed one. */
export const firstEstimate = () => first;

/** Stops the loader where it is (the load failed and the shell says why). */
export function stopLoader() {
  clearInterval(timer);
  if (etaEl) etaEl.textContent = '';
}

/** Starts the loader. Called once by the shell. */
export function startLoader() {
  if (barEl) barEl.style.transitionTimingFunction = 'linear';
  onStage((stage) => {
    if (stage !== 'finish') return tick();
    clearInterval(timer);
    if (barEl) barEl.style.transitionDuration = '';
    root.style.setProperty('--load', '1');
    if (etaEl) etaEl.textContent = '';
    if (hiddenMs() < 1000) store.set(KEEP, { tier: resolvedTier(), at: Date.now(), st: stageTimes() });
  });
  timer = setInterval(tick, TICK);
}
