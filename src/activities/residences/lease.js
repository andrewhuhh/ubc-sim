import { UNIT } from './homedata.js';
import { HOME, rentOf, homePrice, homeResale } from '../../economy/prices.js';
import { money } from '../../economy/format.js';
import { home, keyOpens, lease, buyHome, sellHome } from '../../economy/home.js';
import { now, formatDuration } from '../../core/realtime.js';
import { stat } from '../../core/stats.js';
import { account } from '../../net/account.js';
import { bindings as K } from '../../core/bindings.js';
import { pushEsc, popEsc, unlockPointer } from '../../core/escape.js';
import { closeOnOutside } from '../../ui/kit/book.js';

// The printed sheets of a residence's lobby (lobby.js): the noticeboard's rental notice, signed in place, and the
// mailbox's lease letter. Printed like the fishing field guide (style.css #lease-sheet, .fg-*): the notice is type,
// what is yours is handwriting.

/** Walking this far (m) from the board or mailbox puts the sheet away. */
const LEAVE = 4;
/** Lease lengths the notice offers, in weeks. */
const TERMS = [1, 2, 4];
/** Under this much lease left (ms), the mailbox holds a reminder. */
const DUE = 24 * 3600e3;
const ERR = { funds: 'Not enough on your meal plan', room: 'Your locker won\'t fit in this unit', owned: 'Sell your condo first', ahead: 'Paid ' + HOME.ahead + ' weeks ahead already', not_empty: 'Empty the locker first' };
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
      const b = e.target.closest('[data-do]');
      if (b) this.act(b.dataset.do, Number(b.dataset.n) || 0);
    });
    addEventListener('keydown', (e) => {
      if (!this.open || !K.is(e, 'interact') || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      if (!e.repeat) this.close();
    }, true);
  }

  show(spot) {
    this.spot = spot;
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
    popEsc(this.esc);
    if (!quiet) this.ctx.resume?.();
  }

  update() {
    if (!this.open) return;
    const P = this.ctx.player.pos;
    if (Math.hypot(P.x - this.spot.x, P.z - this.spot.z) > LEAVE) this.close(true);
  }

  act(what, n) {
    const u = this.spot.unit, r = what === 'lease' ? lease(u.id, n) : what === 'buy' ? buyHome(u.id) : what === 'sell' ? sellHome() : null;
    if (!r) return;
    if (!r.ok) {
      this.ctx.toast(ERR[r.err] || 'The office can\'t do that', 2200);
      return;
    }
    this.signed = what !== 'sell';
    this.ctx.sound?.chime?.(what === 'sell' ? [988, 784] : [784, 988, 1319]);
    if (what === 'sell') this.ctx.toast('Sold back · +' + money(r.c), 2400);
    else this.ctx.toast('Key to the ' + u.name, 2400, undefined, u.door ? { name: u.building, x: u.door[0], z: u.door[1] } : null);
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

  board(u) {
    const h = home(), mine = h.unit === u.id, buy = u.deal === 'buy';
    const tight = h.unit && !mine && h.items.length > u.locker;
    let actions = '';
    if (buy) {
      actions = mine && h.own ? '<button type="button" class="ui-btn sm" data-do="sell">Sell back · ' + money(homeResale(u.id)) + '</button>'
        : '<button type="button" class="ui-btn sm primary" data-do="buy">Buy · ' + money(homePrice(u.id)) + '</button>';
    } else {
      const from = mine && h.until > now() ? h.until : now(), weeks = Math.floor((now() + HOME.ahead * HOME.week - from) / HOME.week);
      actions = TERMS.filter((n) => n <= weeks).map((n, i) => '<button type="button" class="ui-btn sm' + (i ? '' : ' primary') + '" data-do="lease" data-n="' + n + '">' + n + (n > 1 ? ' weeks' : ' week') + ' · ' + money(rentOf(u.id, n)) + '</button>').join('');
    }
    const out = h.decor?.some((e) => e.s != null) && (!mine || (buy && h.own)) ? '<p class="ls-note">Your decor gets packed up</p>' : '';
    const moving = (h.unit && !mine ? '<p class="ls-note">' + (h.own ? 'Sell your ' + esc(UNIT[h.unit].name) + ' first' : tight ? 'Your locker won\'t fit here' : 'Ends your ' + esc(UNIT[h.unit].name) + ' lease') + '</p>' : '') + (h.own && !mine ? '' : out);
    const sign = this.signed || (mine && keyOpens()) ? hand(account.name || 'Resident', 'sig') : '';
    return band(u.office || 'UBC Student Housing', u.building) + '<h1>' + esc(u.name) + '</h1><p class="fg-kind">' + (buy ? 'For sale' : 'For rent') + '</p>'
      + '<dl class="fg-form">' + row(buy ? 'Price' : 'Rent', money(buy ? homePrice(u.id) : rentOf(u.id)) + (buy ? '' : ' a week')) + row('Locker', u.locker + ' items') + row('Display', u.hooks + ' hooks')
      + (mine ? row('Status', this.status(u)) : '') + row('Signed', sign) + '</dl>' + moving + '<div class="ls-actions">' + (actions || hand('Paid ' + HOME.ahead + ' weeks ahead', 'pencil')) + '</div>';
  }

  mail(u) {
    const h = home();
    if (h.unit !== u.id) return band('Mail', u.building) + '<h1>' + esc(u.building) + '</h1><p class="ls-empty">' + hand('No mail for you', 'pencil') + '</p>';
    const lapsed = !keyOpens(), due = !h.own && !lapsed && h.until - now() < DUE;
    return band('Mail', u.building) + '<h1>' + esc(u.name) + '</h1><p class="fg-kind">' + (h.own ? 'Owner' : 'Lease') + '</p>'
      + '<dl class="fg-form">' + row('Status', this.status(u)) + row('Locker', hand(h.items.length + ' / ' + u.locker, lapsed ? 'pencil' : '')) + '</dl>'
      + (lapsed ? '<p class="ls-note">Locked until you renew. Nothing is taken.</p>' : due ? '<p class="ls-note">Rent due. Renew at the noticeboard.</p>' : '');
  }

  render() {
    const u = this.spot.unit;
    this.paper.innerHTML = this.spot.kind === 'board' ? this.board(u) : this.mail(u);
    this.root.querySelector('.nb-hint').innerHTML = '<span><kbd>' + K.text('interact') + '</kbd> close</span>';
  }
}
