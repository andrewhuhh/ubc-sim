import { pushEsc, popEsc } from '../../core/escape.js';
import { icon } from '../../ui/kit/icons.js';

const HOLD_MS = 220;
const STEP_PX = 80;

/**
 * The rod quickswap: holding the rod key opens a strip of every rod the player owns. The mouse (sideways) or the
 * wheel moves the pick, a number key or a click equips at once, letting go of the rod key equips the pick and Esc
 * or the right button cancels. A tap shorter than HOLD_MS stays a tap.
 */
export class RodSwap {
  constructor({ hud }) {
    const el = (this.el = document.createElement('div'));
    el.id = 'rod-swap';
    el.hidden = true;
    el.innerHTML = '<b class="rs-name"></b><div class="rs-row"></div><div class="ui-legend"><span><kbd>LMB</kbd> Equip</span><span><kbd>Esc</kbd> Cancel</span></div>';
    hud.append(el);
    this.name = el.querySelector('.rs-name');
    this.row = el.querySelector('.rs-row');
    this.list = null;
    this.timer = 0;
    this.esc = () => {
      this.close(false);
      return true;
    };
    const live = (e) => {
      if (!this.list) return false;
      e.preventDefault();
      e.stopImmediatePropagation();
      return true;
    };
    addEventListener('keydown', (e) => {
      if (!this.list) return;
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
      if (n && +n <= this.list.length) {
        live(e);
        this.close(true, +n - 1);
      } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        live(e);
        this.move(e.code === 'ArrowLeft' ? -1 : 1);
      }
    }, { capture: true });
    addEventListener('mousemove', (e) => {
      if (!this.list || !document.pointerLockElement) return;
      e.stopImmediatePropagation();
      this.dx += e.movementX;
      while (Math.abs(this.dx) >= STEP_PX) {
        const d = Math.sign(this.dx);
        this.dx -= d * STEP_PX;
        this.move(d);
      }
    }, { capture: true });
    addEventListener('wheel', (e) => { if (live(e)) this.move(Math.sign(e.deltaY || e.deltaX)); }, { capture: true, passive: false });
    addEventListener('mousedown', (e) => {
      if (!live(e)) return;
      if (e.button === 0) this.close(true);
      else if (e.button === 2) this.close(false);
    }, { capture: true });
    addEventListener('contextmenu', (e) => live(e), { capture: true });
    addEventListener('blur', () => {
      this.cancel();
      this.close(false);
    });
    this.row.addEventListener('pointerover', (e) => {
      const i = e.target.closest('.rs-slot')?.dataset.i;
      if (i !== undefined) this.select(+i);
    });
  }

  get open() {
    return !!this.list;
  }

  /** The rod key went down: `show` runs once it's held past HOLD_MS. */
  press(show) {
    this.cancel();
    this.timer = setTimeout(() => {
      this.timer = 0;
      show();
    }, HOLD_MS);
  }

  /** The rod key came up: a tap runs `tap`, a hold equips the pick. */
  release(tap) {
    if (this.timer) {
      this.cancel();
      tap();
    } else if (this.list) this.close(true);
  }

  cancel() {
    clearTimeout(this.timer);
    this.timer = 0;
  }

  /** Shows `list` ({ id, name, icon }) with `at` the rod in hand; `pick(id)` runs on a confirmed choice. */
  show(list, at, pick) {
    this.list = list;
    this.pick = pick;
    this.at = at;
    this.dx = 0;
    this.row.innerHTML = list.map((r, i) => '<button type="button" class="rs-slot" data-i="' + i + '" aria-label="' + r.name + '"><span class="rs-disc"><img alt="" src="' + r.icon + '"></span>'
      + (i === at ? '<i class="rs-cur">' + icon('check', 'sm') + '</i>' : '') + '<kbd class="ui-key sm ink">' + (i + 1) + '</kbd></button>').join('');
    this.select(at);
    this.el.hidden = false;
    pushEsc(this.esc);
  }

  move(d) {
    if (d) this.select((this.i + d + this.list.length) % this.list.length);
  }

  select(i) {
    this.i = i;
    this.row.querySelectorAll('.rs-slot').forEach((s, j) => s.classList.toggle('on', j === i));
    this.name.textContent = this.list[i].name;
  }

  close(confirm, i = this.i) {
    if (!this.list) return;
    const list = this.list, pick = this.pick;
    this.list = this.pick = null;
    this.el.hidden = true;
    popEsc(this.esc);
    if (confirm) pick(list[i].id);
  }
}
