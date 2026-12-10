// A row of tabs or chips that scrolls sideways when it doesn't fit (kit.css .ui-strip). strip(row) wires one: a mouse
// wheel over it scrolls it sideways (and hands the wheel back to the page at either end), a mouse drag scrolls it
// without picking what it was dropped on, and touch and trackpads scroll it natively. It carries .more-l or .more-r
// while it can scroll further that way, for the edge fades (--ui-strip-fade), kept as it or its children resize. The
// selected child (.on) scrolls clear of the fades when it is picked and when the row comes into view (an app opening
// on a tab past the fold).
const state = new WeakMap();
const DRAG = 4;

const fadeOf = (row) => parseFloat(getComputedStyle(row).getPropertyValue('--ui-strip-fade')) || 0;
const still = () => document.documentElement.classList.contains('ui-reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Marks the row .more-l or .more-r while it can scroll further that way. */
function fade(row) {
  const max = row.scrollWidth - row.clientWidth;
  row.classList.toggle('more-l', max > 1 && row.scrollLeft > 1);
  row.classList.toggle('more-r', max > 1 && row.scrollLeft < max - 1);
}

/** Scrolls the row so el (its selected child by default) sits clear of the edge fades; smooth unless told otherwise or motion is reduced. */
export function reveal(row, el = row.querySelector(':scope > .on'), smooth = false) {
  if (!el || !row.clientWidth) return;
  const a = row.getBoundingClientRect(), b = el.getBoundingClientRect(), pad = fadeOf(row), max = row.scrollWidth - row.clientWidth;
  let left = row.scrollLeft;
  if (b.left < a.left + pad) left += b.left - a.left - pad;
  else if (b.right > a.right - pad) left += b.right - a.right + pad;
  left = Math.max(0, Math.min(max, Math.round(left)));
  if (Math.abs(left - row.scrollLeft) < 1) return;
  row.scrollTo({ left, behavior: smooth && !still() ? 'smooth' : 'instant' });
}

const sized = new ResizeObserver((es) => {
  for (const e of es) {
    if (!e.target.isConnected) {
      sized.unobserve(e.target);
      continue;
    }
    if (!state.has(e.target)) {
      if (state.has(e.target.parentElement)) fade(e.target.parentElement);
      continue;
    }
    const row = e.target, s = state.get(row);
    const w = e.contentRect.width;
    if (w && !s.w && s.reveal) reveal(row);
    if (w) s.reveal = true;
    s.w = w;
    fade(row);
  }
});

/** Wires a .ui-strip row. reveal: false keeps the scroll position its owner restored the first time it shows. */
export function strip(row, { reveal: first = true } = {}) {
  if (state.has(row)) return row;
  state.set(row, { w: 0, reveal: first });
  row.addEventListener('scroll', () => fade(row), { passive: true });
  row.addEventListener('wheel', (e) => {
    if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    const max = row.scrollWidth - row.clientWidth, d = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? row.clientWidth : 1);
    if (max < 1 || (d < 0 && row.scrollLeft <= 0) || (d > 0 && row.scrollLeft >= max - 1)) return;
    row.scrollLeft += d;
    e.preventDefault();
  }, { passive: false });
  let drag = null;
  row.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button === 0 && row.scrollWidth > row.clientWidth + 1) drag = { id: e.pointerId, x: e.clientX, left: row.scrollLeft, moved: false };
  });
  row.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < DRAG) return;
    if (!drag.moved) row.setPointerCapture(e.pointerId);
    drag.moved = true;
    row.scrollLeft = drag.left - dx;
  });
  const end = (e) => {
    if (drag?.id !== e.pointerId) return;
    if (drag.moved) {
      const swallow = (c) => { c.stopPropagation(); c.preventDefault(); };
      row.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => row.removeEventListener('click', swallow, { capture: true }));
    }
    drag = null;
  };
  row.addEventListener('pointerup', end);
  row.addEventListener('pointercancel', (e) => {
    if (drag?.id === e.pointerId) drag = null;
  });
  const watch = () => {
    for (const c of row.children) sized.observe(c);
  };
  new MutationObserver((ms) => {
    watch();
    fade(row);
    const on = ms.find((m) => (m.type === 'attributes' ? m.target.parentElement === row && m.target.classList.contains('on') && !/(^|\s)on(\s|$)/.test(m.oldValue || '') : m.target === row && m.addedNodes.length));
    if (on) reveal(row, undefined, on.type === 'attributes');
  }).observe(row, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  sized.observe(row);
  watch();
  return row;
}
