import { balance, money } from '../../economy/wallet.js';
import { dismissable } from '../../ui/ui.js';
import { bindings as K } from '../../core/bindings.js';
import { esc, chipColor, cardFace } from './kit.js';

const cash = (v) => money(v).replace('.00', '');

function control(c) {
  if (c.step) {
    return '<div class="tr-step"><span>' + c.label + '</span><button type="button" class="tr-nub" data-a="' + c.step + '-"' + (c.lo ? '' : ' disabled') + '>−</button>'
      + '<b class="tr-pile" style="--chip:' + chipColor(c.v) + '">' + cash(c.v) + '</b><button type="button" class="tr-nub" data-a="' + c.step + '+"' + (c.hi ? '' : ' disabled') + '>+</button></div>';
  }
  if (c.kind === 'chip') return '<button type="button" class="tr-chip' + (c.sel ? ' on' : '') + '" style="--chip:' + chipColor(c.v) + '" data-a="' + c.a + '" data-v="' + c.v + '">' + cash(c.v) + '</button>';
  return '<button type="button" class="tr-' + (c.kind || 'wood') + '" data-a="' + c.a + '"' + (c.on === false ? ' disabled' : '') + '>' + c.label + '</button>';
}

const card = (c) => {
  const f = cardFace(c);
  return f ? '<i class="tr-card' + (f.red ? ' red' : '') + '"><b>' + f.rank + '</b>' + f.suit + '</i>' : '<i class="tr-card back"></i>';
};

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
    let html = '<div class="tr-head"><b class="tr-title">' + g.title + '</b>'
      + (v.info || []).map(([k, val, cls]) => '<span class="tr-plaque ' + (cls || '') + '"><small>' + k + '</small>' + val + '</span>').join('')
      + '<span class="tr-plaque card"><small>UBCcard</small>' + money(balance()) + '</span>'
      + '<button type="button" class="tr-wood tr-leave" data-a="leave-table">Leave ' + K.hint('interact') + '</button></div>';
    if (v.seats) html += '<ul class="tr-seats">' + v.seats.map((s) => '<li class="' + (s.cls || '') + '"><b>' + esc(s.name) + '</b><span>' + s.stack + '</span><em>' + (s.note || '') + '</em></li>').join('') + '</ul>';
    html += '<div class="tr-mid">' + (v.hand ? '<span class="tr-hand">' + v.hand.map(card).join('') + '</span>' : '') + (v.live != null ? '<span class="tr-live">' + v.live + '</span>' : '') + '<div class="tr-msg">' + v.msg + '</div></div>';
    if (v.timer != null) html += '<div class="tr-timer"><i style="width:' + Math.round(v.timer * 100) + '%"></i></div>';
    html += (v.rows || []).filter((r) => r.length).map((r) => '<div class="tr-row">' + r.map(control).join('') + '</div>').join('');
    html += '<div class="tr-foot">' + (v.hint ? '<b>' + v.hint + '</b> · ' : '') + g.rules + '</div>';
    this.body.innerHTML = html;
  }
}
