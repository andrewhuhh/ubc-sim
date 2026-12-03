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
const escPops = () => dismiss();
const X = '<button type="button" class="ui-x" aria-label="Close" title="Close (Esc)">' + icon('x') + '</button>';
const H = '<button type="button" class="ui-x ui-hot" aria-label="Close" title="Close (Esc)"><kbd data-act="dismiss">' + K.text('dismiss') + '</kbd></button>';

export function autoclose(el, ms) {
  el.removeAttribute('data-timed');
  void el.offsetWidth;
  el.style.setProperty('--ui-drain', ms + 'ms');
  el.setAttribute('data-timed', '');
}

const splitShadow = (s) => (s === 'none' ? [] : s.split(/,(?![^(]*\))/).map((p) => p.trim()));

// Moves el's surface (background, border, inset shadows, backdrop blur) onto a ::before that has a hole around its
// corner .ui-x, so the close button sits in a transparent gap cut into the card. Outer shadows stay on el.
export function cutCorner(el) {
  const x = el.querySelector(':scope > .ui-x');
  el.classList.remove('ui-cut');
  if (!x || getComputedStyle(x).display === 'none') return el;
  const cs = getComputedStyle(el), shadows = splitShadow(cs.boxShadow);
  const v = {
    '--ui-cut-bg': cs.backgroundColor + ' ' + cs.backgroundImage,
    '--ui-cut-bw': cs.borderTopWidth,
    '--ui-cut-border': cs.borderTopWidth + ' ' + cs.borderTopStyle + ' ' + cs.borderTopColor,
    '--ui-cut-inset': shadows.filter((s) => s.includes('inset')).join(', ') || 'none',
    '--ui-cut-drop': shadows.filter((s) => !s.includes('inset')).join(', ') || 'none',
    '--ui-cut-blur': cs.backdropFilter,
    '--ui-cut-w': (x.offsetWidth || parseFloat(getComputedStyle(x).width) || 24) + 'px',
  };
  for (const k in v) el.style.setProperty(k, v[k]);
  el.classList.add('ui-cut');
  return el;
}

export function dismissable(el, close = () => { el.hidden = true; }, esc = true, first = false) {
  const add = () => el.querySelector(':scope > .ui-x') || el.insertAdjacentHTML('beforeend', esc && !TOUCH ? H : X);
  add();
  requestAnimationFrame(() => cutCorner(el));
  const mo = new MutationObserver((list) => {
    if (list.some((m) => m.type === 'childList')) add();
    if (list.some((m) => m.type === 'attributes')) {
      cutCorner(el);
      mo.takeRecords();
    }
    if (el.hidden) el.removeAttribute('data-timed');
    if (esc) watchEsc(el);
  });
  mo.observe(el, { childList: true, attributes: true, attributeFilter: ['hidden', 'class'] });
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

export function dismiss() {
  let open = pops.filter((p) => p.esc && !p.el.hidden && !p.el.hasAttribute('data-live') && p.el.getClientRects().length);
  if (open.some((p) => p.first)) open = open.filter((p) => p.first);
  for (const p of open) p.close();
  if (open.length) popAt = performance.now();
  return open.length > 0;
}

export const dismissedAt = () => popAt;

let night = false;

/** Sets .ui-night on <html> from the sky's daylight (0 to 1), with a gap so dusk doesn't flicker. */
export function setNight(day) {
  const next = night ? day < 0.45 : day < 0.35;
  if (next !== night) document.documentElement.classList.toggle('ui-night', (night = next));
}
