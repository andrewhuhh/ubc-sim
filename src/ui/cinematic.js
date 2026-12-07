// Cinematic mode is the hide UI state (Hud.setUi, body.ui-off). This module owns its nudge, its Esc entry and, on
// touch, the mode itself. The nudge (when, in ui/cinetrigger.js) shows once in the tip stack: "<hide UI key> Cinematic
// mode" on desktop, a pill that turns it on on touch. On touch there is no hide UI key, so the mode is entered from the
// pill or Settings > Display. Every HUD box hides; the move stick, look drag and action pad keep working unseen. A faint
// corner chip brings the UI back. It fades after CHIP_MS and any tap shows it again. On both, Esc (the Esc stack)
// brings the UI back, and critical notices (.ui-crit: the incoming call, race countdown and result, the fight's
// knockout) still show.
import { bindings as K } from '../core/bindings.js';
import { TOUCH } from '../core/quality.js';
import { store } from '../core/store.js';
import { pushEsc, popEsc } from '../core/escape.js';
import { autoclose } from './ui.js';
import { enter, exit } from './kit/motion.js';
import { icon } from './kit/icons.js';
import { CineTrigger } from './cinetrigger.js';

const SHOW_MS = 8000;
const CHIP_MS = 2000;

export class Cinematic {
  /**
   * ctx: { hud (setUi, uiOn), tips, player, fishing, drone, playing(), busy() while a menu, focused view, chat, notice or
   * race is up, host() => the tip stack, close() puts the phone away }. Hud calls changed(on) on every setUi.
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.trigger = new CineTrigger(store);
    this.el = null;
    this.on = false;
    this.esc = () => { this.ctx.hud.setUi(true); };
    if (TOUCH) this.build();
  }

  build() {
    const chip = (this.chip = document.createElement('button'));
    chip.type = 'button';
    chip.id = 'cine-chip';
    chip.className = 'ui-chip';
    chip.hidden = true;
    chip.setAttribute('aria-label', 'Show the UI');
    chip.innerHTML = icon('eye', 'sm') + '<span>Show UI</span>';
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.on && !this.asleep) this.ctx.hud.setUi(true);
    });
    document.body.append(chip);
    addEventListener('pointerdown', () => {
      if (!this.on) return;
      this.asleep = chip.classList.contains('dim');
      this.wake();
    }, true);
    const pane = document.querySelector('[data-pane="display"]');
    if (!pane) return;
    const row = document.createElement('div');
    row.className = 'ui-btns';
    row.innerHTML = '<button id="btn-cinematic" class="ui-btn" type="button">Cinematic mode</button>';
    row.firstChild.addEventListener('click', () => {
      this.ctx.close();
      this.enter();
    });
    pane.append(row);
  }

  /** Touch: turns cinematic mode on (the nudge's pill, Settings). */
  enter() {
    if (!this.ctx.playing() || !this.ctx.hud.uiOn) return;
    this.ctx.hud.setUi(false);
  }

  /** Hud.setUi ran: hiding the UI disqualifies the nudge for good; the Esc entry and, on touch, the chip follow the mode. */
  changed(on) {
    if (!on) {
      this.trigger.used();
      this.close();
    }
    this.on = !on;
    if (this.on) pushEsc(this.esc);
    else popEsc(this.esc);
    if (!TOUCH) return;
    if (this.on) this.wake();
    else clearTimeout(this.fadeAt);
    this.sync();
  }

  /** Shows the chip at full strength and restarts its fade. */
  wake() {
    const chip = this.chip;
    chip.classList.remove('dim');
    clearTimeout(this.fadeAt);
    this.fadeAt = setTimeout(() => chip.classList.add('dim'), CHIP_MS);
  }

  sync() {
    const hide = !(this.on && this.ctx.playing() && !document.body.matches('.held-open, .phone-up, .book-open'));
    if (this.chip.hidden !== hide) this.chip.hidden = hide;
  }

  /** This frame's facts for the trigger. */
  facts() {
    const P = this.ctx.player, f = this.ctx.fishing;
    return {
      air: !P.grounded && !P.climbing && !P.swimming && !P.driving && !P.riding && !P.seat && !this.ctx.drone?.on,
      driving: !!P.driving,
      fishing: !!f?.equipped,
      casting: f?.state === 'flight',
    };
  }

  update(dt) {
    const c = this.ctx, playing = c.playing();
    if (TOUCH) this.sync();
    if (!playing) {
      this.trigger.reset();
      this.close();
      return;
    }
    const met = this.trigger.tick(this.facts(), dt);
    if (!met || this.el || !c.hud.uiOn || c.busy() || c.tips.active || c.tips.toast || c.tips.crowded()) return;
    const host = c.host();
    if (!host?.isConnected || host.children.length || (!TOUCH && !K.bound('hideUi').length)) return;
    this.show(host);
  }

  show(host) {
    this.trigger.shown();
    const el = document.createElement('aside');
    el.className = 'ui-nudge tip-toast cine-nudge';
    el.setAttribute('role', 'status');
    if (TOUCH) {
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'ui-prompt t-pill cine-go';
      go.textContent = 'Cinematic mode';
      go.addEventListener('click', (e) => {
        e.stopPropagation();
        this.enter();
      });
      el.append(go);
    } else {
      el.innerHTML = '<p>' + K.hint('hideUi') + ' Cinematic mode</p>';
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.close();
      });
    }
    autoclose(el, SHOW_MS, () => this.close());
    host.append(el);
    enter(el, 'slide');
    this.el = el;
  }

  close() {
    const el = this.el;
    if (!el) return;
    this.el = null;
    exit(el, 'slide', () => el.remove());
  }
}
