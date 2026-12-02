import { bindings as K } from '../core/bindings.js';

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
const X = '<button type="button" class="ui-x" aria-label="Close" title="Close (Esc)">×</button>';
const H = '<button type="button" class="ui-x ui-hot" aria-label="Close" title="Close (Esc)"><kbd data-act="dismiss">' + K.text('dismiss') + '</kbd></button>';

export function autoclose(el, ms) {
  el.removeAttribute('data-timed');
  void el.offsetWidth;
  el.style.setProperty('--ui-drain', ms + 'ms');
  el.setAttribute('data-timed', '');
}

export function dismissable(el, close = () => { el.hidden = true; }, esc = true, first = false) {
  const add = () => el.querySelector(':scope > .ui-x') || el.insertAdjacentHTML('beforeend', esc ? H : X);
  add();
  new MutationObserver((list) => {
    if (list.some((m) => m.type === 'childList')) add();
    if (el.hidden) el.removeAttribute('data-timed');
  }).observe(el, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  el.dataset.pop = '';
  el.addEventListener('click', () => { if (!el.hasAttribute('data-live')) close(); });
  pops.push({ el, close, esc, first });
  return el;
}

export function dismiss() {
  let open = pops.filter((p) => p.esc && !p.el.hidden && !p.el.hasAttribute('data-live') && p.el.getClientRects().length);
  if (open.some((p) => p.first)) open = open.filter((p) => p.first);
  for (const p of open) p.close();
  if (open.length) popAt = performance.now();
  return open.length > 0;
}

export const dismissedAt = () => popAt;
