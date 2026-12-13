// The Mod app, on the home screen only for staff (account.role): the report queue (open chat reports grouped by player,
// with the reasons given, the reporters' notes, their lines (from the server's chat log, with the original text of replaced lines) and Resolve or Dismiss, then the moderation section the role allows (phone/modacts.js)), a player search by name or code (online first, with Track and Kick), active bans, mutes and
// timeouts with Lift, recent autoban actions with Reverse and Confirm (a confirm sheet first: it makes the ban permanent), and the audit log. Each tab shows only for a
// role that may use it (STAFF.can) and pages STAFF.page rows at a time; the server checks every call (server/staff.js). Prints
// is the print review queue (server/printqueue.js): pending print listings, oldest first, with Approve and Reject (a reason
// first), and for a role that may printsRevoke the approved images, most reported first, with Revoke (a confirm sheet first).
// Market finds player sales by name, code or listing id (server/marketreverse.js): both sides, the price and floor, whether
// the buyer still has the item and any reversal; a role that may marketReverse picks a MARKET_REV reason, then confirms
// on a sheet with what moves and a note (required for Other). An item gone from the buyer offers the premium only.
import { STAFF, REPORT, PRINTQ, MARKET_REV, API, POSTERS, staffCan, cleanCode } from '../../net/protocol.js';
import { money } from '../../economy/format.js';
import { account, call, onAccount } from '../../net/account.js';
import { icon } from '../kit/icons.js';
import { modActs, isStaff, span } from './modacts.js';
import { confirmSheet, sheetReason } from '../kit/arm.js';
import { dialog } from '../kit/overlay.js';
import { strip } from '../kit/strip.js';
import { staffTrack } from '../../net/locate.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/phone/modpanel.css', document.baseURI).href;
document.head.append(styles);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const TABS = [['reports', 'Reports', 'reports'], ['find', 'Players', 'kick'], ['active', 'Active', 'active'], ['auto', 'Auto', 'reverse'], ['prints', 'Prints', 'prints'], ['market', 'Market', 'market'], ['log', 'Log', 'audit']];
const ERRORS = { forbidden: 'Not allowed.', staff: "Staff can't be moderated.", cap: 'Hourly action limit reached.', reversed: 'Already reversed.', not_open: 'Already decided.', self: 'That\'s your own listing.', linked: 'That player shares a device with you.', gone: 'That poster is gone.',
  item_gone: 'The buyer no longer has it.', admin: 'Over ' + money(MARKET_REV.adminOver) + ' needs an admin.', note: 'Add a note for Other.', not_sold: 'Not a sale.', no_premium: 'Sold at the floor.', busy: 'Busy. Try again.' };
const HOLDS = { held: 'Buyer has it', relisted: 'Buyer relisted it', gone: 'Item gone' };
const MOVED = { back: 'item back to seller', waiting: 'item waiting for seller', destroyed: 'item removed', removed: 'print taken down', kept: 'item kept' };
const KIND = { mute: 'Mute', ban: 'Ban', timeout: 'Timeout' };
const AUTO = { warn: 'Warning', mute: 'Mute', ban: 'Ban', review: 'Review' };
const VERDICT = { 'replaced:slur': 'slur, shown as', 'replaced:harass': 'harassment, shown as', 'replaced:solicit': 'solicitation, shown as', 'dropped:muted': 'muted, not sent', 'dropped:flood': 'flood, not sent' };
const logged = (l) => '<li>' + (l.room === 'global' ? '<span class="mp-code">Global</span> ' : l.room?.startsWith('party:') ? '<span class="mp-code">Party</span> ' : '') + esc(l.text) +
  (VERDICT[l.verdict] ? ' <small class="mp-code">' + VERDICT[l.verdict] + (l.sent ? ' "' + esc(l.sent) + '"' : '') + '</small>' : '') + '</li>';

/** "5m ago", "3h ago", "2d ago". */
export function ago(t, now = Date.now()) {
  const s = Math.max(0, Math.round((now - t) / 1000));
  return s < 60 ? 'now' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : Math.floor(s / 86400) + 'd ago';
}
const left = (until) => (until === -1 || until == null ? 'permanent' : span(Math.max(60000, Math.round((until - Date.now()) / 60000) * 60000)) + ' left');
const badge = (role) => (STAFF.badge[role] ? ' <span class="ui-badge gold">' + STAFF.badge[role] + '</span>' : '');
const who = (name, code, role) => '<b>' + esc(name || 'Player') + badge(role) + '</b> <span class="mp-code">' + esc(code || '') + '</span>';
const btn = (act, code, text, cls = '', extra = '') => '<button type="button" class="ui-btn sm' + cls + '" data-act="' + act + '"' + (code ? ' data-code="' + esc(code) + '"' : '') + extra + '>' + text + '</button>';

export function modPanelApp({ toast }) {
  let focus = '';
  let shelf = 'pending', rejecting = null, el = null, phone = null, tab = 'reports', page = 0, data = null, busy = false, gen = 0, query = '', mquery = '', confirming = null, reversing = null;
  const mod = modActs({ toast });
  staffTrack.listen((why, name) => { if (why) toast(why === 'offline' ? (name || 'Player') + ' went offline' : 'Tracking ended', 2000); });
  const tabs = () => TABS.filter(([, , perm]) => staffCan(account.role, perm));
  const sync = () => {
    phone?.showApp('mod', isStaff());
    const q = new URLSearchParams(location.search), dest = q.get('mod');
    if (phone && isStaff() && ['reports', 'auto', 'prints', 'market', 'log'].includes(dest)) {
      const target = q.get('focus') || '';
      q.delete('mod');
      q.delete('focus');
      history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '') + location.hash);
      if (!tabs().some(([id]) => id === dest) || (dest === 'prints' && target && !staffCan(account.role, 'printsRevoke'))) {
        toast('Not allowed.', 2000);
        return;
      }
      tab = dest;
      const listing = /^[0-9a-f]{16}$/.test(target) ? target : '';
      focus = tab === 'reports' ? cleanCode(target) || '' : tab === 'auto' && /^[1-9]\d{0,15}$/.test(target) ? target : tab === 'prints' ? listing : '';
      shelf = tab === 'prints' && focus ? 'approved' : 'pending';
      mquery = tab === 'market' ? listing : '';
      phone.openApp('mod');
    }
    if (!tabs().some(([id]) => id === tab) || (shelf === 'approved' && !staffCan(account.role, 'printsRevoke'))) {
      focus = '';
      shelf = 'pending';
      tab = tabs()[0]?.[0] || 'reports';
    }
  };

  const PATHS = { reports: 'queue', find: 'find', active: 'bans', auto: 'autoban', prints: 'market/prints', market: 'market/trades', log: 'audit' };
  const load = async () => {
    const n = ++gen;
    confirming = rejecting = reversing = null;
    data = tab === 'find' && !query ? { players: [] } : null;
    draw();
    if (data) return;
    const q = tab === 'find' ? '?q=' + encodeURIComponent(query) : tab === 'active' ? '?active=1&page=' + page : tab === 'prints' ? '?state=' + shelf + '&page=' + page : tab === 'market' ? '?q=' + encodeURIComponent(mquery) + '&page=' + page : '?page=' + page;
    const r = await call('GET', '/admin/' + PATHS[tab] + q + (focus ? '&focus=' + encodeURIComponent(focus) : '')).catch(() => null);
    if (n !== gen) return;
    data = r?.ok ? r.data : { error: true };
    draw();
  };

  const report = (p) => '<li class="ui-row stack mp-item">' +
    '<div class="mp-top"><span class="mp-who">' + who(p.name, p.code, p.role) + '</span><small>' + ago(p.last) + '</small></div>' +
    '<small>' + p.reports + (p.reports === 1 ? ' report' : ' reports') + ' · ' + p.reporters + (p.reporters === 1 ? ' reporter' : ' reporters') +
    (p.banned ? ' · banned, ' + left(p.banned) : '') + (p.muted ? ' · muted, ' + left(p.muted) : '') + '</small>' +
    (p.reasons?.length ? '<small class="mp-why">' + p.reasons.map(([r, n]) => esc(REPORT.reasons[r] || r) + (n > 1 ? ' ×' + n : '')).join(', ') + '</small>' : '') +
    (p.notes?.length ? '<ul class="mp-lines mp-notes">' + p.notes.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') +
    (p.log?.length ? '<ul class="mp-lines">' + p.log.map(logged).join('') + '</ul>'
      : p.lines.length ? '<ul class="mp-lines">' + p.lines.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul>' : '') +
    (staffCan(account.role, 'resolve') ? '<div class="mp-acts">' + btn('resolve', p.code, 'Resolve') + btn('dismiss', p.code, 'Dismiss', ' ghost') + '</div>' : '') +
    (mod.can(p.code) ? mod.buttons(p.code, btn, { name: p.name, id: p.id }) : '') + '</li>';

  const found = (p) => '<li class="ui-row stack mp-item"><div class="mp-top"><span class="mp-who">' + who(p.name, p.code, p.role) + '</span><span class="mp-code">' + (p.online ? 'Online' : 'Offline') + '</span></div>' +
    (mod.can(p.code) ? mod.buttons(p.code, btn, { name: p.name, id: p.id }) : '') + '</li>';

  const active = (b) => {
    const kind = b.kind === 'mute' ? 'mute' : b.expires_at == null ? 'ban' : 'timeout';
    const lift = kind === 'mute' || kind === 'timeout' ? staffCan(account.role, 'lift') : staffCan(account.role, 'unban');
    return '<li class="ui-row mp-item"><span class="mp-text">' + who(b.name, b.code) + '<small>' + KIND[kind] + ' · ' + left(b.expires_at ?? -1) + (b.reason ? ' · ' + esc(b.reason) : '') + '</small></span>' +
      (lift && b.code ? btn(kind === 'mute' ? 'unmute' : 'unban', b.code, 'Lift', ' ghost') : '') + '</li>';
  };

  const auto = (a) => {
    const state = a.reversed_at ? 'reversed' : a.confirmed_at ? 'confirmed' : a.action === 'review' ? 'awaiting review' : '';
    const live = !a.reversed_at, asking = confirming === a.id;
    return '<li class="ui-row mp-item' + (asking ? ' stack' : '') + '"><span class="mp-text">' + who(a.name, a.code) + '<small>' + AUTO[a.action] + (a.ms ? ' ' + span(a.ms) : '') + ' · ' + ago(a.at) + (state ? ' · ' + state : '') + '</small></span>' +
      (asking ? confirmSheet({ title: 'Ban ' + (a.name || 'player'), detail: 'Permanent', cancel: btn('noconfirm', null, 'Cancel', ' ghost'), confirm: btn('confirm', null, 'Ban', ' danger', ' data-id="' + a.id + '" data-mod-confirm="1"') }) :
        '<span class="mp-acts">' + (live && a.action !== 'warn' ? btn('reverse', null, 'Reverse', ' ghost', ' data-id="' + a.id + '"') : '') +
        (live && a.action === 'review' && !a.confirmed_at && staffCan(account.role, 'confirm') ? btn('confirm', null, 'Confirm', ' danger', ' data-id="' + a.id + '"') : '') + '</span>') + '</li>';
  };

  const src = (id) => esc(API + POSTERS.path + '/' + id);
  const art = (id, key) => '<button type="button" class="mp-zoom" data-zoom="' + esc(key) + '" aria-label="View larger"><img class="mp-art" src="' + src(id) + '" alt="" loading="lazy"></button>';
  const reasons = (attrs, cancel) => '<div class="mp-reasons">' + Object.entries(PRINTQ.reasons).map(([why, label]) => '<button type="button" class="ui-btn sm ghost"' + attrs(why) + '>' + esc(label) + '</button>').join('') + '</div>' +
    '<div class="mp-cancel">' + cancel + '</div>';
  const pbtn = (act, text, cls, attrs) => '<button type="button" class="ui-btn sm' + cls + '" data-act="' + act + '"' + attrs + '>' + text + '</button>';
  const pending = (p) => {
    const facts = [p.reports ? p.reports + (p.reports === 1 ? ' poster report' : ' poster reports') : '', p.rejected ? p.rejected + ' rejected in 30 d' : '', p.others?.open ? p.others.open + ' listed' : '', p.others?.pending ? p.others.pending + ' in review' : ''].filter(Boolean);
    const id = ' data-pid="' + esc(p.id) + '"';
    return '<li class="ui-row stack mp-item"><div class="mp-print">' + art(p.poster, 'p:' + p.id) + '<span class="mp-text">' + who(p.name, p.code, p.role) + '<small>' + money(p.c) + ' · ' + ago(p.created_at) + '</small>' + (facts.length ? '<small class="mp-why">' + facts.join(' · ') + '</small>' : '') + '</span></div>' +
      (rejecting === p.id ? reasons((why) => ' data-act="pwhy"' + id + ' data-why="' + why + '"', pbtn('pcancel', 'Cancel', ' ghost', ''))
        : '<div class="mp-acts">' + pbtn('papprove', 'Approve', '', id) + pbtn('preject', 'Reject', ' ghost', id) + '</div>') + '</li>';
  };
  const approved = (i) => {
    const asking = confirming === i.hash, h = ' data-hash="' + esc(i.hash) + '"';
    return '<li class="ui-row stack mp-item"><div class="mp-print">' + art(i.poster_id, 'i:' + i.hash) + '<span class="mp-text">' + who(i.name, i.code, i.role) + '<small>' + i.sold + ' sold · ' + i.reports + (i.reports === 1 ? ' report' : ' reports') + ' · ' + ago(i.at) + '</small></span></div>' +
      (asking ? confirmSheet({ title: 'Revoke approval', detail: 'Delists it and blanks sold prints', cancel: btn('noconfirm', null, 'Cancel', ' ghost'), confirm: pbtn('prevoke', 'Revoke', ' danger', h + ' data-mod-confirm="1"') })
        : '<div class="mp-acts">' + pbtn('prevoke', 'Revoke', ' ghost', h) + '</div>') + '</li>';
  };
  const shelves = () => (staffCan(account.role, 'printsRevoke') ? '<div class="ui-tabs mp-shelf">' + [['pending', 'In review'], ['approved', 'Approved']].map(([id, label]) => '<button type="button" data-shelf="' + id + '"' + (id === shelf ? ' class="on"' : '') + '>' + label + '</button>').join('') + '</div>' : '');

  const whyPick = (attrs, cancel) => '<div class="mp-reasons">' + Object.entries(MARKET_REV.reasons).map(([why, label]) => '<button type="button" class="ui-btn sm ghost"' + attrs(why) + '>' + esc(label) + '</button>').join('') + '</div>' +
    '<div class="mp-cancel">' + cancel + '</div>';
  /** What a reversal of t for `why` would move, at most: "Buyer +$112 · seller −$100.80 · item to seller". */
  const moves = (t, why, premium) => {
    const back = premium ? t.c - t.ref : t.c, owed = premium ? t.c - t.ref : t.c - t.fee;
    return ['Buyer ' + (why === MARKET_REV.burn ? 'no refund' : '+' + money(back)), 'seller −' + money(owed), premium ? 'item stays' : t.item.print && !t.item.m ? 'print taken down' : why === 'dupe' ? 'item removed' : 'item to seller'].join(' · ');
  };
  const trade = (t) => {
    const v = t.reversal, id = ' data-tid="' + esc(t.id) + '"', premium = t.holds === 'gone';
    const may = !v && t.holds && staffCan(account.role, 'marketReverse') && !(premium && t.c <= t.ref);
    const can = may && (t.c <= MARKET_REV.adminOver || account.role === 'admin');
    const status = v ? '<small class="mp-why">Reversed · ' + esc(MARKET_REV.reasons[v.why] || MARKET_REV.auto[v.why] || v.why) + (v.mode === 'premium' ? ', premium' : '') + ' · ' + (MOVED[v.item] || '') + ' · refund ' + money(v.refund) + ', took ' + money(v.clawed) + (v.short ? ', short ' + money(v.short) : '') + '</small><small>' + esc(v.by) + ' · ' + ago(v.at) + '</small>'
      : t.holds ? '<small' + (premium ? ' class="mp-why"' : '') + '>' + HOLDS[t.holds] + '</small>' : '';
    let acts = '';
    if (can && reversing?.id === t.id) {
      acts = reversing.why
        ? confirmSheet({ title: (premium ? 'Reverse premium' : 'Reverse sale') + ' · ' + MARKET_REV.reasons[reversing.why], detail: moves(t, reversing.why, premium), reasonMax: MARKET_REV.noteMax, placeholder: reversing.why === 'other' ? 'Note (required)' : 'Note (optional)',
          cancel: btn('mcancel', null, 'Cancel', ' ghost'), confirm: pbtn('mgo', 'Reverse', ' danger', id + (reversing.why === 'other' ? ' disabled' : '')) })
        : whyPick((why) => ' data-act="mwhy"' + id + ' data-why="' + why + '"', btn('mcancel', null, 'Cancel', ' ghost'));
    } else if (can) acts = '<div class="mp-acts">' + pbtn('mrev', premium ? 'Reverse premium' : 'Reverse', ' ghost', id) + '</div>';
    else if (may) acts = '<small>Admin only</small>';
    return '<li class="ui-row stack mp-item"><div class="mp-top"><span class="mp-text"><b>' + esc(t.name) + '</b></span><small>' + money(t.c) + '</small></div>' +
      '<span class="mp-text mp-sides">' + who(t.seller.name, t.seller.code, t.seller.role) + ' → ' + who(t.buyer.name, t.buyer.code, t.buyer.role) + '</span>' +
      '<small>Floor ' + money(t.ref) + ' · ' + ago(t.sold) + '</small>' + status + acts + '</li>';
  };

  const log = (a) => '<li class="ui-row mp-item"><span class="mp-text"><b>' + esc(a.actor === 'key' ? 'Admin key' : a.actor_name || 'Staff') + badge(a.role) + '</b>' +
    '<small>' + esc(a.action) + (a.target_name || a.target_code ? ' · ' + esc(a.target_name || 'Player') + ' ' + esc(a.target_code || '') : '') + (a.detail?.ms ? ' · ' + span(a.detail.ms) : '') + ' · ' + ago(a.at) + '</small></span></li>';

  const draw = () => {
    if (!el) return;
    const list = tabs();
    const head = list.length > 1 ? '<div class="ui-tabs ui-strip mp-tabs">' + list.map(([id, label]) => '<button type="button" data-tab="' + id + '"' + (id === tab ? ' class="on"' : '') + '>' + label + '</button>').join('') + '</div>' : '';
    let body;
    if (!data) body = '<p class="ui-empty">Loading…</p>';
    else if (data.error) body = '<p class="ui-empty">Couldn\'t load.</p>';
    else {
      const rows = tab === 'reports' ? data.players.map(report) : tab === 'find' ? data.players.map(found) : tab === 'active' ? data.bans.map(active) : tab === 'auto' ? data.actions.map(auto)
        : tab === 'prints' ? (shelf === 'approved' ? data.images.map(approved) : data.prints.map(pending)) : tab === 'market' ? data.trades.map(trade) : data.actions.map(log);
      body = rows.length ? '<ul class="ui-group mp-list">' + rows.join('') + '</ul>' : tab === 'find' && !query ? '' : '<p class="ui-empty">' + (tab === 'reports' ? 'No open reports.' : tab === 'find' ? 'No players found.' : tab === 'prints' && shelf === 'pending' ? 'Nothing to review.' : tab === 'market' ? 'No sales found.' : 'Nothing here.') + '</p>';
      if (page > 0 || data.more) body += '<div class="mp-pager">' + btn('prev', null, icon('chevron-left', 'sm'), ' ghost icon', page > 0 ? ' aria-label="Newer"' : ' aria-label="Newer" disabled') + '<span>Page ' + (page + 1) + '</span>' + btn('next', null, icon('chevron-right', 'sm'), ' ghost icon', data.more ? ' aria-label="Older"' : ' aria-label="Older" disabled') + '</div>';
    }
    const find = tab === 'market' ? '<form class="ui-row mp-find"><input class="ui-input" name="q" maxlength="40" placeholder="Player or listing id" autocomplete="off" spellcheck="false" aria-label="Player or listing id" value="' + esc(mquery) + '"><button class="ui-btn sm" type="submit">Find</button></form>'
      : tab === 'find' ? '<form class="ui-row mp-find"><input class="ui-input" name="q" maxlength="40" placeholder="Name or code" autocomplete="off" spellcheck="false" aria-label="Name or code" value="' + esc(query) + '"><button class="ui-btn sm" type="submit">Find</button></form>' : '';
    const ref = tab === 'auto' ? 'Case #' : tab === 'prints' ? 'Listing ' : '';
    const all = focus ? '<div class="mp-pager"><span>' + ref + esc(focus) + '</span>' + btn('all', null, 'Show all', ' ghost') + '</div>' : '';
    el.innerHTML = '<div class="mp">' + head + (tab === 'prints' ? shelves() : '') + find + body + all + '</div>';
    const row = el.querySelector('.mp-tabs');
    if (row) strip(row);
  };

  /** The print at full size over the phone; a pending one with Approve and Reject (a reason first). Resolves with the request body, or null. */
  const view = async (key) => {
    const p = key.startsWith('p:') ? data?.prints?.find((x) => x.id === key.slice(2)) : null, i = p ? null : data?.images?.find((x) => x.hash === key.slice(2));
    const x = p || i;
    if (!x) return null;
    const scrim = document.createElement('div');
    scrim.className = 'ui-scrim mp-view';
    scrim.innerHTML = '<div class="ui-dialog" role="dialog" aria-modal="true" aria-labelledby="mp-view-h"><div class="ui-dialog-head"><h2 id="mp-view-h">' + who(x.name, x.code, x.role) + '</h2>' +
      '<button type="button" class="ui-x in" data-close="x" aria-label="Close">' + icon('x') + '</button></div><div class="ui-dialog-body"><img class="mp-big" src="' + src(p ? p.poster : i.poster_id) + '" alt="">' +
      (p ? '<small>' + money(p.c) + ' · ' + ago(p.created_at) + '</small>' : '') + '</div>' +
      (p ? '<div class="ui-dialog-foot mp-view-acts"><div class="mp-acts">' + pbtn('vreject', 'Reject', ' ghost', '') + '<button type="button" class="ui-btn primary" data-close="approve">Approve</button></div>' +
        '<div class="mp-view-why" hidden>' + reasons((why) => ' data-close="why:' + why + '"', pbtn('vcancel', 'Cancel', ' ghost', '')) + '</div></div>' : '') + '</div>';
    scrim.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act="vreject"], [data-act="vcancel"]');
      if (!b) return;
      const on = b.dataset.act === 'vreject';
      scrim.querySelector('.mp-view-acts > .mp-acts').hidden = on;
      scrim.querySelector('.mp-view-why').hidden = !on;
    });
    document.body.append(scrim);
    const got = await dialog(scrim);
    scrim.remove();
    return got === 'approve' ? { action: 'approve', id: p.id } : got?.startsWith('why:') ? { action: 'reject', id: p.id, why: got.slice(4) } : null;
  };
  const decide = async (body) => {
    busy = true;
    try {
      if (await post('market/prints', body)) toast(body.action === 'approve' ? 'Approved' : body.action === 'reject' ? 'Rejected' : 'Revoked', 1500);
      await load();
    } finally {
      busy = false;
    }
  };

  const post = async (path, body) => {
    const r = await call('POST', '/admin/' + path, body).catch(() => null);
    if (!r?.ok) toast(ERRORS[r?.data?.error] || "Couldn't do that.", 2000);
    return r?.ok ? r.data : null;
  };

  const act0 = (b) => b.dataset.act;
  const click = async (e) => {
    const t = e.target.closest('[data-tab]');
    if (t || e.target.closest('[data-act="all"]')) {
      focus = '';
      if (t) tab = t.dataset.tab;
      page = 0;
      mod.reset();
      return load();
    }
    const sh = e.target.closest('[data-shelf]');
    if (sh) {
      focus = '';
      shelf = sh.dataset.shelf;
      page = 0;
      return load();
    }
    const z = e.target.closest('[data-zoom]');
    if (z && !busy) {
      const body = await view(z.dataset.zoom);
      return body && decide(body);
    }
    const b = e.target.closest('button[data-act]');
    if (!b || b.disabled || busy) return;
    const { pid, hash, tid } = b.dataset;
    if (act0(b) === 'mrev' || act0(b) === 'mwhy' || act0(b) === 'mcancel') {
      reversing = act0(b) === 'mcancel' ? null : { id: tid, why: act0(b) === 'mwhy' ? b.dataset.why : null };
      return draw();
    }
    if (act0(b) === 'mgo') {
      const t = data?.trades?.find((x) => x.id === tid);
      if (!t || !reversing?.why) return;
      const note = sheetReason(b);
      if (reversing.why === 'other' && !note) return toast(ERRORS.note, 2000);
      busy = true;
      try {
        if (await post('market/reverse', { id: tid, why: reversing.why, ...(note ? { note } : {}), ...(t.holds === 'gone' ? { premium: true } : {}) })) toast('Reversed', 1500);
        await load();
      } finally {
        busy = false;
      }
      return;
    }
    if (act0(b) === 'preject' || act0(b) === 'pcancel') {
      rejecting = act0(b) === 'preject' ? pid : null;
      return draw();
    }
    if (act0(b) === 'prevoke' && !b.dataset.modConfirm) {
      confirming = hash;
      return draw();
    }
    if (act0(b) === 'papprove' || act0(b) === 'pwhy' || act0(b) === 'prevoke') return decide(act0(b) === 'prevoke' ? { action: 'revoke', hash } : act0(b) === 'papprove' ? { action: 'approve', id: pid } : { action: 'reject', id: pid, why: b.dataset.why });
    const { act, code } = b.dataset, id = Number(b.dataset.id);
    if (act === 'prev' || act === 'next') {
      page = Math.max(0, page + (act === 'next' ? 1 : -1));
      return load();
    }
    if (act === 'noconfirm' || (act === 'confirm' && !b.dataset.modConfirm)) {
      confirming = act === 'confirm' ? id : null;
      return draw();
    }
    busy = true;
    try {
      const name = data?.players?.find((p) => p.code === code)?.name;
      const done = code && mod.can(code) ? await mod.act(act, code, Number(b.dataset.ms) || 0, name, null, b) : null;
      if (done === 'redraw') return draw();
      if (done === 'done') return load();
      if (act === 'resolve' || act === 'dismiss') {
        if (await post('queue', { action: act, code })) toast(act === 'resolve' ? 'Resolved' : 'Dismissed', 1500);
      } else if (act === 'unmute' || act === 'unban') {
        if (await post('bans', { action: act, code })) toast('Lifted', 1500);
      } else if (act === 'reverse' || act === 'confirm') {
        if (await post('autoban', { action: act, id })) toast(act === 'reverse' ? 'Reversed' : 'Confirmed: permanent ban', 1800);
      } else return;
      await load();
    } finally {
      busy = false;
    }
  };

  return {
    id: 'mod', name: 'Moderation', icon: icon('shield'), hidden: true,
    render(root, host) {
      el = root;
      phone = host;
      el.addEventListener('click', click);
      el.addEventListener('input', (e) => {
        const go = reversing?.why === 'other' && e.target.closest('.ui-confirm')?.querySelector('[data-act="mgo"]');
        if (go) go.disabled = !e.target.value.trim();
      });
      el.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = String(new FormData(e.target).get('q') || '').trim();
        if (tab === 'market') {
          mquery = q;
          page = 0;
        } else query = q;
        mod.reset();
        load();
      });
      onAccount(sync);
      sync();
    },
    onOpen() {
      sync();
      page = 0;
      mod.reset();
      load();
    },
  };
}
