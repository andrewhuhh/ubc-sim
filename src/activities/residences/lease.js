import { UNIT, siteOf, unitTag } from './homedata.js';
import { HOME, rentOf, homePrice, homeResale } from '../../economy/prices.js';
import { money } from '../../economy/format.js';
import { home, keyOpens, lease, buyHome, sellHome, moveHome } from '../../economy/home.js';
import { now, formatDuration } from '../../core/realtime.js';
import { stat } from '../../core/stats.js';
import { account } from '../../net/account.js';
import { bindings as K } from '../../core/bindings.js';
import { pushEsc, popEsc, unlockPointer } from '../../core/escape.js';
import { closeOnOutside } from '../../ui/kit/book.js';
import { pressShortcut } from '../../ui/kit/shortcut.js';
import { armedButton, disarm } from '../../ui/kit/arm.js';
import { homeShortcutAttr as key, askAttr, armAsks, bindAsks, keyMode } from '../../ui/homekeys.js';

// The printed sheets of a residence's leasing office (lobby.js): the noticeboard's rental notice, where a unit and any
// building of the residence are picked and the lease signed in place, and the mailbox's lease letter. Printed like the
// fishing field guide (style.css #lease-sheet, .fg-*): the notice is type, what is yours is handwriting.

/** Walking this far (m) from the board or mailbox puts the sheet away. */
const LEAVE = 4;
/** Lease lengths the notice offers, in weeks, and each one's key on a keyboard. */
const TERMS = [1, 2, 4];
const TERM_KEY = { 1: '7', 2: '8', 4: '9' };
/** Under this much lease left (ms), the mailbox holds a reminder. */
const DUE = 24 * 3600e3;
const ERR = { funds: 'Not enough on your meal plan', room: 'Your closet won\'t fit in this unit', owned: 'Sell your condo first', ahead: 'Paid ' + HOME.ahead + ' weeks ahead already', not_empty: 'Empty the closet first', locked: 'Renew your lease first' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const band = (l, r) => '<header class="fg-band"><span>' + l + '</span><b>' + esc(r) + '</b></header>';
const row = (k, v) => '<dt>' + k + '</dt><dd>' + v + '</dd>';
const hand = (t, cls = '') => '<span class="fg-hand ' + cls + '">' + esc(t) + '</span>';

export class LeaseSheet {
  /** ctx: { player, toast(text, ms, intent, track), sound, resume() } */
  constructor(ctx) {
    this.ctx = ctx;
    this.open = false;
    this.spot = null;
    this.signed = false;
    this.esc = () => this.close();
    const root = (this.root = document.createElement('div'));
    root.id = 'lease-sheet';
    root.className = 'ui-print';
    root.hidden = true;
    root.innerHTML = '<div class="ls-paper" role="dialog"></div><div class="nb-hint"></div>';
    document.body.append(root);
    this.paper = root.querySelector('.ls-paper');
    closeOnOutside(root, () => this.close());
    this.paper.addEventListener('click', (e) => {
      const p = e.target.closest('[data-pick]');
      if (p) {
        this.pick = { ...this.pick, [p.dataset.pick]: p.dataset.id };
        if (p.dataset.pick === 'unit') this.signed = false;
        return this.render();
      }
      const b = e.target.closest('[data-do]');
      if (b) this.act(b);
    });
    bindAsks(this.paper);
    addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (this.shortcut(e)) return e.stopImmediatePropagation();
      if (!K.is(e, 'interact') || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (!e.repeat) this.close();
    }, true);
  }

  show(spot) {
    const h = home(), mine = UNIT[h.unit]?.res === spot.res.id;
    this.spot = spot;
    this.pick = { unit: mine ? h.unit : spot.res.units[0], b: mine ? h.b : null };
    this.open = true;
    this.signed = false;
    this.root.hidden = false;
    if (spot.kind === 'board') stat('home.board');
    this.paper.setAttribute('aria-label', spot.kind === 'board' ? 'Rental notice' : 'Mail');
    pushEsc(this.esc);
    unlockPointer();
    this.render();
  }

  close(quiet) {
    if (!this.open) return;
    this.open = false;
    this.spot = null;
    this.root.hidden = true;
    delete this.root.dataset.keys;
    if (this.paper.contains(armedButton())) disarm();
    popEsc(this.esc);
    if (!quiet) this.ctx.resume?.();
  }

  /** A shortcut on the sheet: its picks and actions while it has the keys, a spend or sale armed first. */
  shortcut(e) {
    this.syncKeys();
    if (this.root.dataset.keys === 'off') return false;
    armAsks(this.paper);
    return pressShortcut(e, this.paper, this.esc);
  }

  syncKeys() {
    const mode = keyMode(this.esc, this.paper);
    if (this.root.dataset.keys !== mode) this.root.dataset.keys = mode;
  }

  update() {
    if (!this.open) return;
    this.syncKeys();
    const P = this.ctx.player.pos;
    if (Math.hypot(P.x - this.spot.x, P.z - this.spot.z) > LEAVE) this.close(true);
  }

  /** The picked unit in the picked building (the unit's default until one is picked). */
  get site() {
    return siteOf(this.pick.unit, this.pick.b);
  }

  /** What an action costs (a sale: pays) at site u, in cents. */
  price(what, u, n) {
    return what === 'lease' ? rentOf(u.id, n) : what === 'buy' ? homePrice(u.id) : what === 'sell' ? homeResale(u.id) : 0;
  }

  /** Runs an action button, only while it still names the picked unit, building, term and price. */
  act(b) {
    const what = b.dataset.do, n = Number(b.dataset.n) || 0, u = this.site;
    if (b.dataset.unit !== u.id || b.dataset.b !== u.b || Number(b.dataset.c) !== this.price(what, u, n)) return this.render();
    const r = what === 'lease' ? lease(u.id, n, u.b) : what === 'buy' ? buyHome(u.id, u.b) : what === 'move' ? moveHome(u.b) : what === 'sell' ? sellHome() : null;
    if (!r) return;
    if (!r.ok) {
      this.ctx.toast(ERR[r.err] || 'The office can\'t do that', 2200);
      return;
    }
    this.signed = what !== 'sell';
    this.ctx.sound?.chime?.(what === 'sell' ? [988, 784] : [784, 988, 1319]);
    if (what === 'sell') this.ctx.toast('Sold back · +' + money(r.c), 2400);
    else this.ctx.toast((what === 'move' ? 'Moved to ' + u.building : 'Key to the ' + u.name), 2400, undefined, { name: u.building, x: u.door[0], z: u.door[1] });
    this.render();
  }

  /** What the home says about `u`: '' when it isn't the account's, else its state in handwriting. */
  status(u) {
    const h = home();
    if (h.unit !== u.id) return '';
    if (h.own) return hand('Yours');
    const left = h.until - now();
    return left > 0 ? hand(formatDuration(left) + ' left', left < DUE ? 'red' : '') : hand('Lease ended', 'red');
  }

  /** A row of printed options, the picked one ticked in handwriting. */
  options(kind, list, on) {
    const at = list.findIndex(([id]) => id === on);
    const keyOf = (i) => (kind === 'unit' ? key('weapon' + (i + 1)) : i === at - 1 ? key('BracketLeft') : i === at + 1 ? key('BracketRight') : '');
    return '<div class="ls-pick">' + list.map(([id, label], i) => '<button type="button" class="ls-opt" data-pick="' + kind + '" data-id="' + id + '" aria-pressed="' + (id === on) + '"' + keyOf(i) + '>' + esc(label) + '</button>').join('') + '</div>';
  }

  /** An action button for site u: its identity (unit, building, term, price), its key, and for a spend or sale what the armed button asks. */
  action(u, what, n, label, cls, code, ask) {
    return '<button type="button" class="ui-btn sm' + cls + '" data-do="' + what + '"' + (n ? ' data-n="' + n + '"' : '') + ' data-unit="' + u.id + '" data-b="' + u.b + '" data-c="' + this.price(what, u, n) + '"'
      + (ask ? askAttr(ask) : '') + key(code) + '>' + label + '</button>';
  }

  board(res) {
    const u = this.site, h = home(), mine = h.unit === u.id, here = mine && h.b === u.b, buy = u.deal === 'buy';
    const tight = h.unit && !mine && h.items.length > u.locker, live = keyOpens();
    let actions = '';
    const move = () => this.action(u, 'move', 0, 'Move here', ' primary', '6');
    if (buy) {
      const sell = 'Sell back · ' + money(homeResale(u.id)), price = 'Buy · ' + money(homePrice(u.id));
      actions = mine && h.own ? (here ? this.action(u, 'sell', 0, sell, '', '9', 'Sell back ' + u.name + ' · ' + money(homeResale(u.id))) : move())
        : this.action(u, 'buy', 0, price, ' primary', '9', 'Buy ' + u.name + ' · ' + money(homePrice(u.id)));
    } else {
      const from = mine && h.until > now() ? h.until : now(), weeks = Math.floor((now() + HOME.ahead * HOME.week - from) / HOME.week), moving = mine && !here && live;
      const term = (n) => n + (n > 1 ? ' weeks' : ' week') + ' · ' + money(rentOf(u.id, n));
      actions = (moving ? move() : '')
        + TERMS.filter((n) => n <= weeks).map((n, i) => this.action(u, 'lease', n, term(n), i || moving ? '' : ' primary', TERM_KEY[n], (mine ? 'Renew ' : 'Rent ') + u.name + ' · ' + term(n))).join('');
    }
    const out = h.decor?.some((e) => e.s != null) && (!mine || (buy && h.own && here)) ? '<p class="ls-note">Your decor gets packed up</p>' : '';
    const moving = (h.unit && !mine ? '<p class="ls-note">' + (h.own ? 'Sell your ' + esc(UNIT[h.unit].name) + ' first' : tight ? 'Your closet won\'t fit here' : 'Ends your ' + esc(UNIT[h.unit].name) + ' lease') + '</p>' : '') + (h.own && !mine ? '' : out);
    const sign = this.signed || (here && live) ? hand(account.name || 'Resident', 'sig') : '';
    const units = res.units.length > 1 ? this.options('unit', res.units.map((id) => [id, UNIT[id].name.replace(res.name + ' ', '')]), u.id) : '';
    const halls = res.buildings.length > 1 ? this.options('b', res.buildings.map((b) => [b.id, b.name]), u.b) : '';
    return band(u.office || 'UBC Student Housing', res.name) + units + '<h1>' + esc(u.name) + '</h1><p class="fg-kind">' + (buy ? 'For sale' : 'For rent') + '</p>' + halls
      + '<dl class="fg-form">' + row(buy ? 'Price' : 'Rent', money(buy ? homePrice(u.id) : rentOf(u.id)) + (buy ? '' : ' a week')) + row('Closet', u.locker + ' items') + row('Display', u.hooks + ' hooks')
      + (here ? row('Status', this.status(u)) + row('Room', hand(unitTag(account.id || 'guest', u.b))) : '') + row('Signed', sign) + '</dl>' + moving + '<div class="ls-actions">' + (actions || hand('Paid ' + HOME.ahead + ' weeks ahead', 'pencil')) + '</div>';
  }

  mail(res) {
    const h = home(), u = UNIT[h.unit]?.res === res.id ? siteOf(h.unit, h.b) : null;
    if (!u) return band('Mail', res.name) + '<h1>' + esc(res.name) + '</h1><p class="ls-empty">' + hand('No mail for you', 'pencil') + '</p>';
    const lapsed = !keyOpens(), due = !h.own && !lapsed && h.until - now() < DUE;
    return band('Mail', u.building) + '<h1>' + esc(u.name) + '</h1><p class="fg-kind">' + (h.own ? 'Owner' : 'Lease') + '</p>'
      + '<dl class="fg-form">' + row('Status', this.status(u)) + row('Room', hand(unitTag(account.id || 'guest', u.b))) + row('Closet', hand(h.items.length + ' / ' + u.locker, lapsed ? 'pencil' : '')) + '</dl>'
      + (lapsed ? '<p class="ls-note">Locked until you renew. Nothing is taken.</p>' : due ? '<p class="ls-note">Rent due. Renew at the noticeboard.</p>' : '');
  }

  render() {
    const res = this.spot.res;
    this.paper.innerHTML = this.spot.kind === 'board' ? this.board(res) : this.mail(res);
    this.root.querySelector('.nb-hint').innerHTML = '<span><kbd>' + K.text('interact') + '</kbd> close</span>';
  }
}
