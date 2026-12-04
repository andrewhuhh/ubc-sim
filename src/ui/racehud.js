// The HUD every race shares (activities/races/meets.js, lines.js, rec/stormwall.js): the lobby and result card at the
// bottom middle (#race-card), the in-race counter at the side (#race-run: a large time over the next checkpoints and
// the splits, with no background), and quitting: the held `abandon` key, or its hold button on touch (ui/touch.js reads
// #race-run's and #race-card's data-quit). One race owns the HUD at a time: show(by, view) every frame while it has
// something to show, clear(by) when it has nothing.
import { bindings as K } from '../core/bindings.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';');
export const QUIT_HOLD = 800;

const rows = (list) => (list || []).map((r) => '<li' + (r.cls ? ' class="' + r.cls + '"' : '') + '><span>' + (r.html ?? esc(r.text)) + '</span>' + (r.value != null ? '<b>' + esc(r.value) + '</b>' : '') + '</li>').join('');
const set = (el, key, v) => {
  if (el[key] !== v) el[key] = v;
};

export class RaceHud {
  constructor() {
    this.card = $('race-card');
    this.run = $('race-run');
    this.by = null;
    this.quit = null;
    this.dismiss = null;
    this.held = null;
  }

  /** Whether a race or lobby can be quit now: the `race` key layer's flag. */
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
    if (card) {
      this.card.toggleAttribute('data-live', !!card.lobby);
      if (card.lobby) this.card.dataset.lobby = card.lobby;
      else delete this.card.dataset.lobby;
      set($('rc-name'), 'textContent', card.name);
      set($('rc-time'), 'textContent', card.time || '');
      set($('rc-list'), 'innerHTML', rows(card.rows));
      set($('rc-foot'), 'innerHTML', card.foot || '');
    }
    this.run.hidden = !run;
    if (run) {
      set($('rr-name'), 'textContent', run.name);
      set($('rr-time'), 'textContent', run.time);
      set($('rr-list'), 'innerHTML', rows(run.rows));
    }
    const q = quit ? K.hint('abandon') + ' Hold to quit' : '';
    set($('rr-quit'), 'innerHTML', run ? q : '');
    set($('rc-quit'), 'innerHTML', run ? '' : q);
    for (const el of [this.run, this.card]) delete el.dataset.quit;
    if (quit) (run ? this.run : this.card).dataset.quit = '';
  }

  /** Hides the HUD if `by` owns it. */
  clear(by) {
    if (this.by !== by) return;
    this.by = this.quit = this.dismiss = null;
    this.card.hidden = this.run.hidden = true;
    this.card.removeAttribute('data-live');
    for (const el of [this.run, this.card]) delete el.dataset.quit;
    delete this.card.dataset.lobby;
    this.held = null;
  }

  /** The result card's close button or the dismiss key. */
  close() {
    this.dismiss?.();
    this.card.hidden = true;
  }

  /** Times the quit key held (`held`) for QUIT_HOLD real ms and then quits; the key must be let go before the next. */
  update(held) {
    const now = performance.now();
    if (!this.quit || !held) this.held = null;
    else this.held ??= now;
    const k = this.held == null ? 0 : Math.max(0, Math.min(1, (now - this.held) / QUIT_HOLD));
    for (const id of ['rr-quit', 'rc-quit']) $(id).style.setProperty('--hold', k.toFixed(3));
    if (k < 1) return;
    const q = this.quit;
    this.held = Infinity;
    q();
  }
}
