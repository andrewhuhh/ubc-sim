import { bindings as K, norm } from '../../core/bindings.js';
import { money } from '../../economy/wallet.js';
import { piecePrice } from '../../economy/prices.js';
import { armButton, armedButton, armEsc, disarm } from '../kit/arm.js';
import { ownsEsc } from '../../core/escape.js';
import { canShortcut, pressShortcut, setShortcut } from '../kit/shortcut.js';

const MOVES = ['forward', 'back', 'left', 'right'];
const NAV = ['book', ...MOVES, 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ...Array.from({ length: 9 }, (_, i) => ['Digit' + (i + 1), 'Numpad' + (i + 1)]).flat()];
const ACT = { hold: 'interact', open: 'interact', use: 'interact', recall: 'recall', stow: 'R', stowall: 'N', unstow: 'interact', unstowall: 'N', lock: 'L', unlock: 'L', drop: 'X', sell: 'V', sellall: 'Y', spares: 'Y', wear: 'interact', sellpc: 'V', lockpc: 'K' };
const BAR = { all: 'Q', lock: 'L', unlock: 'U', sellpick: 'B', sellall: 'B', sell: 'Y' };
const SALES = new Set(['sell', 'sellall', 'sellpc', 'spares']);
const ESC = '<kbd class="ui-key sm">Esc</kbd> ';

function localKeys() {
  const taken = new Set(['book', 'interact', 'jump', 'chat', 'command', 'recall', ...MOVES].flatMap((id) => K.live(id) ? K.bound(id) : []));
  const extra = [...'CJZDITSAW', 'PageUp', 'PageDown'].map((s) => s.length === 1 ? 'Key' + s : s).filter((code) => !taken.has(code));
  return Object.fromEntries([...'FOGHPLUKQBVYXRN', 'BracketLeft', 'BracketRight'].map((s) => {
    const code = s.length === 1 ? 'Key' + s : s;
    return [s, taken.has(code) ? extra.shift() : code];
  }));
}

function offer(inv, b) {
  const g = inv.sel, shop = inv.shop(), act = b.dataset.act;
  if (!g || !shop) return null;
  let list, cents;
  if (act === 'sell' || act === 'sellall') {
    const q = inv.ctx.quote?.(g.list);
    cents = act === 'sell' ? q?.one : q?.all;
    list = g.list.filter((x) => !x.lk);
    if (act === 'sell') list = list.slice(0, 1);
  } else {
    list = act === 'spares' ? inv.spares(g) : g.list.filter((x) => x.u === b.dataset.u && !x.lk);
    cents = list.reduce((sum, x) => sum + piecePrice(g.p, x.c), 0);
  }
  if (!list.length || !cents) return null;
  const item = act === 'sellpc' ? g.name + ' · Copy ' + (g.list.indexOf(list[0]) + 1) : g.name;
  const worn = act === 'sellpc' && inv.worn(inv.ctx.fit?.() || {}, list[0]);
  return { shop, id: JSON.stringify([shop.id, g.key, act, cents, worn, list.map((x) => x.u)]), ask: 'Sell ' + list.length + ' × ' + item + ' · ' + money(cents) };
}

function fieldKey(field, name) {
  const wrap = document.createElement('div'), b = document.createElement('button');
  wrap.className = 'inv-field';
  field.before(wrap);
  b.type = 'button';
  b.setAttribute('aria-label', 'Focus ' + name);
  b.onclick = () => field.focus();
  wrap.append(field, b);
  return b;
}

export class InventoryKeys {
  constructor(inv) {
    this.inv = inv;
    this.offers = new WeakMap();
    inv.root.classList.add('inv-keys');
    inv.root.querySelector('.inv-back').insertAdjacentHTML('afterbegin', ESC);
    this.arrows = document.createElement('kbd');
    this.arrows.className = 'ui-key sm inv-arrows';
    this.arrows.textContent = '← ↑ ↓ →';
    inv.sum.after(this.arrows);
    this.search = fieldKey(inv.q, 'search');
    this.sort = fieldKey(inv.sortEl, 'sort');
    inv.detail.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('button[data-arm]');
      if (b && this.offers.has(b) && armedButton() !== b) delete b.dataset.arm;
    });
    K.on(() => {
      if (inv.open) this.open();
    });
  }

  open() {
    this.local = localKeys();
    this.refresh();
  }

  disarm() {
    if (this.offers.has(armedButton())) disarm();
  }

  stale(b) {
    if (!b.dataset.arm || !this.offers.has(b)) return false;
    const was = this.offers.get(b), now = offer(this.inv, b);
    return !now || was.shop !== now.shop || was.id !== now.id;
  }

  get subview() {
    const i = this.inv;
    return i.panel || i.confirm || i.picking || i.armed;
  }

  card(b, g) {
    const i = this.inv;
    const current = i.sel === g && (i.picking || (i.narrow && !i.root.classList.contains('picked')));
    b.classList.toggle('cursor', current);
    setShortcut(b, current && !i.panel && !i.confirm ? 'interact' : null, NAV);
  }

  copy(row, x) {
    const active = this.inv.copyId === x.u;
    row.classList.toggle('cursor', active);
    for (const b of row.querySelectorAll('button')) this.action(b, active);
  }

  copies(el, g) {
    if (g.n < 2) return;
    const i = this.inv;
    const move = (by) => {
      const index = g.list.findIndex((x) => x.u === i.copyId) + by;
      i.copyId = g.list[index].u;
      i.copyGrid.reveal(index);
      i.copyGrid.paint(true);
      if (by || index) i.copyGrid.pool.get(index)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      prev.disabled = !index;
      next.disabled = index === g.n - 1;
      label.textContent = 'Copy ' + (index + 1) + ' / ' + g.n;
    };
    const nav = document.createElement('div');
    nav.className = 'inv-copy-nav';
    nav.innerHTML = '<button type="button" aria-label="Previous copy">‹</button><b></b><button type="button" aria-label="Next copy">›</button>';
    const [prev, label, next] = nav.children;
    prev.onclick = () => move(-1);
    next.onclick = () => move(1);
    el.before(nav);
    move(0);
  }

  action(b, active = true) {
    const act = b.dataset.act, name = ACT[act];
    if (!name) return;
    const i = this.inv, enabled = active && !b.disabled && (!this.subview || (i.armed === act && !i.confirm && !i.panel && !i.picking));
    const key = name.length === 1 ? this.local[name] : name;
    if (SALES.has(act) && !this.offers.has(b)) {
      const sale = offer(i, b);
      if (!sale) return;
      this.offers.set(b, sale);
      b.dataset.sale = sale.id;
      b.classList.add('ui-btn', 'inv-sale');
    }
    setShortcut(b, enabled ? key : null, i.detail.querySelector('[data-act="mastery"]') ? [...NAV, 'KeyM'] : NAV);
  }

  refresh() {
    if (!this.inv.open) return;
    const i = this.inv, free = !i.confirm && !i.armed;
    const local = (b, key) => setShortcut(b, free ? this.local[key] : null);
    setShortcut(i.root.querySelector('.inv-x'), 'book');
    local(i.fb, 'G');
    local(i.autob, 'H');
    local(i.pickb, 'P');
    local(this.search, 'F');
    local(this.sort, 'O');
    this.arrows.hidden = !free || (!i.panel && !i.shown.length);
    for (const [n, b] of [...i.tabs.children].entries()) setShortcut(b, free ? String(n + 1) : null, ['book']);
    for (const b of i.bar.querySelectorAll('button')) {
      const action = b.dataset.bar;
      if (action === 'cancel' && !b.querySelector('kbd')) b.insertAdjacentHTML('afterbegin', ESC);
      setShortcut(b, !i.panel && !i.armed && this.local[BAR[action]]);
    }
    const chips = [...i.panelEl.querySelectorAll('button')];
    if (!chips.some((b) => b.dataset.chip === this.chip)) this.chip = chips[0]?.dataset.chip;
    for (const b of chips) setShortcut(b, free && b.dataset.chip === this.chip ? 'jump' : null, NAV);
    for (const b of i.detail.querySelectorAll('button[data-act]')) this.action(b, !b.dataset.u || b.dataset.u === i.copyId);
    for (const [n, b] of i.detail.querySelectorAll('.inv-copy-nav button').entries()) setShortcut(b, !this.subview && this.local[n ? 'BracketRight' : 'BracketLeft']);
    for (const [n, b] of i.grid.pool) this.card(b, i.grid.list[n]);
  }

  press(e) {
    const i = this.inv, owner = i.ctx.escOwner;
    if (!i.open) return false;
    if (e.repeat) {
      if (norm(e.code) === 'Enter' && e.target?.matches?.('#inventory :is(.inv-card, .inv-sale, [data-bar], .inv-chip):not([data-shortcut])')) {
        e.preventDefault();
        return true;
      }
      return pressShortcut(e, i.root, owner);
    }
    const selected = i.grid.pool.get(i.shown.indexOf(i.sel));
    const native = e.target?.closest?.('button');
    if (native && i.root.contains(native) && ['Enter', 'Space'].includes(norm(e.code))) {
      if (e.ctrlKey || e.shiftKey || e.altKey || e.metaKey || e.isComposing || !ownsEsc(owner, armedButton() === native && armEsc)) {
        e.preventDefault();
        return true;
      }
      if (this.offers.has(native)) armButton(native, this.offers.get(native).ask);
    }
    const control = document.activeElement;
    const navigation = i.root.contains(control) && control.matches('.inv-ib.on, [data-tab].on, .inv-chip') ? control : selected;
    if (!i.confirm && !i.armed && !/^(Digit|Numpad)[1-9]$/.test(e.code) && canShortcut(e, i.book, owner, navigation)) {
      if (e.key === '/') {
        this.search.click();
        return true;
      }
      const dx = e.code === 'ArrowRight' || K.is(e, 'right') ? 1 : e.code === 'ArrowLeft' || K.is(e, 'left') ? -1 : 0;
      const dy = e.code === 'ArrowDown' || K.is(e, 'back') ? 1 : e.code === 'ArrowUp' || K.is(e, 'forward') ? -1 : 0;
      if (dx || dy) {
        if (navigation === control) control.blur();
        if (i.panel) {
          const chips = [...i.panelEl.querySelectorAll('button')];
          const n = chips.findIndex((b) => b.dataset.chip === this.chip);
          this.chip = chips[(n + (dx || dy) + chips.length) % chips.length]?.dataset.chip;
          this.refresh();
          i.panelEl.querySelector('[data-keycap]')?.scrollIntoView({ block: 'nearest' });
        } else if (i.shown.length) {
          const n = i.shown.indexOf(i.sel), next = Math.max(0, Math.min(i.shown.length - 1, n + dx + dy * i.grid.cols));
          i.pick(i.shown[next], i.picking || (i.narrow && !i.root.classList.contains('picked')));
        }
        return true;
      }
    }
    for (const b of i.detail.querySelectorAll('.inv-sale:not([data-arm])')) {
      if (b.dataset.keycap && b.dataset.shortcut.split(' ')[0] === e.code) armButton(b, this.offers.get(b).ask);
    }
    return pressShortcut(e, i.root, owner, selected);
  }
}
