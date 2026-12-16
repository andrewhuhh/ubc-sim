import { bindings as K } from '../core/bindings.js';
import { pushEsc, popEsc } from '../core/escape.js';
import { TOUCH } from '../core/quality.js';
import { icon } from './kit/icons.js';

export const key = (k) => '<kbd class="ui-key">' + k + '</kbd>';

export function card(html, cls = '') {
  const el = document.createElement('div');
  el.className = ('ui-card ' + cls).trim();
  el.innerHTML = html;
  return el;
}

export function meter(cls = '') {
  const el = document.createElement('div');
  el.className = ('ui-meter ' + cls).trim();
  el.append(document.createElement('i'));
  return el;
}

export function setMeter(el, v) {
  el.firstElementChild.style.width = (Math.max(0, Math.min(1, v)) * 100).toFixed(1) + '%';
}

const pops = [];
let popAt = -1e9;
const escPops = () => dismiss(true);
const X = '<button type="button" class="ui-x" aria-label="Close" title="Close">' + icon('x') + '</button>';
const H = (k) => '<button type="button" class="ui-x ui-hot" aria-label="Close" title="Close (' + k + ')"><kbd data-act="dismiss">' + k + '</kbd></button>';
let free = false;

/** The close chip: the dismiss key on desktop while it would close popups (syncClose), else an X. */
export const closeChip = () => (TOUCH || !free || !K.bound('dismiss').length ? X : H(K.text('dismiss')));

function chip(el) {
  const x = el.querySelector(':scope > .ui-x'), html = closeChip();
  if (!x) return el.insertAdjacentHTML('beforeend', html);
  if (x.outerHTML === html) return;
  const focused = document.activeElement === x;
  x.outerHTML = html;
  if (focused) el.querySelector(':scope > .ui-x').focus();
}

const timers = new WeakMap();

const pause = (e) => {
  const t = timers.get(e.currentTarget);
  if (!t || t.left) return;
  t.left = Math.max(1, t.end - performance.now());
  clearTimeout(t.id);
  e.currentTarget.setAttribute('data-paused', '');
};

const resume = (e) => {
  const t = timers.get(e.currentTarget);
  e.currentTarget.removeAttribute('data-paused');
  if (!t?.left) return;
  t.end = performance.now() + t.left;
  if (t.done) t.id = setTimeout(t.done, t.left);
  t.left = 0;
};

/**
 * Starts el's auto-dismiss countdown: the drain bar ([data-timed]) and, with done, a timer that calls it after ms.
 * Hovering el pauses both; expired(el) tells owners that poll the clock instead.
 */
export function autoclose(el, ms, done) {
  const old = timers.get(el);
  if (old) clearTimeout(old.id);
  el.removeAttribute('data-timed');
  el.removeAttribute('data-paused');
  void el.offsetWidth;
  el.style.setProperty('--ui-drain', ms + 'ms');
  el.setAttribute('data-timed', '');
  const t = { end: performance.now() + ms, left: 0, done, id: 0 };
  if (done) t.id = setTimeout(done, ms);
  timers.set(el, t);
  if (!old) {
    el.addEventListener('pointerenter', pause);
    el.addEventListener('pointerleave', resume);
  }
}

/** True once el's autoclose countdown has run out (hover time excluded). */
export function expired(el) {
  const t = timers.get(el);
  return !t || (!t.left && performance.now() >= t.end);
}

/**
 * Makes el a popup the dismiss key and a click close, with a close chip (closeChip). esc: Esc closes it too;
 * first: the dismiss key closes only the first-class popups while one is open.
 */
export function dismissable(el, close = () => { el.hidden = true; }, esc = true, first = false) {
  chip(el);
  new MutationObserver((list) => {
    if (list.some((m) => m.type === 'childList') && !el.querySelector(':scope > .ui-x')) chip(el);
    if (el.hidden) el.removeAttribute('data-timed');
    if (esc) watchEsc(el);
  }).observe(el, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  el.dataset.pop = '';
  el.addEventListener('click', () => { if (!el.hasAttribute('data-live')) close(); });
  pops.push({ el, close, esc, first });
  if (esc) watchEsc(el);
  return el;
}

function watchEsc(el) {
  if (!el.hidden) pushEsc(escPops);
  else if (!pops.some((p) => p.esc && !p.el.hidden)) popEsc(escPops);
}

export function dismiss(escape = false) {
  let open = pops.filter((p) => (p.esc || !escape) && !p.el.hidden && !p.el.hasAttribute('data-live') && p.el.getClientRects().length);
  if (open.some((p) => p.first)) open = open.filter((p) => p.first);
  for (const p of open) p.close();
  if (open.length) popAt = performance.now();
  return open.length > 0;
}

export const dismissedAt = () => popAt;

const rechip = () => { for (const p of pops) chip(p.el); };
K.on(rechip);

/** Called each frame with whether play lets the dismiss key through to dismiss() (main.js's guards); chips show the key only then. */
export function syncClose(open) {
  const next = !!open && K.live('dismiss');
  if (next === free) return;
  free = next;
  rechip();
}

let night = false;

/** Sets .ui-night on <html> from the sky's daylight (0 to 1), with a gap so dusk doesn't flicker. */
export function setNight(day) {
  const next = night ? day < 0.45 : day < 0.35;
  if (next !== night) document.documentElement.classList.toggle('ui-night', (night = next));
}
