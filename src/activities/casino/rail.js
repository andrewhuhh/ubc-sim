import { heldBalance, money } from '../../economy/wallet.js';
import { dismissable } from '../../ui/ui.js';
import { ACTIONS, bindings as K, keyHtml, norm } from '../../core/bindings.js';
import { TOUCH } from '../../core/quality.js';
import { ownsEsc } from '../../core/escape.js';
import { canShortcut } from '../../ui/kit/shortcut.js';
import { CHIPS, chipColor, chipEdge, chipLabel } from './kit.js';
import { cardShown } from './house.js';

const cash = (v) => money(v).replace('.00', '');
/** The table buttons' hotkeys (core/bindings.js), by button action. While a table is open they win over the keys they share. */
export const TABLE_KEYS = { deal: 'tableGo', spin: 'tableGo', roll: 'tableGo', sit: 'tableGo', check: 'tableGo', call: 'tableGo', clear: 'tableClear', buy0: 'tableClear', rebet: 'tableRebet', hit: 'tableHit', stand: 'tableStand', double: 'tableDouble', split: 'tableSplit', fold: 'tableFold', raise: 'tableRaise', allin: 'tableAllIn', bid: 'tableGo', liar: 'tableLiar' };
const LOCAL = { quit: 'KeyZ', leave: 'KeyZ', 'raise-': 'BracketLeft', 'raise+': 'BracketRight', 'q-': 'BracketLeft', 'q+': 'BracketRight', prev: 'KeyA', next: 'KeyD', up: 'KeyW', down: 'KeyS' };
const BINDINGS = ACTIONS.filter((a) => a.layer === 'always' || a.layer === 'table');
const padOpen = (g) => g.spots && g.round.table && g.round.online && g.round.phase === 'bet' && g.round.r === g.round.round;
const cycle = (index, size, delta) => (index + delta + size) % size;

function shortcuts() {
  const keys = new Map();
  for (const { id } of BINDINGS) {
    for (const code of K.bound(id)) {
      if (['Shift', 'Alt', 'Ctrl', 'Meta'].includes(code)) continue;
      keys.set(code, keys.has(code) ? null : id);
    }
  }
  for (const code of Object.values(LOCAL)) if (!keys.has(code)) keys.set(code, code);
  return keys;
}

function control(c) {
  if (c.step) {
    return '<div class="tr-step"><span>' + c.label + '</span>' + control({ a: c.step + '-', label: '−', kind: 'nub', on: c.lo })
      + '<b class="tr-pile" style="--chip:' + (c.show == null ? chipColor(c.v) : '#f2d27a') + '">' + (c.show ?? cash(c.v)) + '</b>' + control({ a: c.step + '+', label: '+', kind: 'nub', on: c.hi }) + '</div>';
  }
  if (c.kind === 'tray') {
    return '<div class="tr-tray">' + CHIPS.map((v, i) => '<button type="button" class="tr-chip' + (v === c.sel ? ' on' : '') + '" style="--chip:' + chipColor(v) + ';--edge:' + chipEdge(v) + '" data-a="' + c.a + '" data-v="' + v + '" data-k="chip' + (i + 1) + '"'
      + (v > c.max ? ' disabled' : '') + '>' + chipLabel(v) + '</button>').join('') + '</div>';
  }
  const k = c.k || TABLE_KEYS[c.a] || LOCAL[c.a];
  return '<button type="button" class="tr-' + (c.kind || 'wood') + (c.sel ? ' on' : '') + '" data-a="' + c.a + '"' + (k ? ' data-k="' + k + '"' : '') + (c.on === false ? ' disabled' : '') + '>' + c.label + '</button>';
}

function picker(g, spot) {
  const rows = g.spots.length > 1 ? '<span>Row</span>' + control({ a: 'up', label: '↑' }) + control({ a: 'down', label: '↓' }) : '';
  return '<div class="tr-row tr-picker">' + rows + control({ a: 'prev', label: '‹' })
    + '<b>' + (spot?.label ?? 'Pick a spot') + '</b>' + control({ a: 'next', label: '›' })
    + control({ a: 'bet', k: 'tableGo', label: 'Bet ' + cash(g.chip), kind: 'go', on: !!spot && g.chip <= g.spendable }) + '</div>';
}

export class TableRail {
  constructor(onAct, onLeave) {
    this.el = document.createElement('div');
    this.el.id = 'table-rail';
    this.el.hidden = true;
    this.body = document.createElement('div');
    this.body.className = 'tr';
    this.el.append(this.body);
    document.getElementById('hud').append(this.el);
    new ResizeObserver(() => document.body.style.setProperty('--rail-h', this.el.offsetHeight + 'px')).observe(this.el);
    this.leave = onLeave;
    dismissable(this.el, onLeave, false);
    this.body.addEventListener('click', (e) => {
      e.stopPropagation();
      const el = e.target.closest('[data-a]');
      if (!this.game || !el || el.disabled) return;
      el.blur();
      if (el.dataset.a === 'leave-table') return onLeave();
      if (el.closest('.tr-picker')) {
        const g = this.game;
        if (!padOpen(g) || this.round !== g.round.r) return;
        if (el.dataset.a !== 'bet') return this.move(el.dataset.a);
        if (this.spot && this.chip === g.chip && g.chip <= g.spendable) onAct('bet', this.spot.d);
        return;
      }
      onAct(el.dataset.a, el.dataset);
    });
    this.game = null;
    this.keys = shortcuts();
    K.on(() => {
      this.keys = shortcuts();
      this.render();
    });
    addEventListener('keydown', (e) => this.key(e), true);
  }

  move(a) {
    const rows = this.game.spots;
    const y = rows.findIndex((row) => row.includes(this.spot));
    if (y < 0) {
      this.spot = a === 'up' ? rows.at(-1)[0] : a === 'prev' ? rows[0].at(-1) : rows[0][0];
    } else if (a === 'up' || a === 'down') {
      const row = rows[cycle(y, rows.length, a === 'up' ? -1 : 1)];
      this.spot = row[Math.min(rows[y].indexOf(this.spot), row.length - 1)];
    } else {
      const row = rows[y];
      this.spot = row[cycle(row.indexOf(this.spot), row.length, a === 'prev' ? -1 : 1)];
    }
    this.render();
  }

  owner() {
    const ctx = this.game.fest.ctx, phone = ctx.phoneEsc?.();
    if (TOUCH || !K.live('tableGo') || ctx.chat?.isOpen || ctx.state() !== 'play') return null;
    if (!document.hasFocus() || (document.activeElement !== document.body && !this.body.contains(document.activeElement))) return null;
    if (ownsEsc(this.leave)) return this.leave;
    return phone && ownsEsc(this.leave, phone) ? phone : null;
  }

  canLeave(e) {
    if (TOUCH || e.touch) return true;
    return this.keys.get(norm(e.code)) === 'interact' && canShortcut(e, this.body.querySelector('.tr-leave'), this.owner());
  }

  /** A table hotkey presses the button that shows it, and stops the key there so its other actions stay quiet. */
  key(e) {
    if (!this.game || TOUCH || e.touch) return;
    const code = norm(e.code), k = this.keys.get(code);
    if (['Space', 'Enter'].includes(code) && e.target?.closest?.('#table-rail button')) {
      if (e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !this.owner() || this.game.fest.dirty) e.preventDefault();
      else e.stopImmediatePropagation();
      return;
    }
    if (!k || k === 'interact' || this.game.fest.dirty) return;
    const el = this.buttons.get(k);
    if (!el || !canShortcut(e, el, this.owner())) return;
    if (this.game.spots && (!padOpen(this.game) || this.round !== this.game.round.r)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    el.click();
  }

  show(game) {
    this.game = game;
    this.spot = null;
    this.el.hidden = false;
    this.el.dataset.game = game.b.id;
    document.body.classList.add('at-table');
    this.render();
  }

  hide() {
    this.game = null;
    this.bar = null;
    this.el.hidden = true;
    document.body.classList.remove('at-table');
  }

  render() {
    const g = this.game;
    if (!g) return;
    const v = g.view();
    const rules = 'rules' in v ? v.rules : g.rules, controls = (v.rows || []).flat();
    let html = '<div class="tr-head">' + (v.info || []).map(([k, val, cls]) => '<span class="tr-plaque ' + (cls || '') + '"><small>' + k + '</small>' + val + '</span>').join('')
      + (v.live != null ? '<span class="tr-live">' + v.live + '</span>' : '') + '<div class="tr-msg">' + v.msg + '</div>'
      + '<span class="tr-plaque card"><small>UBCcard</small>' + money(cardShown(heldBalance(), g.spendable)) + '</span>'
      + '<button type="button" class="tr-wood tr-leave" data-a="leave-table" data-k="interact">Leave table</button></div>';
    const t = g.timer?.()?.toFixed(3);
    const wait = !!g.waiting?.();
    if (t != null) html += '<div class="tr-timer' + (wait ? ' wait' : '') + '"><i style="transform:scaleX(' + t + ')"></i></div>';
    if (controls.length) html += '<div class="tr-row">' + controls.map(control).join('') + '</div>';
    if (!TOUCH && padOpen(g)) {
      if (this.round !== g.round.r) this.spot = null;
      this.round = g.round.r;
      this.chip = g.chip;
      html += picker(g, this.spot);
    } else this.spot = null;
    const hint = !TOUCH && g.spots ? '' : v.hint;
    if (rules || hint) html += '<div class="tr-foot">' + (hint ? '<b>' + hint + '</b>' + (rules ? ' · ' : '') : '') + (rules || '') + '</div>';
    this.body.innerHTML = html;
    if (!TOUCH) {
      this.buttons = new Map();
      for (const button of this.body.querySelectorAll('button[data-k]:enabled')) {
        const { a, k } = button.dataset;
        if (a === 'buy' && g.pending) continue;
        if (a === 'rebet' && Object.values(g.round.last).reduce((sum, n) => sum + n, 0) > g.spendable) continue;
        this.buttons.set(k, this.buttons.has(k) ? null : button);
      }
      for (const [code, id] of this.keys) {
        const button = this.buttons.get(id);
        if (button && !button.querySelector('kbd')) button.insertAdjacentHTML('beforeend', ' <kbd class="ui-key sm">' + keyHtml(code) + '</kbd>');
      }
      this.body.classList.toggle('tr-paused', !this.owner());
    }
    this.bar = this.body.querySelector('.tr-timer > i');
    this.shown = t;
    this.wait = wait;
  }

  /** Every frame at the table: runs the timer bar down on the server's clock, and re-renders when it appears, goes or switches to the wait for the next round. */
  tick() {
    const g = this.game;
    if (!g) return;
    if (!TOUCH) this.body.classList.toggle('tr-paused', !this.owner());
    const t = g.timer?.()?.toFixed(3);
    if ((t == null) !== !this.bar || !!g.waiting?.() !== this.wait) return this.render();
    if (t == null || t === this.shown) return;
    this.shown = t;
    this.bar.style.transform = 'scaleX(' + t + ')';
  }
}
