import { heldBalance, money } from '../../economy/wallet.js';
import { dismissable } from '../../ui/ui.js';
import { bindings as K } from '../../core/bindings.js';
import { CHIPS, chipColor, chipEdge, chipLabel } from './kit.js';
import { cardShown } from './house.js';

const cash = (v) => money(v).replace('.00', '');
/** The table buttons' hotkeys (core/bindings.js), by button action. While a table is open they win over the keys they share. */
export const TABLE_KEYS = { deal: 'tableGo', spin: 'tableGo', roll: 'tableGo', sit: 'tableGo', check: 'tableGo', call: 'tableGo', clear: 'tableClear', buy0: 'tableClear', rebet: 'tableRebet', hit: 'tableHit', stand: 'tableStand', double: 'tableDouble', split: 'tableSplit', fold: 'tableFold', raise: 'tableRaise', allin: 'tableAllIn', bid: 'tableGo', liar: 'tableLiar' };
const cap = (id) => (id ? ' ' + K.hint(id) : '');

function control(c) {
  if (c.step) {
    return '<div class="tr-step"><span>' + c.label + '</span><button type="button" class="tr-nub" data-a="' + c.step + '-"' + (c.lo ? '' : ' disabled') + '>−</button>'
      + '<b class="tr-pile" style="--chip:' + (c.show == null ? chipColor(c.v) : '#f2d27a') + '">' + (c.show ?? cash(c.v)) + '</b><button type="button" class="tr-nub" data-a="' + c.step + '+"' + (c.hi ? '' : ' disabled') + '>+</button></div>';
  }
  if (c.kind === 'tray') {
    return '<div class="tr-tray">' + CHIPS.map((v, i) => '<button type="button" class="tr-chip' + (v === c.sel ? ' on' : '') + '" style="--chip:' + chipColor(v) + ';--edge:' + chipEdge(v) + '" data-a="' + c.a + '" data-v="' + v + '" data-k="chip' + (i + 1) + '"'
      + (v > c.max ? ' disabled' : '') + '>' + chipLabel(v) + cap('chip' + (i + 1)) + '</button>').join('') + '</div>';
  }
  const k = c.k || TABLE_KEYS[c.a];
  return '<button type="button" class="tr-' + (c.kind || 'wood') + (c.sel ? ' on' : '') + '" data-a="' + c.a + '"' + (k ? ' data-k="' + k + '"' : '') + (c.on === false ? ' disabled' : '') + '>' + c.label + cap(k) + '</button>';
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
    dismissable(this.el, onLeave);
    this.body.addEventListener('click', (e) => {
      e.stopPropagation();
      const el = e.target.closest('[data-a]');
      if (!el || el.disabled) return;
      el.blur();
      if (el.dataset.a === 'leave-table') return onLeave();
      onAct(el.dataset.a, el.dataset);
    });
    this.game = null;
    addEventListener('keydown', (e) => this.key(e), true);
  }

  /** A table hotkey presses the button that shows it, and stops the key there so its other actions stay quiet. */
  key(e) {
    if (!this.game || e.repeat || document.body.classList.contains('touch') || e.target?.closest?.('input, textarea, [contenteditable]')) return;
    if (['Space', 'Enter'].includes(e.code) && e.target?.closest?.('#phone button, #phone summary')) return;
    for (const el of this.body.querySelectorAll('[data-k]')) {
      if (!K.is(e, el.dataset.k)) continue;
      e.preventDefault();
      e.stopImmediatePropagation();
      el.click();
      return;
    }
  }

  show(game) {
    this.game = game;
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
      + '<button type="button" class="tr-wood tr-leave" data-a="leave-table">Leave ' + K.hint('interact') + '</button></div>';
    const t = g.timer?.()?.toFixed(3);
    const wait = !!g.waiting?.();
    if (t != null) html += '<div class="tr-timer' + (wait ? ' wait' : '') + '"><i style="transform:scaleX(' + t + ')"></i></div>';
    if (controls.length) html += '<div class="tr-row">' + controls.map(control).join('') + '</div>';
    if (rules || v.hint) html += '<div class="tr-foot">' + (v.hint ? '<b>' + v.hint + '</b>' + (rules ? ' · ' : '') : '') + (rules || '') + '</div>';
    this.body.innerHTML = html;
    this.bar = this.body.querySelector('.tr-timer > i');
    this.shown = t;
    this.wait = wait;
  }

  /** Every frame at the table: runs the timer bar down on the server's clock, and re-renders when it appears, goes or switches to the wait for the next round. */
  tick() {
    const g = this.game;
    if (!g) return;
    const t = g.timer?.()?.toFixed(3);
    if ((t == null) !== !this.bar || !!g.waiting?.() !== this.wait) return this.render();
    if (t == null || t === this.shown) return;
    this.shown = t;
    this.bar.style.transform = 'scaleX(' + t + ')';
  }
}
