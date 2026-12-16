import { ACTIONS, bindings as K, keyHtml, norm } from '../../core/bindings.js';
import { ownsEsc, WORLD_ESC } from '../../core/escape.js';
import { TOUCH } from '../../core/quality.js';
import { canShortcut, pressShortcut, setShortcut } from '../kit/shortcut.js';

const conflicts = () => {
  const keys = K.bound('track');
  return ACTIONS.filter((a) => a.id !== 'track' && a.layer !== 'table' && keys.some((c) => K.keys(a.id).includes(c))).map((a) => a.id);
};

/**
 * Track on a notification: a toast that names a place (`{ name }`, resolved through the place index, or
 * `{ name, x, z }`) gets a Track chip with the live `track` key on desktop. The key or a click on the chip sets a
 * waypoint there (ui/marks/marks.js), which the quest tracker then shows. Only the newest offer answers the key; with
 * none up, the key untracks the tracked waypoint.
 */
export class TrackOffer {
  /** ctx: { marks, resolve(target) => { name, x, z } | null, ready: () => bool } */
  constructor({ marks, resolve, ready }) {
    Object.assign(this, { marks, resolve, ready });
    this.offer = null;
    this.conflicts = conflicts();
    K.on(() => {
      this.conflicts = conflicts();
      if (this.offer) this.offer.code = null;
      this.sync();
    });
    addEventListener('keydown', (e) => {
      if (e.repeat && this.offer && pressShortcut(e, this.offer.chip, WORLD_ESC)) return;
      if (e.target?.matches?.('.track-chip') && ['Enter', 'Space'].includes(norm(e.code)) &&
        (e.repeat || e.isComposing || !ownsEsc(WORLD_ESC) || !this.ready())) e.preventDefault();
      if (!K.is(e, 'track') || !this.active() || !this.free(norm(e.code))) return;
      if (TOUCH) {
        if (e.defaultPrevented || e.touch || e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        if (this.live) {
          const chip = this.offer.chip;
          if (chip.closest('[hidden], [inert], [aria-disabled="true"]') || !chip.checkVisibility()) return;
          chip.click();
        }
        else if (marks.tracked) marks.untrack();
        else return;
        e.preventDefault();
      } else if (this.live) pressShortcut(e, this.offer.chip, WORLD_ESC);
      else if (marks.tracked && canShortcut(e, document.body, WORLD_ESC)) {
        e.preventDefault();
        marks.untrack();
      }
    });
  }

  free(code) {
    return !['Shift', 'Alt', 'Ctrl', 'Meta'].includes(code) && !this.conflicts.some((id) => K.is(code, id));
  }

  active() {
    return this.ready() && ownsEsc(WORLD_ESC) && K.live('track') && document.hasFocus() && !document.activeElement?.isContentEditable &&
      (document.activeElement === document.body || document.activeElement === this.offer?.chip);
  }

  sync() {
    if (TOUCH || (!this.offer && !this.marks.tracked)) return '';
    const code = this.active() && K.bound('track').find((c) => this.free(c));
    if (this.live) {
      const chip = this.offer.chip;
      if (this.offer.code !== code) {
        this.offer.code = code;
        setShortcut(chip, code ? 'track' : null, this.conflicts);
      }
      return '';
    }
    if (this.offer) setShortcut(this.offer.chip, null);
    this.offer = null;
    return code && this.marks.tracked ? '<kbd>' + keyHtml(code) + '</kbd> Untrack' : '';
  }

  /** Puts a Track chip on `el`, a notification already filled; `close` puts it away once taken. */
  attach(el, target, close) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'ui-chip sm track-chip';
    chip.innerHTML = '<span>Track</span>';
    const offer = { el, target, chip, close };
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      this.take(offer);
    });
    if (this.offer) setShortcut(this.offer.chip, null);
    el.append(chip);
    this.offer = offer;
    if (this.active()) setShortcut(chip, 'track', this.conflicts);
  }

  get live() {
    const o = this.offer;
    return !!o && o.chip.isConnected && !o.el.hidden;
  }

  take(o) {
    if (this.offer) setShortcut(this.offer.chip, null);
    this.offer = null;
    const p = o && this.resolve(o.target);
    if (!p) return;
    this.marks.track(p);
    o.chip.remove();
    o.close?.();
  }
}
