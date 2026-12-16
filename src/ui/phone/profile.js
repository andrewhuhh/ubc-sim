// A player's profile, the one place every player action lives: opened by E on a player in the world and from a row in
// Nearby or Friends. Portrait, name, where they are and what they're doing; add friend or accept, message, call,
// track and map for friends, their records (highest net worth; a friend also sees their wallet, net worth and best coin flip, from GET /api/player)
// and Stats (ui/phone/profilestats.js, from the same answer),
// a coin flip challenge (activities/duel/coinflip.js), then remove, mute, report and block, or for staff the moderation
// section (phone/modacts.js) on its own under them.
// Other systems add buttons to the action row with addAction. Your own profile (show({ self: true })) uses the same
// layout: your portrait, name, friend code, your records and links to the apps that change them, and its pencil edits
// the header extras others see (player/carddata.js): bio line, header tint and showcase tile. Hidden from the home screen.
import { ICONS } from './icons.js';
import { progressMeter } from './transcript.js';
import { face, paintFaces } from '../face.js';
import { DUEL } from '../../net/protocol.js';
import { shownBalance, onBalance, money } from '../../economy/wallet.js';
import { status, requestedBtn, confirmCancel } from './people.js';
import { safetyButtons, safetyAct } from './safetyacts.js';
import { WAVE_ERRORS } from './socialerrors.js';
import { modActs } from './modacts.js';
import { account } from '../../net/account.js';
import { isContributor, contribBadge } from '../badges.js';
import { fmtKg } from '../../economy/prices.js';
import { lapClock } from '../../core/realtime.js';
import { COURSES } from '../../activities/races/coursedata.js';
import { ZONES } from '../../activities/fishing/fishzones.js';
import { BY_ID as FISH, TIERS as FISH_TIERS } from '../../activities/fishing/fishloot.js';
import { icon } from '../kit/icons.js';
import { worthHtml } from '../kit/worth.js';
import { AWARDS } from '../../activities/events/eventdata.js';
import { economy } from '../../net/ledger.js';
import { saveCard } from '../../net/account.js';
import { identityChips, identityEditor, identityParts } from './campusidentity.js';
import { mountProgramPicker } from './programpicker.js';
import { CARD, TINTS, TINT, tintOpen, cleanBio, rareCatch, showcaseFrom, pickOf } from '../../player/carddata.js';
import { PIECE, BANDS, pieceName } from '../../player/cosmeticdata.js';
import { sheets, paintCell } from '../../render/thumbsheets.js';
import { CLOTHES, ITEMS, clothesTile, itemTile } from '../inventory/tiledata.js';
import { statsSection } from './profilestats.js';
import { profileKeys } from './profilekeys.js';
import { levelText } from '../../net/levelrule.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const CHIPS = [100, 500, 2000, 10000];
const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const ERRORS = { rate_limited: 'Too many requests. Try later.', friends_full: 'Your friends list is full.' };
const RECORD = { big: 'Largest', small: 'Smallest', rare: 'Rarest' };
const RECORDS_MAX = 6;
const PICK_PIECES = 16, PICK_CATCHES = 8, PICK_AWARDS = 8;
const AWARD = Object.fromEntries(AWARDS.map((a) => [a.id, a.name]));
const CARD_ERRORS = { bad_bio: 'Too long.', bio_blocked: "That bio isn't allowed.", bio_cooldown: 'Too many bio changes. Try later.', locked: "You don't own that anymore.", not_owned: "You don't own that anymore." };
const pickKey = (s) => (s ? JSON.stringify(pickOf(s)) : '');
/** A showcase as shown: title, detail and its baked cell ([set, sheet, key]) or icon. */
function showInfo(s) {
  if (s.k === 'race') return { name: COURSES.find((r) => r.id === s.id)?.name || '', sub: lapClock(s.ms), icon: 'timer' };
  if (s.k === 'award') return { name: (s.t ? s.t + ' ' : '') + (AWARD[s.id] || '').toLowerCase(), sub: s.sp ? [FISH[s.sp]?.name, s.kg ? fmtKg(s.kg) : ''].filter(Boolean).join(', ') : s.d ? dateFmt.format(s.d) : '', icon: s.id === 'trophy' ? 'trophy' : 'star', label: AWARD[s.id], award: true };
  if (s.k === 'piece') {
    const p = PIECE[s.id], t = clothesTile(s.id, s.c);
    return { name: pieceName(p, s.c), sub: BANDS[p.band].name, cell: t && [CLOTHES.index, ...t] };
  }
  const id = s.k === 'spot' ? s.item : s.id, f = FISH[id], t = itemTile({ k: 'catch', id, shiny: s.shiny });
  const name = (s.shiny ? 'Shiny ' : '') + (f?.name || '');
  const sub = s.k === 'spot' ? RECORD[s.kind] + ' · ' + (ZONES[s.zone]?.name || '') : FISH_TIERS[f?.tier] || '';
  return { name, sub: sub + (s.kg ? ', ' + fmtKg(s.kg) : ''), cell: t && [ITEMS.index, ...t] };
}
const thumb = (info, cls) => info.cell ? '<canvas class="' + cls + '" width="128" height="128" data-cell="' + esc(JSON.stringify(info.cell)) + '"></canvas>' : '<span class="' + cls + (info.award ? ' award' : '') + '">' + icon(info.icon || 'trophy') + '</span>';
/** Paints the baked cells of the showcase canvases under root. */
const paintThumbs = (root) => {
  for (const cv of root.querySelectorAll('canvas[data-cell]')) {
    const [index, sheet, key] = JSON.parse(cv.dataset.cell);
    paintCell(cv, sheets(index), sheet, key);
  }
};
const showTile = (s) => {
  if (!s) return '';
  const info = showInfo(s);
  return '<div class="pf-show">' + thumb(info, 'pf-thumb') + '<span><b>' + esc(info.name) + '</b><small>' + esc(info.sub) + '</small></span></div>';
};
const btn = (act, text, cls = '', extra = '') => '<button type="button" class="ui-btn sm' + cls + '" data-act="' + act + '"' + extra + '>' + text + '</button>';

export function profileApp({ social, wave = null, safety, flip, people, message, call, marks, ping, toast, done, open, me, transcript }) {
  let el = null, timer = 0, html = '', who = null, from = null, note = '', wager = DUEL.min, duelNext = false, card = null, mine = null, edit = null;
  const actions = [];
  const keys = profileKeys(social, flip);
  const mod = modActs({ toast });
  const identity = identityEditor(() => redraw(), (tags) => { mine = { ...mine, identity: tags }; loadMine(true); });
  const paint = (tags) => {
    mountProgramPicker(el);
    const row = el.querySelector('.pf > .identity-tags');
    if (row) row.insertAdjacentHTML('afterbegin', identityParts(tags));
    else el.querySelector('.pf-name')?.insertAdjacentHTML('afterend', identityChips(tags));
    paintFaces(el);
    paintThumbs(el);
  };
  /**
   * The top of a profile from { look, name, code, level, bio, tint, show, subs, btns, tool }: the tint band, portrait with its
   * level chip, name and role badges (one row that paint fills with the identity chips), the bio line (or tool's bio field), sub lines, the button row, then the showcase tile.
   */
  const head = (p) => {
    const t = TINT[p.tint];
    const tags = (p.code && account.staff.has(p.code) ? '<span class="ui-badge gold">Dev</span>' : '') + (isContributor(p.code, p.self) ? contribBadge() : ''), lv = levelText(p.level);
    return '<div class="pf' + (t ? ' tinted' : '') + '"' + (t ? ' style="--pf-a: ' + t.a + '; --pf-b: ' + t.b + '"' : '') + '>' + (p.tool || '') +
      '<span class="pf-av">' + face(p.look, p.name, ' lg') + (lv ? '<span class="ui-badge navy inline pf-lv">' + lv + '</span>' : '') + '</span><b class="pf-name">' + esc(p.name) + '</b>' +
      (tags ? '<div class="identity-tags">' + tags + '</div>' : '') + (p.bioField || (p.bio ? '<span class="pf-bio">' + esc(p.bio) + '</span>' : '')) +
      p.subs.filter(Boolean).map((t) => '<span class="pf-sub">' + t + '</span>').join('') + (p.btns ? '<div class="pf-btns">' + p.btns + '</div>' : '') + showTile(p.show) + '</div>';
  };
  /** The editor under your header: tints (locked ones greyed with a lock), showcase picks, then Cancel and Save. */
  const editor = () => {
    const closet = economy().closet;
    const tints = '<button type="button" class="pf-tint none' + (!edit.tint ? ' on' : '') + '" data-tint="" aria-label="None"></button>' + TINTS.map((t) => {
      const open = tintOpen(t, closet);
      return '<button type="button" class="pf-tint' + (edit.tint === t.id ? ' on' : '') + (open ? '' : ' locked') + '" data-tint="' + t.id + '" style="--pf-a: ' + t.a + '; --pf-b: ' + t.b + '" aria-label="' + esc(t.name) + '"' + (open ? '' : ' disabled') + '>' + (open ? '' : icon('lock')) + '</button>';
    }).join('');
    const picks = '<button type="button" class="pf-pick none' + (!edit.pick ? ' on' : '') + '" data-pick="" aria-label="None"><span class="pf-pthumb">' + icon('x') + '</span></button>' + edit.picks.map((s) => {
      const info = showInfo(s);
      return '<button type="button" class="pf-pick' + (edit.pick === pickKey(s) ? ' on' : '') + '" data-pick="' + esc(pickKey(s)) + '" title="' + esc(info.name) + '">' + thumb(info, 'pf-pthumb') + '<small>' + esc(s.k === 'piece' ? info.name : info.label || info.sub.split(', ').pop()) + '</small></button>';
    }).join('');
    return '<div class="ui-group"><button type="button" class="ui-row pf-link" data-act="identity"><b>Campus identity</b>' + icon('chevron-right', 'sm') + '</button></div><h3 class="ui-h">Tint</h3><div class="pf-tints">' + tints + '</div><h3 class="ui-h">Showcase</h3><div class="pf-picks">' + picks + '</div>' +
      '<div class="pf-btns pf-save">' + btn('discard', 'Cancel') + btn('save', 'Save', ' primary', edit.busy ? ' disabled' : '') + '</div>';
  };
  /** What you could pin now: your records, your rarest closet pieces (one per item and variant), event awards and rare catches, the current pick first. */
  const pickList = () => {
    const e = economy(), have = { races: mine?.races, fish: mine?.fish, closet: e.closet, items: e.backpack.items }, out = [];
    for (const [id] of have.races || []) out.push({ k: 'race', id });
    for (const [zone, kind] of have.fish || []) out.push({ k: 'spot', zone, kind });
    const seen = new Set();
    for (const x of [...e.closet.pieces].filter((x) => PIECE[x.id]).sort((a, b) => PIECE[b.id].band - PIECE[a.id].band || a.at - b.at)) {
      if (seen.size >= PICK_PIECES || seen.has(x.id + '|' + (x.c ?? ''))) continue;
      seen.add(x.id + '|' + (x.c ?? ''));
      out.push({ k: 'piece', u: x.u });
    }
    for (const it of e.backpack.items.filter((x) => x.k === 'award').sort((a, b) => (b.id === 'trophy') - (a.id === 'trophy') || (b.d || 0) - (a.d || 0)).slice(0, PICK_AWARDS)) out.push({ k: 'award', u: it.u });
    for (const it of e.backpack.items.filter(rareCatch).sort((a, b) => (FISH[b.id]?.tier || 0) - (FISH[a.id]?.tier || 0)).slice(0, PICK_CATCHES)) out.push({ k: 'catch', u: it.u });
    const list = out.map((p) => showcaseFrom(p, have)).filter(Boolean);
    if (mine?.showcase && !list.some((s) => pickKey(s) === pickKey(mine.showcase))) list.unshift(mine.showcase);
    return list;
  };
  const startEdit = () => { edit = { bio: mine?.bio || '', tint: mine?.tint || null, pick: pickKey(mine?.showcase), picks: pickList(), busy: false }; };
  const saveEdit = async () => {
    const body = {}, was = mine || {};
    if (cleanBio(edit.bio) !== (was.bio || '')) body.bio = edit.bio;
    if ((edit.tint || null) !== (was.tint || null)) body.tint = edit.tint || null;
    if (edit.pick !== pickKey(was.showcase)) body.showcase = edit.pick ? JSON.parse(edit.pick) : null;
    if (!Object.keys(body).length) return void (edit = null);
    const ed = edit;
    ed.busy = true;
    redraw();
    const r = await saveCard(body);
    ed.busy = false;
    if (edit !== ed) return;
    if (!r.ok) return void toast(CARD_ERRORS[r.error] || "Couldn't save. Try again.", 1800);
    mine = { ...mine, ...r.card };
    social.cards?.delete(social.code);
    edit = null;
  };
  const recList = (recs) => (recs.length ? '<h3 class="ui-h">Records</h3><ul class="ui-group pf-recs">' + recs.slice(0, RECORDS_MAX).map(([k, v]) => '<li class="ui-row"><span>' + esc(k) + '</span><b>' + (v.html ?? esc(v)) + '</b></li>').join('') + '</ul>' : '');
  const played = (c) => !c ? [] : [
    ...(c.races || []).map(([route, ms]) => [COURSES.find((r) => r.id === route)?.name, lapClock(ms)]),
    ...(c.fish || []).map(([zone, kind, item, kg, shiny]) => [(RECORD[kind] || '') + ' · ' + (ZONES[zone]?.name || ''), (shiny ? 'Shiny ' : '') + (FISH[item]?.name || '') + ', ' + fmtKg(kg)]),
  ];
  /** Your own profile: each header field is one entry of `self`; while editing, the bio becomes a field and the editor replaces the records. */
  const selfPage = () => {
    if (identity.active) return identity.html();
    const L = me(), code = social.code, ts = transcript?.();
    const self = { self: true, look: L, name: L?.name || 'Player', code, level: ts?.level ?? mine?.level, bio: mine?.bio, tint: mine?.tint, show: mine?.showcase, subs: [code ? 'Code <b class="pf-code">' + esc(code) + '</b>' : ''] };
    if (edit) {
      Object.assign(self, { tint: edit.tint, show: edit.picks.find((s) => pickKey(s) === edit.pick) || null });
      self.bioField = '<input class="ui-input pf-bio-in" type="text" maxlength="' + CARD.bioMax + '" placeholder="Bio" aria-label="Bio" value="' + esc(edit.bio) + '">';
      return head(self) + editor();
    }
    if (mine && social.ready) self.tool = '<button type="button" class="pf-tool" data-act="edit" aria-label="Edit profile">' + icon('pencil') + '</button>';
    self.btns = btn('look', 'Edit look', ' primary') + btn('booth', 'Photobooth') + (code ? btn('copy', 'Copy code') : '');
    const c = mine;
    const recs = [
      ['Wallet', money(shownBalance())],
      c && Number.isFinite(c.worth) ? ['Net worth', { html: worthHtml(c.worth) }] : null,
      c?.peak > 0 ? ['Highest net worth', { html: worthHtml(c.peak) }] : null,
      c?.flip > 0 ? ['Best coin flip', '+' + money(c.flip)] : null,
      ...played(c),
    ].filter((r) => r && r[0]);
    const tsRow = ts ? '<h3 class="ui-h">Progress</h3><button type="button" class="ui-group pf-progress" data-act="transcript" aria-label="Open Progress">' + progressMeter(ts) + '</button>' : '';
    return head(self) + tsRow + recList(recs) + statsSection(c?.stats);
  };
  const draw = () => {
    if (!who) return;
    if (who.self) {
      if (edit && document.activeElement?.matches?.(identity.active ? '.program-field input, select[data-identity]' : '.pf-bio-in')) return;
      const next = selfPage();
      if (next === html) return;
      keys.replace(el, html = next);
      paint(mine?.identity);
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
      actions.filter((a) => a.show?.(code, ctx) ?? true).map((a) => btn('ext', esc(a.label), '', ' data-ext="' + esc(a.id) + '"')).join('') +
      (wave && friend && social.online.has(code) ? (!wave ? '' : wave.canWave(code) ? btn('wave', icon('hand', 'sm'), ' icon', ' aria-label="Wave" title="Wave"') : btn('wave', icon('hand', 'sm'), ' icon', ' aria-label="Waved" title="Waved" disabled')) : '');
    const duel = !friend ? '' :
      '<h3 class="ui-h">Coin flip</h3><div class="pf-duel ui-group"><div class="pf-chips">' + CHIPS.map((c) => '<button type="button" class="ui-btn sm' + (c === wager ? ' on' : '') + '" data-chip="' + c + '">' + money(c).replace('.00', '') + '</button>').join('') +
      '</div><div class="pf-wager"><span>$</span><input class="ui-input" type="number" min="' + DUEL.min / 100 + '" step="1" inputmode="decimal" value="' + wager / 100 + '" aria-label="Wager"><button type="button" class="ui-btn primary" data-act="flip"' + (flip.busy ? ' disabled' : '') + '>Challenge</button></div>' +
      '<small class="pf-note">' + esc(note || 'You have ' + money(shownBalance())) + '</small></div>';
    const recs = !card ? [] : [
      friend && Number.isFinite(card.wallet) ? ['Wallet', money(card.wallet)] : null,
      friend && Number.isFinite(card.worth) ? ['Net worth', { html: worthHtml(card.worth) }] : null,
      card.peak > 0 ? ['Highest net worth', { html: worthHtml(card.peak) }] : null,
      friend && card.flip > 0 ? ['Best coin flip', '+' + money(card.flip)] : null,
      ...played(card),
    ].filter((r) => r && r[0]);
    const records = recList(recs) + statsSection(card?.stats);
    const staff = ready && rel !== 'blocked' && mod.can(code);
    const more = !ready ? '' : rel === 'blocked' ? btn('unblock', 'Unblock', ' ghost') :
      (friend ? btn('remove', 'Remove', ' ghost') : '') + (staff ? '' : safetyButtons(safety, code, (act, _c, text, cls) => btn(act, text, cls)));
    const modRow = staff ? mod.buttons(code, (act, _c, text, cls, extra) => btn(act, text, cls, extra), { roles: true, name, id: card?.id }) : '';
    const next = head({ look, name, code, bio: card?.bio, tint: card?.tint, show: card?.showcase, level: card?.level, subs: [esc(sub || since), sub && since ? esc(since) : ''], btns: row }) + records + duel + (more ? '<div class="pf-more">' + more + '</div>' : '') + (modRow ? '<div class="pf-staff">' + modRow + '</div>' : '');
    if (next === html) return;
    const input = el.querySelector('.pf-wager input'), typing = document.activeElement === input;
    if (typing && keys.active()) return;
    if (html && el.querySelector('.ui-confirm input')?.value) return;
    keys.replace(el, html = next, { code, name, cents: wager, reported: safety.reported.has(code) });
    paint(card?.identity);
    if (duelNext && card) {
      duelNext = false;
      el.querySelector('.pf-duel')?.scrollIntoView({ block: 'center' });
    }
  };
  const redraw = () => { if (el && !el.hidden) { html = ''; draw(); } };
  const loadMine = (fresh = false) => {
    const code = social.code;
    if (!code || !social.ready) return;
    social.player(code, fresh).then((c) => {
      if (social.code !== code || !c) return;
      mine = c;
      if (who?.self) redraw();
    });
  };
  social.listen('friends', () => { if (!mine) loadMine(); });
  onBalance(() => { if (el && !el.hidden) draw(); });
  const load = (fresh = false) => {
    if (who?.self) return loadMine(fresh);
    const code = who?.code;
    if (!code || !social.ready) return;
    social.player(code, fresh).then((c) => {
      if (who?.code !== code) return;
      card = c;
      redraw();
    });
  };
  return {
    id: 'profile',
    name: 'Profile',
    icon: ICONS.friends,
    hidden: true,
    shortcutRoot: keys.active,
    shortcutSelection: keys.selection,
    onShortcut: keys.onShortcut,
    redraw,
    /** Shows this player ({ code, name, look, wager? }, or { self: true } for yours) the next time the app opens, a wager filling in the coin flip stake; back returns to `back` ({ id, name } of the app it came from), else home. */
    show(person, back = null) {
      keys.reset();
      if (who?.self !== person.self || who?.code !== person.code) {
        note = '';
        card = null;
        identity.close();
        edit = null;
        mod.reset();
      }
      duelNext = person.wager >= DUEL.min;
      if (duelNext) wager = person.wager;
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
      if (identity.active) { identity.close(); redraw(); return true; }
      if (!from) return false;
      const to = from.id;
      from = null;
      open(to);
      return true;
    },
    up: () => identity.active ? 'Profile' : from?.name || null,
    render(root) {
      el = root;
      el.addEventListener('pointerdown', keys.pointer);
      el.addEventListener('change', (e) => { if (e.target.dataset.identity) identity.change(e.target.dataset.identity, e.target.dataset.value ?? e.target.value); });
      el.addEventListener('input', (e) => {
        if (e.target.matches('.pf-bio-in')) return void (edit && (edit.bio = e.target.value));
        if (!e.target.matches('.pf-wager input')) return;
        wager = Math.round(Number(e.target.value) * 100) || 0;
        keys.wager(wager);
        for (const b of el.querySelectorAll('[data-chip]')) b.classList.toggle('on', Number(b.dataset.chip) === wager);
      });
      el.addEventListener('click', async (e) => {
        const step = e.target.closest('[data-step]');
        if (step) return keys.move(Number(step.dataset.step));
        const chip = e.target.closest('[data-chip]');
        if (chip) {
          wager = Number(chip.dataset.chip);
          return redraw();
        }
        const tint = e.target.closest('[data-tint]'), pick = e.target.closest('[data-pick]');
        if (edit && (tint || pick)) {
          keys.choose(tint || pick);
          if (tint) edit.tint = tint.dataset.tint || null;
          else edit.pick = pick.dataset.pick;
          redraw();
          if (!e.detail) keys.selection()?.scrollIntoView({ block: 'nearest' });
          return;
        }
        const b = e.target.closest('[data-act]'), act = b?.dataset.act;
        if (!act || !who || !keys.current(b, e, who, wager)) return;
        if (who.self && act === 'identity') return identity.open();
        if (who.self && act === 'identitySave') return identity.save();
        if (act === 'identityClose') { identity.close(); return redraw(); }
        if (act === 'edit') {
          startEdit();
          redraw();
          return el.querySelector('.pf-bio-in')?.focus();
        }
        if (act === 'discard') {
          edit = null;
          return redraw();
        }
        if (act === 'save') return saveEdit().then(redraw);
        if (act === 'look') return open('look');
        if (act === 'booth') return open('booth');
        if (act === 'transcript') return open('transcript');
        if (act === 'copy') return navigator.clipboard?.writeText(social.code || '').then(() => toast('Code copied', 1200), () => {});
        const code = who.code;
        if (act === 'message') return message(code);
        if (act === 'call') return call(code);
        if (act === 'wave') {
          b.disabled = true;
          const why = await wave.wave(code);
          if (why !== 'ok') toast(WAVE_ERRORS[why] || "Couldn't wave. Try again.", 1600);
          return redraw();
        }
        if (act === 'ping') return ping(code);
        if (act === 'cancel' && !confirmCancel(code, e)) return redraw();
        if (act === 'pin') {
          marks.toggle(code);
          return redraw();
        }
        if (act === 'ext') {
          const a = actions.find((a) => a.id === b.dataset.ext), p = people.find(code);
          if (!a || a.show?.(code, { rel: social.relation(code), online: social.online.has(code) || (p && !p.where), here: !!p?.here }) === false) return redraw();
          const msg = await a.run(code);
          if (typeof msg === 'string' && msg) toast(msg, 1800);
          return redraw();
        }
        if (act === 'flip') {
          note = flip.challenge(code, wager) || '';
          redraw();
          return note ? null : done();
        }
        b.disabled = true;
        if (mod.can(code) && (await mod.act(act, code, Number(b.dataset.ms) || 0, el.querySelector('.pf-name')?.textContent, b.dataset.role, b))) return redraw();
        if (!(await safetyAct(act, code, { safety, social, toast, name: el.querySelector('.pf-name')?.textContent }))) {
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
      load(true);
      redraw();
      clearInterval(timer);
      timer = setInterval(draw, 1000);
    },
    onLeave() {
      keys.reset();
      clearInterval(timer);
      identity.close();
      edit = null;
    },
  };
}
