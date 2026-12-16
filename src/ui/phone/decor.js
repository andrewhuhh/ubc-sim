import { DECOR_PIECES, DECOR_PIECE, DECOR_OWN, DECOR_THUMBS, DECOR_THUMBS_BIG } from '../../activities/residences/decordata.js';
import { decorCap, fitsSomewhere } from '../../activities/residences/decorfit.js';
import { UNIT_PLANS } from '../../activities/residences/unitplan.js';
import { homeSite } from '../../activities/residences/homedata.js';
import { decorPrice } from '../../economy/prices.js';
import { money } from '../../economy/format.js';
import { home, keyOpens, buyDecor, setLamp } from '../../economy/home.js';
import { onEconomy } from '../../net/ledger.js';
import { sheets, paintCell } from '../../render/thumbsheets.js';
import { icon } from '../kit/icons.js';
import { armedButton, armEsc, disarm } from '../kit/arm.js';
import { ownsEsc } from '../../core/escape.js';
import { TOUCH } from '../../core/quality.js';
import { phoneShortcutAttr, setPhoneShortcut } from './shortcuts.js';
import { moneySteps } from './moneykeys.js';
import { askAttr, armAsks, bindAsks } from '../homekeys.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/phone/decor.css', document.baseURI).href;
document.head.append(styles);

const ERR = { funds: 'Not enough on your meal plan', full: 'You can own ' + DECOR_OWN + ' pieces at most', locked: 'Rent a room first' };
const TABS = [['all', 'All'], ['floor', 'Floor'], ['wall', 'Wall'], ['lights', 'Lights'], ['bed', 'Bed']];
/** A piece's tab: bedding, anything that glows, wall pieces, and the rest (floor, rugs, desk tops). */
const groupOf = (p) => (p.kind === 'bed' ? 'bed' : p.glow ? 'lights' : p.kind === 'wall' ? 'wall' : 'floor');
/** A placed lamp's identity through redraws and removals: the piece and where it stands (a list index shifts). */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const lampKey = (e) => [e.id, e.s, e.t, e.y ?? '', e.r ?? 0].join(':');
const KIND = { floor: 'Floor', flat: 'Rug', top: 'Desk', wall: 'Wall', bed: 'Bed' };
/** A piece's kind and size: across by deep for what stands, across by tall for what hangs. */
const sizeOf = (p) => (p.kind === 'bed' ? 'Bedding' : KIND[p.kind] + ' · ' + p.size[0] + ' × ' + (p.kind === 'wall' ? p.size[2] : p.size[1]) + ' m');

/**
 * The Decor app: the furniture catalogue (activities/residences/decordata.js) with baked thumbnails (decorshot.js), each
 * piece's price, size and whether you have it out or packed away, filtered by kind; a piece's page says whether it fits
 * your room (decorfit.js). Arrange starts decorating (activities/residences/decor.js) in your own room; away from it, Go
 * home marks your residence on the map. In the room, buying a piece puts its ghost in your hands and charges only once it
 * is placed (decor.js tryOn); away, it is delivered to the decor box, packed.
 */
export function decorApp({ decor, units, close, toast, sound, goHome }) {
  let el = null, phone = null, tab = 'all', open = null, sel = null, lamp = null;
  const thumbs = sheets(DECOR_THUMBS.index, 1), big = sheets(DECOR_THUMBS_BIG.index, 1);
  const state = () => {
    const h = home(), list = h.decor || [], live = keyOpens();
    const mine = (id) => list.map((e, i) => [e, i]).filter(([e]) => e.id === id);
    return { h, list, live, mine, out: list.filter((e) => e.s != null).length, cap: decorCap(h.unit) };
  };
  const room = ({ h, list, live, out, cap }) => {
    if (!live) return '<p class="ph-decor-line">' + (h.unit ? 'Renew your lease to decorate' : 'Rent a room to decorate') + '</p>';
    const act = units.inside
      ? (list.length ? '<button type="button" class="ph-decor-go" data-act="arrange"' + phoneShortcutAttr('5') + '>' + icon('move', 'sm') + 'Arrange</button>' : '<span class="ph-decor-here">At home</span>')
      : '<button type="button" class="ph-decor-go away" data-act="home"' + phoneShortcutAttr('track') + '>' + icon('navigation', 'sm') + 'Go home</button>';
    return '<div class="ph-decor-room"><div class="ph-decor-meter"><b>In your room <em>' + out + ' / ' + cap + '</em></b><div class="ph-decor-pips">'
      + Array.from({ length: cap }, (_, i) => '<i' + (i < out ? ' class="on"' : '') + '></i>').join('') + '</div></div>' + act + '</div>';
  };
  const tags = (rows) => {
    const out = rows.filter(([e]) => e.s != null).length, packed = rows.length - out;
    return (out ? '<span class="ph-decor-tag out">Out' + (out > 1 ? ' ×' + out : '') + '</span>' : '') + (packed ? '<span class="ph-decor-tag">Packed' + (packed > 1 ? ' ×' + packed : '') + '</span>' : '');
  };
  const packedOf = (rows) => rows.find(([e]) => e.s == null)?.[1];
  /** Buy: away from the room it is delivered at once, so a key press arms it first; in the room it only puts the piece in hand (tryOn). */
  const buyBtn = (p, live, cls = 'ui-btn sm', label = money(decorPrice(p.id))) => '<button type="button" class="' + cls + '" data-act="buy" data-id="' + p.id + '" data-c="' + decorPrice(p.id) + '"'
    + (units.inside ? ' data-try' : askAttr('Buy ' + p.name + ' · ' + money(decorPrice(p.id)))) + phoneShortcutAttr('9') + (live ? '' : ' disabled') + '>' + label + '</button>';
  const placeBtn = (i, cls = 'ui-btn sm ph-decor-place', code = '9') => '<button type="button" class="' + cls + '" data-act="place" data-i="' + i + '"' + phoneShortcutAttr(code) + '>Place</button>';

  /**
   * On and off for each of this lamp's pieces that is out, numbered when there are several. On a keyboard one of them is
   * selected (by where it stands, so a redraw or a removal keeps it, else the first) and switches on Choice 1; with
   * several, the row keys step the selection through every one of them.
   */
  const lampBtns = (rows) => {
    const out = rows.filter(([e]) => e.s != null);
    if (!out.length) return '';
    if (!out.some(([e]) => lampKey(e) === lamp)) lamp = lampKey(out[0][0]);
    const steps = out.length > 1 && !TOUCH ? '<div class="money-steps"><span>' + ['Previous', 'Next'].map((dir, i) => '<button type="button" data-lamp-step="' + (i ? 1 : -1) + '" aria-label="' + dir + ' lamp"' + phoneShortcutAttr(i ? 'PageDown' : 'PageUp') + '></button>').join('') + 'Lamp</span></div>' : '';
    return steps + '<div class="ph-decor-lamps">' + out.map(([e, i], n) => {
      const on = lampKey(e) === lamp;
      return '<button type="button" class="ui-btn sm' + (e.o === 0 ? '' : ' on') + (on && out.length > 1 && !TOUCH ? ' money-selected' : '') + '" data-act="lamp" data-i="' + i + '" data-lamp="' + esc(lampKey(e)) + '" aria-pressed="' + (e.o !== 0) + '"' + (on ? phoneShortcutAttr('weapon1') : '') + '>'
        + (out.length > 1 ? n + 1 + ' · ' : '') + (e.o === 0 ? 'Off' : 'On') + '</button>';
    }).join('') + '</div>';
  };
  /** Steps the lamp selection and moves Choice 1 to the newly selected lamp. */
  const stepLamp = (dir) => {
    const list = [...el.querySelectorAll('[data-act="lamp"]')], at = list.findIndex((b) => b.dataset.lamp === lamp);
    const next = list[(at + dir + list.length) % list.length];
    if (!next) return;
    lamp = next.dataset.lamp;
    for (const b of list) {
      b.classList.toggle('money-selected', b === next);
      setPhoneShortcut(b, b === next ? 'weapon1' : null);
    }
    next.scrollIntoView({ block: 'nearest' });
  };

  const shown = (s) => DECOR_PIECES.filter((p) => (tab === 'all' || groupOf(p) === tab) && (!p.store || s.mine(p.id).length));
  const list = (s) => '<div class="ph-decor">' + room(s)
    + '<div class="ui-tabs ph-decor-tabs">' + TABS.map(([id, name]) => '<button type="button" data-tab="' + id + '"' + (id === tab ? ' class="on"' : '') + '>' + name + '</button>').join('') + '</div>'
    + moneySteps(shown(s).length, true)
    + '<ul class="ph-decor-list">' + shown(s).map((p) => {
      const rows = s.mine(p.id), i = units.inside && s.live ? packedOf(rows) : undefined;
      return '<li class="ph-decor-row" data-open="' + p.id + '"><canvas class="ph-decor-thumb" width="112" height="112" data-cell="' + p.id + '"></canvas><span class="ph-decor-name"><b>' + p.name + '</b><small>'
        + tags(rows) + sizeOf(p) + '</small></span>' + (i !== undefined ? placeBtn(i) : p.store ? '' : buyBtn(p, s.live)) + '</li>';
    }).join('') + '</ul></div>';

  const page = (s, p) => {
    const rows = s.mine(p.id), i = units.inside && s.live ? packedOf(rows) : undefined;
    const facts = ['<span class="ph-decor-tag">' + sizeOf(p) + '</span>'];
    if (p.glow) facts.push('<span class="ph-decor-tag">Lamp</span>');
    if (p.kind === 'bed') facts.push('<span class="ph-decor-tag">Replaces your duvet</span>');
    if (s.live && p.kind !== 'bed') facts.push('<span class="ph-decor-tag fit" data-fit></span>');
    return '<div class="ph-decor ph-decor-page"><div class="ph-decor-hero"><canvas width="576" height="576" data-big="' + p.id + '"></canvas></div>'
      + '<div class="ph-decor-facts">' + tags(rows) + facts.join('') + '</div>'
      + (p.glow && s.live ? lampBtns(rows) : '')
      + '<div class="ph-decor-acts">' + (i !== undefined ? placeBtn(i, 'ph-back', '8') : '')
      + (p.store ? '' : buyBtn(p, s.live, 'ph-go', (units.inside ? 'Try in room · ' : 'Buy · ') + money(decorPrice(p.id)))) + '</div></div>';
  };

  /** Says on the open page whether the piece fits the room as it stands, after the page is on screen. */
  const fit = (s, p) => setTimeout(() => {
    const tag = el?.querySelector('[data-fit]'), P = UNIT_PLANS[s.h.unit];
    if (!tag || open !== p.id || !P) return;
    const placed = s.list.filter((e) => e.s != null && DECOR_PIECE[e.id]).map((e) => ({ piece: DECOR_PIECE[e.id], at: e }));
    const space = s.out < s.cap, ok = space && fitsSomewhere(P, placed, p, s.h.gone);
    tag.classList.add(ok ? 'ok' : 'no');
    tag.innerHTML = ok ? icon('check', 'xs') + 'Fits' : space ? 'No space' : 'Room full';
  }, 0);

  /** Marks the list's selected row (the step keys' target, by piece id, kept through redraws) and gives it a Details key. */
  const select = (id) => {
    for (const row of el.querySelectorAll('.money-selected')) row.classList.remove('money-selected');
    el.querySelector('.ph-decor-detail')?.remove();
    if (el.contains(armedButton())) disarm();
    const row = id && el.querySelector('.ph-decor-list li[data-open="' + id + '"]');
    sel = row ? id : null;
    if (!row || TOUCH) return;
    row.classList.add('money-selected');
    const detail = document.createElement('button');
    detail.type = 'button';
    detail.className = 'ph-decor-detail';
    detail.textContent = 'Details';
    setPhoneShortcut(detail, '4');
    row.querySelector('.ph-decor-name').append(detail);
    row.scrollIntoView({ block: 'nearest' });
  };
  /** A step key: the next or previous row from the selected one, or the next or previous tab. */
  const step = (b) => {
    const dir = +b.dataset.step;
    if (b.closest('.money-filter')) {
      tab = TABS[(TABS.findIndex(([id]) => id === tab) + dir + TABS.length) % TABS.length][0];
      return render();
    }
    const rows = [...el.querySelectorAll('.ph-decor-list li[data-open]')], at = rows.findIndex((r) => r.dataset.open === sel);
    const next = rows[at < 0 ? (dir < 0 ? rows.length - 1 : 0) : (at + dir + rows.length) % rows.length];
    if (next) select(next.dataset.open);
  };

  const render = () => {
    if (!el) return;
    const s = state(), p = open && DECOR_PIECE[open];
    el.innerHTML = p ? page(s, p) : list(s);
    if (!p) select(sel);
    if (phone) phone.title.textContent = p ? p.name : 'Decor';
    for (const cv of el.querySelectorAll('canvas[data-cell]')) paintCell(cv, thumbs, 'all', cv.dataset.cell);
    for (const cv of el.querySelectorAll('canvas[data-big]')) paintCell(cv, big, 'all', cv.dataset.big);
    if (p) fit(s, p);
  };
  onEconomy(() => !el?.hidden && render());
  return {
    id: 'decor', name: 'Decor', icon: icon('armchair'),
    /** Fetches and decodes both thumbnail sheets, behind the loader (main.js warming), so opening the app decodes nothing. */
    warm: () => Promise.all([thumbs.load('all'), big.load('all')]),
    back() {
      if (!open) return false;
      open = null;
      render();
      return true;
    },
    up: () => (open ? 'Decor' : null),
    /** The keys' targets: on the list, the step keys, the room's action and the selected row (an armed buy alone while it waits). */
    shortcutRoot(e) {
      if (!e || open) return el;
      const armed = armedButton();
      if (el.contains(armed)) return armed;
      return [...el.querySelectorAll('.money-steps, .ph-decor-room'), el.querySelector('.money-selected')];
    },
    onShortcut(e, owner) {
      if ((e.key === 'Enter' || e.code === 'Space') && e.target?.matches?.('button') && el.contains(e.target) && !ownsEsc(owner, armedButton() === e.target && armEsc)) {
        e.preventDefault();
        return true;
      }
      armAsks(el);
      return false;
    },
    render(root, host) {
      el = root;
      phone = host;
      bindAsks(el);
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b?.disabled) return;
        if (b?.dataset.step) return step(b);
        if (b?.dataset.lampStep) return stepLamp(+b.dataset.lampStep);
        if (b?.dataset.tab) {
          tab = b.dataset.tab;
          return render();
        }
        const act = b?.dataset.act;
        if (act === 'arrange' || act === 'place') {
          close();
          decor.start(act === 'place' ? +b.dataset.i : -1);
          return;
        }
        if (act === 'lamp') {
          lamp = b.dataset.lamp;
          const e = home().decor?.[+b.dataset.i], r = setLamp(+b.dataset.i, e?.o === 0);
          if (!r.ok) return toast(ERR[r.err] || 'Can\'t switch that now', 2000);
          sound?.tick?.();
          return;
        }
        if (act === 'home') {
          const u = homeSite(home());
          if (u) goHome?.({ x: u.door[0], z: u.door[1], name: u.building });
          return;
        }
        if (act === 'buy' && b.hasAttribute('data-try') !== !!units.inside) return render();
        if (act === 'buy' && units.inside) {
          close();
          decor.tryOn(b.dataset.id);
          return;
        }
        if (act === 'buy') {
          if (Number(b.dataset.c) !== decorPrice(b.dataset.id)) return render();
          const r = buyDecor(b.dataset.id);
          if (!r.ok) return toast(ERR[r.err] || 'Can\'t buy that now', 2000);
          sound?.chime?.([784, 988]);
          return toast('Delivered to your decor box', 1800);
        }
        const row = e.target.closest('[data-open]');
        if (row) {
          open = row.dataset.open;
          sel = open;
          render();
          el.scrollTop = 0;
        }
      });
    },
    onOpen() {
      open = null;
      sel = null;
      render();
    },
    onLeave() {
      if (el?.contains(armedButton())) disarm();
    },
  };
}
