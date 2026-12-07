// The one Leave activity action (`leave` in core/bindings.js, Backspace by default). main.js lists every activity that
// can be left as { name, go(), lock?(), button?, quiet? } in priority order. While one is on, the bottom-middle nudge reads
// "Hold <key> · Leave <name>" and fills as the key is held; held through LEAVE_HOLD it calls go() once (the key must be
// let go before the next). Held inside lock() seconds (the ball fight's exit lock) it shows the time left instead. On touch,
// ui/touch.js adds a hold pill for the same key unless the activity already shows its own (`button`). Races keep
// their own line on the race HUD (ui/racehud.js) for the same key and hold, so main.js passes `on` false meanwhile.
// A `quiet` activity (a held ball: sports carry no interface) takes the hold with no nudge and no pill.
import { bindings as K } from '../core/bindings.js';

export const LEAVE_HOLD = 500;

export class LeaveNudge {
  /** `list`: functions in priority order, each returning the activity to leave now ({ name, go, lock?, button?, quiet? }) or null. */
  constructor(list) {
    this.list = list;
    this.el = document.getElementById('leave');
    this.cur = null;
    this.held = null;
  }

  /** The activity the key would leave now, or null. */
  get current() {
    return this.cur;
  }

  update(on, held) {
    let cur = null;
    for (const f of on ? this.list : []) if ((cur = f() || null)) break;
    const el = this.el;
    if (cur?.name !== this.cur?.name) this.held = held ? Infinity : null;
    this.cur = cur;
    if (!cur) {
      if (!el.hidden) el.hidden = true;
      return;
    }
    const now = performance.now(), lock = (held && cur.lock?.()) || 0;
    if (!held) this.held = null;
    else if (lock > 0 && this.held !== Infinity) this.held = now;
    else this.held ??= now;
    const k = this.held == null || this.held === Infinity || lock > 0 ? 0 : Math.min(1, (now - this.held) / LEAVE_HOLD);
    const html = lock > 0 ? 'Leave in ' + Math.ceil(lock) + ' s' : 'Hold ' + K.hint('leave') + ' · Leave ' + cur.name;
    if (el.dataset.h !== html) {
      el.innerHTML = html;
      el.dataset.h = html;
    }
    el.classList.toggle('locked', lock > 0);
    el.style.setProperty('--hold', k.toFixed(3));
    el.hidden = !!cur.quiet;
    if (k < 1) return;
    this.held = Infinity;
    cur.go();
  }
}
