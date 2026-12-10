// The HUD every race shares (activities/races/meets.js, lines.js, rec/stormwall.js): the lobby and result card at the
// bottom middle (#race-card), the in-race counter (a large time over the next checkpoints and the splits) in the quest
// tracker's slot (ui/tracker.js, which a race takes over) with an arrow to the next gate, the big 3, 2, 1, GO of a
// countdown and the lap, checkpoint and finish call on crossing a gate (both #race-count, for COUNT_MS each), and
// quitting: the held `leave` key, or its hold button on touch (ui/touch.js reads #tracker's and #race-card's
// data-quit). One race owns the HUD at a time: show(by, view) every frame while it has something to show, clear(by)
// when it has nothing.
import { bindings as K } from '../core/bindings.js';
import { rows } from './tracker.js';
import { LEAVE_HOLD } from './leave.js';

const $ = (id) => document.getElementById(id);

const set = (el, key, v) => {
  if (el[key] !== v) el[key] = v;
};
const COUNT_MS = 950;

export class RaceHud {
  constructor({ tracker, camera }) {
    this.card = $('race-card');
    this.tracker = tracker;
    this.camera = camera;
    this.run = tracker.el;
    this.by = null;
    this.quit = null;
    this.dismiss = null;
    this.held = null;
  }

  /** Whether the in-race counter is up: new tips wait (ui/tips.js hold). */
  get racing() {
    return this.tracker.by === 'race';
  }

  /** Shows a countdown tick (a numeral or GO) big in the middle of the screen, in step with its beep. */
  count(text, cls = text === 'GO' ? 'go' : '') {
    const el = $('race-count');
    el.textContent = text;
    el.classList.remove('tick', 'go', 'mark', 'cp');
    if (cls) el.classList.add(...cls.split(' '));
    el.hidden = false;
    void el.offsetWidth;
    el.classList.add('tick');
    clearTimeout(this.countAt);
    this.countAt = setTimeout(() => { el.hidden = true; }, COUNT_MS);
  }

  /** Calls out a gate just crossed ({ text, big } from raceview.js milestone): a lap, pass or the finish big, a checkpoint smaller. */
  mark({ text, big }) {
    this.count(text, big ? 'mark' : 'mark cp');
  }

  /** Radians from straight ahead to world point p, as the tracked waypoint's arrow turns (ui/marks/marks.js). */
  bearing(p) {
    const cam = this.camera;
    if (!cam || !p) return null;
    const e = cam.matrixWorldInverse.elements, y = p.y ?? cam.position.y;
    return Math.atan2(e[0] * p.x + e[4] * y + e[8] * p.z + e[12], -(e[2] * p.x + e[6] * y + e[10] * p.z + e[14]));
  }

  /** Whether a race or lobby can be quit now: the race HUD then owns the `leave` key (ui/leave.js). */
  get live() {
    return !!this.quit;
  }

  /**
   * Shows `by`'s view: `card` ({ name, time, rows, foot, lobby }) at the bottom middle for a lobby or a result, `run`
   * ({ name, time, rows }) at the side during a race, `quit` called once the quit key is held through, and `dismiss`
   * called when the result card is closed. Rows are { text | html, value?, cls? }.
   */
  show(by, { card = null, run = null, quit = null, dismiss = null }) {
    this.by = by;
    this.quit = quit;
    this.dismiss = dismiss;
    this.card.hidden = !card;
    this.card.classList.toggle('ui-crit', !!card && !card.lobby);
    if (card) {
      this.card.toggleAttribute('data-live', !!card.lobby);
      if (card.lobby) this.card.dataset.lobby = card.lobby;
      else delete this.card.dataset.lobby;
      set($('rc-name'), 'textContent', card.name);
      set($('rc-time'), 'textContent', card.time || '');
      set($('rc-list'), 'innerHTML', rows(card.rows));
      set($('rc-foot'), 'innerHTML', card.foot || '');
    }
    const q = quit ? K.hint('leave') + ' Hold to quit' : '';
    if (run) this.tracker.show('race', { name: run.name, value: run.time, dir: this.bearing(run.to), rows: run.rows, foot: q });
    else this.tracker.clear('race');
    set($('rc-quit'), 'innerHTML', run ? '' : q);
    for (const el of [this.run, this.card]) delete el.dataset.quit;
    if (quit) (run ? this.run : this.card).dataset.quit = '';
  }

  /** Hides the HUD if `by` owns it. */
  clear(by) {
    if (this.by !== by) return;
    this.by = this.quit = this.dismiss = null;
    this.card.hidden = true;
    this.tracker.clear('race');
    this.card.removeAttribute('data-live');
    this.card.classList.remove('ui-crit');
    for (const el of [this.run, this.card]) delete el.dataset.quit;
    delete this.card.dataset.lobby;
    this.held = null;
  }

  /** The result card's close button or the dismiss key. */
  close() {
    this.dismiss?.();
    this.card.hidden = true;
  }

  /** Times the quit key held (`held`) for LEAVE_HOLD real ms and then quits; the key must be let go before the next. */
  update(held) {
    const now = performance.now();
    if (!this.quit || !held) this.held = null;
    else this.held ??= now;
    const k = this.held == null ? 0 : Math.max(0, Math.min(1, (now - this.held) / LEAVE_HOLD));
    for (const id of ['tk-foot', 'rc-quit']) $(id).style.setProperty('--hold', k.toFixed(3));
    if (k < 1) return;
    const q = this.quit;
    this.held = Infinity;
    q();
  }
}
