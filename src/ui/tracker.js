// The quest tracker (#tracker): one HUD slot for the one thing you are heading for, with no background. On desktop it
// sits in the left column under the minimap and the party HUD (--party-h and --party-w on #hud follow its size; on a
// short screen it sits beside the party HUD instead, clear of the location line); on touch, on the left under chat.
// `quest` is the element holding the quest group it draws (the slot itself when the quest stands alone, its heading
// row under a waypoint or Courier job), or null when no quest shows; onQuest(el) hears each change (the desktop
// Notebook button docks there, ui/notebook/notebook.js). Owners show(by, view) and clear(by); the slot shows the first of ORDER that has a view, so a
// race (ui/racehud.js) takes it over and the tracked waypoint (ui/marks/marks.js) comes back once the race clears.
// A quest's current step (`quest`, activities/quests/quests.js) is shown under the tracked waypoint, or on its own when
// nothing is tracked, and gives way to a race: { name, step, detail?, at? } (at: the place, left out under the
// waypoint that already names it).
// A view is { name, icon?, value, dir?, rows?, foot? }: `dir` (radians, 0 straight ahead) turns an arrow beside the
// value; rows are { text | html, value?, cls? }; `foot` is HTML (the race's hold-to-quit).
import { icon } from './kit/icons.js';

const ORDER = ['race', 'track', 'courier'];
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';');
const GAP = 16;

/** List rows as HTML, shared with the race card. */
export const rows = (list) => (list || []).map((r) => '<li' + (r.cls ? ' class="' + r.cls + '"' : '') + '><span>' + (r.html ?? esc(r.text)) + '</span>' + (r.value != null ? '<b>' + esc(r.value) + '</b>' : '') + '</li>').join('');
/** A quest step's rows: the step, then what to do now, with the place unless the waypoint above names it. */
const questRows = (q, place) => [{ text: q.step, cls: 'next' }, ...(q.detail ? [{ text: q.detail + (place && q.at ? ' · ' + q.at : '') }] : [])];
const set = (el, key, v) => {
  if (el['_' + key] === v) return;
  el['_' + key] = v;
  el[key] = v;
};

export class QuestTracker {
  constructor() {
    this.el = $('tracker');
    this.name = $('tk-name');
    this.value = $('tk-value');
    this.dir = $('tk-dir');
    this.list = $('tk-list');
    this.foot = $('tk-foot');
    this.views = new Map();
    this.angle = null;
    this.quest = null;
    const party = $('party-hud');
    if (party && typeof ResizeObserver === 'function') {
      new ResizeObserver(() => {
        const style = (this.el.parentElement || this.el).style;
        style.setProperty('--party-h', (party.hidden ? 0 : party.offsetHeight + GAP) + 'px');
        style.setProperty('--party-w', (party.hidden ? 0 : party.offsetWidth + GAP) + 'px');
      }).observe(party);
    }
  }

  /** The owner showing now, or null. */
  get by() {
    return ORDER.find((k) => this.views.has(k)) || null;
  }

  show(by, view) {
    this.views.set(by, view);
    this.render();
  }

  clear(by) {
    if (this.views.delete(by)) this.render();
  }

  render() {
    const q = this.views.get('quest'), by = this.by || (q ? 'quest' : null);
    const c = by !== 'race' && this.views.get('courier');
    let v = this.views.get(by);
    if (by === 'quest') v = { name: q.name, rows: questRows(q, true) };
    if ((by === 'track' || by === 'courier') && (c || q)) {
      if (by === 'courier') v = { name: c.name, icon: 'package' };
      const list = [...(v.rows || [])];
      if (c) {
        if (c.name !== v.name) list.push({ text: c.name, cls: 'stage' });
        list.push({ text: c.text, value: c.value, cls: 'next courier' });
        if (c.medal) list.push({ text: c.medal.text, value: c.medal.value, cls: 'courier medal' });
      }
      if (q) list.push({ text: q.name, cls: c && q.at === c.name ? 'stage delivery quest' : 'stage quest' }, ...questRows(q, q.at !== v.name && q.at !== c?.name));
      v = { ...v, rows: list };
    }
    set(this.el, 'hidden', !v);
    if (!v) return this.dock(null);
    if (c && !this.el.dataset.courier) this.el.dataset.courier = 'on';
    else if (!c && this.el.dataset.courier) delete this.el.dataset.courier;
    if (this.el.dataset.by !== by) this.el.dataset.by = by;
    set(this.name, 'innerHTML', (v.icon ? icon(v.icon, 'sm') : '') + '<span>' + esc(v.name) + '</span>');
    set(this.value, 'textContent', v.value ?? '');
    set(this.list, 'innerHTML', rows(v.rows));
    set(this.foot, 'innerHTML', v.foot || '');
    const a = v.dir == null ? null : Math.round(v.dir * 30) / 30;
    set(this.dir, 'hidden', a == null);
    if (a != null && a !== this.angle) this.dir.style.transform = 'rotate(' + a + 'rad)';
    this.angle = a;
    this.dock(by === 'quest' ? this.el : this.list.querySelector('li.quest'));
  }

  dock(el) {
    if (el === this.quest) return;
    this.quest = el;
    this.onQuest?.(el);
  }
}
