// A player's profile, the one place every player action lives: opened by E on a player in the world and from a row in
// Near me or Friends. Portrait, name, where they are and what they're doing; add friend or accept, message, call,
// track and map for friends, their records (highest net worth; a friend also sees their wallet, net worth and best coin flip, from GET /api/player)
// and Stats (ui/phone/profilestats.js, from the same answer),
// a coin flip challenge (activities/duel/coinflip.js), then remove, mute, report and block.
// Other systems add buttons to the action row with addAction. Your own profile (show({ self: true })) uses the same
// layout: your portrait, name, friend code, your records and links to the apps that change them. Hidden from the home screen.
import { ICONS } from './icons.js';
import { face, paintFaces } from '../face.js';
import { DUEL } from '../../net/protocol.js';
import { balance, money } from '../../economy/wallet.js';
import { status, requestedBtn, confirmCancel } from './people.js';
import { safetyButtons, safetyAct } from './safetyacts.js';
import { modActs } from './modacts.js';
import { account } from '../../net/account.js';
import { fmtKg } from '../../economy/prices.js';
import { lapClock } from '../../core/realtime.js';
import { COURSES } from '../../activities/races/coursedata.js';
import { ZONES } from '../../activities/fishing/fishzones.js';
import { BY_ID as FISH } from '../../activities/fishing/fishloot.js';
import { statsSection } from './profilestats.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const CHIPS = [100, 500, 2000, 10000];
const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const ERRORS = { rate_limited: 'Too many requests. Try later.', friends_full: 'Your friends list is full.' };
const RECORD = { big: 'Largest', small: 'Smallest', rare: 'Rarest' };
const RECORDS_MAX = 6;
const btn = (act, text, cls = '', extra = '') => '<button type="button" class="ui-btn sm' + cls + '" data-act="' + act + '"' + extra + '>' + text + '</button>';

export function profileApp({ social, safety, flip, people, message, call, marks, ping, toast, done, open, me }) {
  let el = null, timer = 0, html = '', who = null, from = null, note = '', wager = DUEL.min, card = null, mine = null;
  const actions = [];
  const mod = modActs({ toast });
  /** The top of a profile from { look, name, code, subs, btns }: portrait, name and badges, sub lines, then the button row. */
  const head = (p) => '<div class="pf">' + face(p.look, p.name, ' lg') + '<b class="pf-name">' + esc(p.name) + '</b>' +
    (p.code && account.staff.has(p.code) ? '<span class="ui-badge gold">Dev</span>' : '') +
    p.subs.filter(Boolean).map((t) => '<span class="pf-sub">' + t + '</span>').join('') + (p.btns ? '<div class="pf-btns">' + p.btns + '</div>' : '') + '</div>';
  const recList = (recs) => (recs.length ? '<h3 class="ui-h">Records</h3><ul class="ui-group pf-recs">' + recs.slice(0, RECORDS_MAX).map(([k, v]) => '<li class="ui-row"><span>' + esc(k) + '</span><b>' + esc(v) + '</b></li>').join('') + '</ul>' : '');
  const played = (c) => !c ? [] : [
    ...(c.races || []).map(([route, ms]) => [COURSES.find((r) => r.id === route)?.name, lapClock(ms)]),
    ...(c.fish || []).map(([zone, kind, item, kg, shiny]) => [(RECORD[kind] || '') + ' · ' + (ZONES[zone]?.name || ''), (shiny ? 'Shiny ' : '') + (FISH[item]?.name || '') + ', ' + fmtKg(kg)]),
  ];
  /** Your own profile. Each field is one entry of `self`, so an editable one later adds its control beside it. */
  const selfPage = () => {
    const L = me(), code = social.code;
    const self = { look: L, name: L?.name || 'Player', code, subs: [code ? 'Code <b class="pf-code">' + esc(code) + '</b>' : ''] };
    self.btns = btn('look', 'Edit look', ' primary') + (code ? btn('copy', 'Copy code') : '');
    const c = mine;
    const recs = [
      ['Wallet', money(balance())],
      c && Number.isFinite(c.worth) ? ['Net worth', money(c.worth)] : null,
      c?.peak > 0 ? ['Highest net worth', money(c.peak)] : null,
      c?.flip > 0 ? ['Best coin flip', '+' + money(c.flip)] : null,
      ...played(c),
    ].filter((r) => r && r[0]);
    return head(self) + recList(recs) + statsSection(c?.stats);
  };
  const draw = () => {
    if (!who) return;
    if (who.self) {
      const next = selfPage();
      if (next === html) return;
      el.innerHTML = html = next;
      paintFaces(el);
      return;
    }
    const code = who.code, p = people.find(code), rel = social.relation(code), f = social.friends.get(code);
    const name = f?.name || p?.name || who.name || 'Player', look = p?.look || f?.look || who.look;
    const online = social.online.has(code) || (p && !p.where);
    const sub = status(p, { doing: true }) || (rel === 'friend' && !online ? 'Offline' : '');
    const since = f?.since ? 'Friends since ' + dateFmt.format(new Date(f.since)) : '';
    const friend = rel === 'friend', ready = social.ready;
    const relBtn = !ready ? '' : friend ? btn('friends', 'Friends', ' on', ' disabled') : rel === 'outgoing' ? requestedBtn(code, ' sm') :
      rel === 'blocked' ? '' : btn(rel === 'incoming' ? 'accept' : 'add', rel === 'incoming' ? 'Accept' : 'Add friend', ' primary');
    const ctx = { rel, online, here: !!p?.here };
    const row = relBtn + (ready && rel !== 'blocked' ? btn('message', 'Message') : '') +
      (friend && social.online.has(code) ? btn('call', 'Call') : '') +
      (friend && p?.here ? btn('pin', marks.pinned(code) ? 'Tracking' : 'Track', marks.pinned(code) ? ' on' : '') + btn('ping', 'Map') : '') +
      actions.filter((a) => a.show?.(code, ctx) ?? true).map((a) => btn('ext', esc(a.label), '', ' data-ext="' + esc(a.id) + '"')).join('');
    const duel = !friend ? '' :
      '<h3 class="ui-h">Coin flip</h3><div class="pf-duel ui-group"><div class="pf-chips">' + CHIPS.map((c) => '<button type="button" class="ui-btn sm' + (c === wager ? ' on' : '') + '" data-chip="' + c + '">' + money(c).replace('.00', '') + '</button>').join('') +
      '</div><div class="pf-wager"><span>$</span><input class="ui-input" type="number" min="' + DUEL.min / 100 + '" step="1" inputmode="decimal" value="' + wager / 100 + '" aria-label="Wager"><button type="button" class="ui-btn primary" data-act="flip"' + (flip.busy ? ' disabled' : '') + '>Challenge</button></div>' +
      '<small class="pf-note">' + esc(note || 'You have ' + money(balance())) + '</small></div>';
    const recs = !card ? [] : [
      friend && Number.isFinite(card.wallet) ? ['Wallet', money(card.wallet)] : null,
      friend && Number.isFinite(card.worth) ? ['Net worth', money(card.worth)] : null,
      card.peak > 0 ? ['Highest net worth', money(card.peak)] : null,
      friend && card.flip > 0 ? ['Best coin flip', '+' + money(card.flip)] : null,
      ...played(card),
    ].filter((r) => r && r[0]);
    const records = recList(recs) + statsSection(card?.stats);
    const more = !ready ? '' : rel === 'blocked' ? btn('unblock', 'Unblock', ' ghost') :
      (friend ? btn('remove', 'Remove', ' ghost') : '') + (mod.can(code) ? mod.buttons(code, (act, _c, text, cls, extra) => btn(act, text, cls, extra), { roles: true }) : safetyButtons(safety, code, (act, _c, text, cls) => btn(act, text, cls)));
    const next = head({ look, name, code, subs: [esc(sub || since), sub && since ? esc(since) : ''], btns: row }) + records + duel + (more ? '<div class="pf-more">' + more + '</div>' : '');
    if (next === html) return;
    const input = el.querySelector('.pf-wager input'), typing = document.activeElement === input;
    if (typing) return;
    el.innerHTML = html = next;
    paintFaces(el);
  };
  const redraw = () => { if (el && !el.hidden) { html = ''; draw(); } };
  const loadMine = () => {
    const code = social.code;
    if (!code || !social.ready) return;
    social.player(code).then((c) => {
      if (social.code !== code || !c) return;
      mine = c;
      if (who?.self) redraw();
    });
  };
  social.listen('friends', () => { if (!mine) loadMine(); });
  const load = () => {
    if (who?.self) return loadMine();
    const code = who?.code;
    if (!code || !social.ready) return;
    social.player(code).then((c) => {
      if (who?.code !== code) return;
      card = c;
      redraw();
    });
  };
  return {
    id: 'profile',
    name: 'Profile',
    icon: ICONS.friends,
    color: '#5e5ce6',
    hidden: true,
    redraw,
    /** Shows this player ({ code, name, look }, or { self: true } for yours) the next time the app opens; back returns to `back` ({ id, name } of the app it came from), else home. */
    show(person, back = null) {
      if (who?.self !== person.self || who?.code !== person.code) {
        note = '';
        card = null;
        mod.reset();
      }
      who = person;
      from = back;
      html = '';
    },
    /**
     * Adds a button to the action row: { id, label, show?(code, { rel, online, here }) => boolean, run(code) }. A run that
     * resolves to a string shows it as a toast.
     */
    addAction(a) {
      actions.push(a);
      redraw();
    },
    back() {
      if (!from) return false;
      const to = from.id;
      from = null;
      open(to);
      return true;
    },
    up: () => from?.name || null,
    render(root) {
      el = root;
      el.addEventListener('input', (e) => {
        if (!e.target.matches('.pf-wager input')) return;
        wager = Math.round(Number(e.target.value) * 100) || 0;
        for (const b of el.querySelectorAll('[data-chip]')) b.classList.toggle('on', Number(b.dataset.chip) === wager);
      });
      el.addEventListener('click', async (e) => {
        const chip = e.target.closest('[data-chip]');
        if (chip) {
          wager = Number(chip.dataset.chip);
          return redraw();
        }
        const b = e.target.closest('[data-act]'), act = b?.dataset.act;
        if (!act || !who) return;
        if (act === 'look') return open('look');
        if (act === 'copy') return navigator.clipboard?.writeText(social.code || '').then(() => toast('Code copied', 1200), () => {});
        const code = who.code;
        if (act === 'message') return message(code);
        if (act === 'call') return call(code);
        if (act === 'ping') return ping(code);
        if (act === 'cancel' && !confirmCancel(code, e)) return redraw();
        if (act === 'pin') {
          marks.toggle(code);
          return redraw();
        }
        if (act === 'ext') {
          const msg = await actions.find((a) => a.id === b.dataset.ext)?.run(code);
          if (typeof msg === 'string' && msg) toast(msg, 1800);
          return redraw();
        }
        if (act === 'flip') {
          note = flip.challenge(code, wager) || '';
          redraw();
          return note ? null : done();
        }
        b.disabled = true;
        if (mod.can(code) && (await mod.act(act, code, Number(b.dataset.ms) || 0, el.querySelector('.pf-name')?.textContent, b.dataset.role))) return redraw();
        if (!(await safetyAct(act, code, { safety, social, toast }))) {
          const err = await social.act(act, code);
          if (err) toast(ERRORS[err] || "Couldn't do that. Try again.", 1800);
        }
        redraw();
      });
      social.listen('friends', () => { load(); redraw(); });
      social.listen('presence', () => { if (el && !el.hidden) draw(); });
    },
    onOpen() {
      note = '';
      load();
      redraw();
      clearInterval(timer);
      timer = setInterval(draw, 1000);
    },
    onLeave: () => clearInterval(timer),
  };
}
