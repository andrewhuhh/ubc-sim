import { balance, heldBalance, money } from '../../economy/wallet.js';
import { dismissable } from '../../ui/ui.js';
import { bindings as K } from '../../core/bindings.js';
import { CHIPS, chipColor, chipEdge, chipLabel } from './kit.js';

const cash = (v) => money(v).replace('.00', '');

function control(c) {
  if (c.step) {
    return '<div class="tr-step"><span>' + c.label + '</span><button type="button" class="tr-nub" data-a="' + c.step + '-"' + (c.lo ? '' : ' disabled') + '>−</button>'
      + '<b class="tr-pile" style="--chip:' + chipColor(c.v) + '">' + cash(c.v) + '</b><button type="button" class="tr-nub" data-a="' + c.step + '+"' + (c.hi ? '' : ' disabled') + '>+</button></div>';
  }
  if (c.kind === 'tray') {
    return '<div class="tr-tray">' + CHIPS.map((v) => '<button type="button" class="tr-chip' + (v === c.sel ? ' on' : '') + '" style="--chip:' + chipColor(v) + ';--edge:' + chipEdge(v) + '" data-a="' + c.a + '" data-v="' + v + '"'
      + (v > c.max ? ' disabled' : '') + '>' + chipLabel(v) + '</button>').join('') + '</div>';
  }
  return '<button type="button" class="tr-' + (c.kind || 'wood') + '" data-a="' + c.a + '"' + (c.on === false ? ' disabled' : '') + '>' + c.label + '</button>';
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
      + '<span class="tr-plaque card"><small>UBCcard</small>' + money(heldBalance() ?? balance()) + '</span>'
      + '<button type="button" class="tr-wood tr-leave" data-a="leave-table">Leave ' + K.hint('interact') + '</button></div>';
    if (v.timer != null) html += '<div class="tr-timer"><i style="width:' + Math.round(v.timer * 100) + '%"></i></div>';
    if (controls.length) html += '<div class="tr-row">' + controls.map(control).join('') + '</div>';
    if (rules || v.hint) html += '<div class="tr-foot">' + (v.hint ? '<b>' + v.hint + '</b>' + (rules ? ' · ' : '') : '') + (rules || '') + '</div>';
    this.body.innerHTML = html;
  }
}
