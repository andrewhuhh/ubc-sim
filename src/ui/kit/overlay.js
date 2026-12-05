import { pushEsc, popEsc } from '../../core/escape.js';
import { enter, exit } from './motion.js';

// Places a .ui-pop beside its anchor on the given side, flips it if there is no room, keeps it on screen
// and points its arrow at the anchor. Both elements must be in the same positioned container.
export function place(pop, anchor, side = 'bottom', gap = 10) {
  const box = pop.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0, width: innerWidth, height: innerHeight };
  const a = anchor.getBoundingClientRect();
  const w = pop.offsetWidth;
  const h = pop.offsetHeight;
  const flip = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
  const room = { top: a.top - box.top, bottom: box.top + box.height - a.bottom, left: a.left - box.left, right: box.left + box.width - a.right };
  if (room[side] < (side === 'top' || side === 'bottom' ? h : w) + gap && room[flip[side]] > room[side]) side = flip[side];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const vertical = side === 'top' || side === 'bottom';
  const left = vertical ? clamp(a.left + a.width / 2 - w / 2 - box.left, 8, box.width - w - 8) : side === 'right' ? a.right - box.left + gap : a.left - box.left - w - gap;
  const top = vertical ? (side === 'bottom' ? a.bottom - box.top + gap : a.top - box.top - h - gap) : clamp(a.top + a.height / 2 - h / 2 - box.top, 8, box.height - h - 8);
  pop.dataset.side = side;
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
  pop.style.setProperty('--x', clamp(a.left + a.width / 2 - box.left - left, 14, w - 14) + 'px');
  pop.style.setProperty('--y', clamp(a.top + a.height / 2 - box.top - top, 14, h - 14) + 'px');
}

// Opens a .ui-scrim > .ui-dialog: Esc (through core/escape.js), a click on the scrim or any [data-close]
// closes it. Resolves with the data-close value of the button that closed it, or null. A locked dialog ignores
// Esc and the scrim, and a [data-close] button closes it only once confirm(value) resolves true.
export function dialog(scrim, { locked = false, confirm = null } = {}) {
  const box = scrim.querySelector('.ui-dialog');
  scrim.hidden = false;
  enter(scrim, 'fade');
  enter(box, 'pop');
  return new Promise((resolve) => {
    let done = false, asking = false;
    const close = async (value = null) => {
      if (done) return;
      done = true;
      popEsc(onEsc);
      scrim.removeEventListener('click', onClick);
      await Promise.all([exit(box, 'pop', () => {}), exit(scrim, 'fade')]);
      resolve(value);
    };
    const onEsc = () => { if (!locked) close(); };
    const onClick = async (e) => {
      if (e.target === scrim) return locked || close();
      const btn = e.target.closest('[data-close]');
      if (!btn || asking) return;
      const value = btn.dataset.close || null;
      asking = true;
      const ok = !confirm || (await confirm(value));
      asking = false;
      if (ok) close(value);
    };
    pushEsc(onEsc);
    scrim.addEventListener('click', onClick);
  });
}
