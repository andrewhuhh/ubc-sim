// The one Leave activity action (`leave` in core/bindings.js, Backspace by default). main.js lists every activity that
// can be left as { name, go(), lock?(), button?, quiet? } in priority order. While one is on, the bottom-middle nudge reads
// "Hold <key> · Leave <name>" and fills as the key is held; held through LEAVE_HOLD it calls go() once (the key must be
// let go before the next). Held inside lock() seconds (the ball fight's exit lock) it shows the time left instead. On touch,
// ui/touch.js adds a hold pill for the same key unless the activity already shows its own (`button`). Races keep
// their own line on the race HUD (ui/racehud.js) for the same key and hold, so main.js passes `on` false meanwhile.
// The nudge and the touch pill stay hidden for LEAVE_QUIET ms after the player enters the activity or touches anything
// (a key that is not movement or Leave, a click or tap that is not a look or stick drag); each touch restarts the wait.
// The Leave key itself works throughout. A `quiet` activity (a held ball: sports carry no interface) takes the hold with no nudge and no pill.
import { bindings as K, norm } from '../core/bindings.js';

export const LEAVE_HOLD = 500;
/** How long the Leave notice stays hidden after entering an activity or interacting with it, in ms. */
export const LEAVE_QUIET = 4000;
const MOVES = ['leave', 'forward', 'back', 'left', 'right', 'sprint', 'jump', 'crouch'];

export class LeaveNudge {
  /** `list`: functions in priority order, each returning the activity to leave now ({ name, go, lock?, button?, quiet? }) or null. */
  constructor(list) {
    this.list = list;
    this.el = document.getElementById('leave');
    this.cur = null;
    this.held = null;
    this.at = 0;
    addEventListener('keydown', (e) => { if (!MOVES.some((id) => K.keys(id).includes(norm(e.code)))) this.touched(); }, true);
    addEventListener('pointerdown', (e) => { if (!e.target.closest?.('.t-zone, #cine-chip, .t-pill[data-leave]')) this.touched(); }, true);
  }

  touched() {
    this.at = performance.now();
  }

  /** The activity the Leave notice shows for now (past the quiet wait), or null. */
  get visible() {
    return this.cur && performance.now() - this.at >= LEAVE_QUIET ? this.cur : null;
  }

  /** Leaves every activity on the list that can be left now (the bounds return, world/bounds.js); one under its exit lock stays. */
  leaveAll() {
    for (const fn of this.list) {
      const a = fn();
      if (a && !(a.lock?.() > 0)) a.go();
    }
  }

  /** The activity the key would leave now, or null. */
  get current() {
    return this.cur;
  }

  update(on, held) {
    let cur = null;
    for (const f of on ? this.list : []) if ((cur = f() || null)) break;
    const el = this.el;
    if (cur?.name !== this.cur?.name) {
      this.held = held ? Infinity : null;
      this.touched();
    }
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
    el.hidden = !!cur.quiet || !this.visible;
    if (k < 1) return;
    this.held = Infinity;
    cur.go();
  }
}
