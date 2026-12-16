import { pushEsc, popEsc } from '../../core/escape.js';
import { icon } from './icons.js';

const HOLD_MS = 220;
const STEP_PX = 80;
/** On the ring, the pointer travel that picks a direction and the most it banks. */
const AIM_PX = 40;
const AIM_MAX = 120;
/** The strip's number keys reach the first nine choices; later ones take the arrows or the pointer. */
const DIGITS = 9;

/**
 * A hold-to-pick quickswap (the rods, the emote wheel): holding a key opens the choices. The mouse or the wheel moves
 * the pick, a click confirms at once, letting go of the key confirms the pick and Esc or the right button cancels.
 * A tap shorter than HOLD_MS stays a tap. The strip lays the choices in a row, moves the pick sideways and takes
 * number keys; the ring lays them clockwise from the top, picks by the pointer's direction and reads no letter or
 * number key, so it works with a modifier held. With a `title`, a ring can open with nothing picked (`at` -1): the title
 * shows in the middle and letting go before pointing somewhere picks nothing.
 */
export class QuickSwap {
  constructor({ hud, id, verb, ring = false, title = '' }) {
    const el = (this.el = document.createElement('div'));
    el.id = id;
    el.className = 'quickswap' + (ring ? ' ring' : '');
    el.hidden = true;
    el.innerHTML = '<b class="qs-name"></b><div class="qs-row"></div><div class="qs-card" hidden></div><div class="ui-legend">' + (ring ? '' : '<span><kbd>\u2190</kbd><kbd>\u2192</kbd> Move</span>') + '<span><kbd>LMB</kbd> ' + verb + '</span><span><kbd>Esc</kbd> Cancel</span></div>';
    hud.append(el);
    this.ring = ring;
    this.title = title;
    this.name = el.querySelector('.qs-name');
    this.row = el.querySelector('.qs-row');
    this.card = el.querySelector('.qs-card');
    this.list = null;
    this.timer = 0;
    this.spent = '';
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
      if (this.spent && e.code === this.spent) return void (e.repeat ? (e.preventDefault(), e.stopImmediatePropagation()) : (this.spent = ''));
      if (!this.list || this.ring || e.isComposing) return;
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
      if (n && +n <= this.list.length) {
        live(e);
        if (!e.repeat) {
          this.spent = e.code;
          this.close(true, +n - 1);
        }
      } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        live(e);
        this.move(e.code === 'ArrowLeft' ? -1 : 1);
      }
    }, { capture: true });
    addEventListener('keyup', (e) => { if (e.code === this.spent) this.spent = ''; }, { capture: true });
    addEventListener('mousemove', (e) => {
      if (!this.list || !document.pointerLockElement) return;
      e.stopImmediatePropagation();
      if (this.ring) return this.aim(e.movementX, e.movementY);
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
      const i = e.target.closest('.qs-slot')?.dataset.i;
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

  /** Shows `list` ({ id, name, icon or img, and optional `card` markup under the name }) with `at` the current choice; `pick(id)` runs on a confirmed choice. */
  show(list, at, pick) {
    this.list = list;
    this.pick = pick;
    this.at = at;
    this.dx = this.dy = 0;
    this.row.innerHTML = list.map((r, i) => '<button type="button" class="qs-slot" data-i="' + i + '" aria-label="' + r.name + '"' + (this.ring ? ' style="--qs-a: ' + (360 * i) / list.length + 'deg"' : '') + '><span class="qs-disc">'
      + (r.img ? '<img alt="" src="' + r.img + '">' : icon(r.icon, 'lg')) + '</span>'
      + (i === at && !this.ring ? '<i class="qs-cur">' + icon('check', 'sm') + '</i>' : '') + (this.ring || i >= DIGITS ? '' : '<kbd class="ui-key sm ink">' + (i + 1) + '</kbd>') + '</button>').join('');
    this.select(at);
    this.el.hidden = false;
    pushEsc(this.esc);
  }

  /** Ring pointer travel: the banked direction picks the slot it points at. */
  aim(x, y) {
    this.dx += x;
    this.dy += y;
    const d = Math.hypot(this.dx, this.dy);
    if (d > AIM_MAX) {
      this.dx *= AIM_MAX / d;
      this.dy *= AIM_MAX / d;
    }
    if (d < AIM_PX) return;
    const n = this.list.length, a = Math.atan2(this.dx, -this.dy) / (Math.PI * 2);
    const i = Math.round((a + 1) * n) % n;
    if (i !== this.i) this.select(i);
  }

  move(d) {
    if (d) this.select((Math.max(0, this.i) + d + this.list.length) % this.list.length);
  }

  select(i) {
    this.i = i;
    this.row.querySelectorAll('.qs-slot').forEach((s, j) => s.classList.toggle('on', j === i));
    this.name.textContent = i < 0 ? this.title : this.list[i].name;
    const card = i < 0 ? '' : this.list[i].card || '';
    this.card.hidden = !card;
    this.card.innerHTML = card;
  }

  close(confirm, i = this.i) {
    if (!this.list) return;
    const list = this.list, pick = this.pick;
    this.list = this.pick = null;
    this.el.hidden = true;
    popEsc(this.esc);
    if (confirm && i >= 0) pick(list[i].id);
  }
}
