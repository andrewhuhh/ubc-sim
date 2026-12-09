// The Mod app, on the home screen only for staff (account.role): the report queue (open chat reports grouped by player,
// with the reasons given, the reporters' notes, their lines (from the server's chat log, with the original text of replaced lines) and Resolve or Dismiss, then the moderation section the role allows (phone/modacts.js)), a player search by name or code (online first, with Track and Kick), active bans, mutes and
// timeouts with Lift, recent autoban actions with Reverse and Confirm (a confirm sheet first: it makes the ban permanent), and the audit log. Each tab shows only for a
// role that may use it (STAFF.can) and pages STAFF.page rows at a time; the server checks every call (server/staff.js).
import { STAFF, REPORT, staffCan } from '../../net/protocol.js';
import { account, call, onAccount } from '../../net/account.js';
import { icon } from '../kit/icons.js';
import { modActs, isStaff, span } from './modacts.js';
import { confirmSheet } from '../kit/arm.js';
import { staffTrack } from '../../net/locate.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/phone/modpanel.css', document.baseURI).href;
document.head.append(styles);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const TABS = [['reports', 'Reports', 'reports'], ['find', 'Players', 'kick'], ['active', 'Active', 'active'], ['auto', 'Auto', 'reverse'], ['log', 'Log', 'audit']];
const ERRORS = { forbidden: 'Not allowed.', staff: "Staff can't be moderated.", cap: 'Hourly action limit reached.', reversed: 'Already reversed.', not_open: 'Already decided.' };
const KIND = { mute: 'Mute', ban: 'Ban', timeout: 'Timeout' };
const AUTO = { warn: 'Warning', mute: 'Mute', ban: 'Ban', review: 'Review' };
const VERDICT = { 'replaced:slur': 'slur, shown as', 'replaced:harass': 'harassment, shown as', 'dropped:muted': 'muted, not sent', 'dropped:flood': 'flood, not sent' };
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
  let el = null, phone = null, tab = 'reports', page = 0, data = null, busy = false, gen = 0, query = '', confirming = null;
  const mod = modActs({ toast });
  staffTrack.listen((why, name) => { if (why) toast(why === 'offline' ? (name || 'Player') + ' went offline' : 'Tracking ended', 2000); });
  const tabs = () => TABS.filter(([, , perm]) => staffCan(account.role, perm));
  const sync = () => {
    phone?.showApp('mod', isStaff());
    if (!tabs().some(([id]) => id === tab)) tab = tabs()[0]?.[0] || 'reports';
  };

  const PATHS = { reports: 'queue', find: 'find', active: 'bans', auto: 'autoban', log: 'audit' };
  const load = async () => {
    const n = ++gen;
    confirming = null;
    data = tab === 'find' && !query ? { players: [] } : null;
    draw();
    if (data) return;
    const q = tab === 'find' ? '?q=' + encodeURIComponent(query) : tab === 'active' ? '?active=1&page=' + page : '?page=' + page;
    const r = await call('GET', '/admin/' + PATHS[tab] + q).catch(() => null);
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
      (asking ? confirmSheet({ title: 'Ban ' + (a.name || 'player'), detail: 'Permanent', cancel: btn('noconfirm', null, 'Cancel', ' ghost'), confirm: btn('confirm', null, 'Ban', ' danger', ' data-id="' + a.id + '" data-go="1"') }) :
        '<span class="mp-acts">' + (live && a.action !== 'warn' ? btn('reverse', null, 'Reverse', ' ghost', ' data-id="' + a.id + '"') : '') +
        (live && a.action === 'review' && !a.confirmed_at && staffCan(account.role, 'confirm') ? btn('confirm', null, 'Confirm', ' danger', ' data-id="' + a.id + '"') : '') + '</span>') + '</li>';
  };

  const log = (a) => '<li class="ui-row mp-item"><span class="mp-text"><b>' + esc(a.actor === 'key' ? 'Admin key' : a.actor_name || 'Staff') + badge(a.role) + '</b>' +
    '<small>' + esc(a.action) + (a.target_name || a.target_code ? ' · ' + esc(a.target_name || 'Player') + ' ' + esc(a.target_code || '') : '') + (a.detail?.ms ? ' · ' + span(a.detail.ms) : '') + ' · ' + ago(a.at) + '</small></span></li>';

  const draw = () => {
    if (!el) return;
    const list = tabs();
    const head = list.length > 1 ? '<div class="ui-tabs mp-tabs">' + list.map(([id, label]) => '<button type="button" data-tab="' + id + '"' + (id === tab ? ' class="on"' : '') + '>' + label + '</button>').join('') + '</div>' : '';
    let body;
    if (!data) body = '<p class="ui-empty">Loading…</p>';
    else if (data.error) body = '<p class="ui-empty">Couldn\'t load.</p>';
    else {
      const rows = tab === 'reports' ? data.players.map(report) : tab === 'find' ? data.players.map(found) : tab === 'active' ? data.bans.map(active) : tab === 'auto' ? data.actions.map(auto) : data.actions.map(log);
      body = rows.length ? '<ul class="ui-group mp-list">' + rows.join('') + '</ul>' : tab === 'find' && !query ? '' : '<p class="ui-empty">' + (tab === 'reports' ? 'No open reports.' : tab === 'find' ? 'No players found.' : 'Nothing here.') + '</p>';
      if (page > 0 || data.more) body += '<div class="mp-pager">' + btn('prev', null, icon('chevron-left', 'sm'), ' ghost icon', page > 0 ? ' aria-label="Newer"' : ' aria-label="Newer" disabled') + '<span>Page ' + (page + 1) + '</span>' + btn('next', null, icon('chevron-right', 'sm'), ' ghost icon', data.more ? ' aria-label="Older"' : ' aria-label="Older" disabled') + '</div>';
    }
    const find = tab === 'find' ? '<form class="ui-row mp-find"><input class="ui-input" name="q" maxlength="40" placeholder="Name or code" autocomplete="off" spellcheck="false" aria-label="Name or code" value="' + esc(query) + '"><button class="ui-btn sm" type="submit">Find</button></form>' : '';
    el.innerHTML = '<div class="mp">' + head + find + body + '</div>';
  };

  const post = async (path, body) => {
    const r = await call('POST', '/admin/' + path, body).catch(() => null);
    if (!r?.ok) toast(ERRORS[r?.data?.error] || "Couldn't do that.", 2000);
    return r?.ok ? r.data : null;
  };

  const click = async (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) {
      tab = t.dataset.tab;
      page = 0;
      mod.reset();
      return load();
    }
    const b = e.target.closest('button[data-act]');
    if (!b || b.disabled || busy) return;
    const { act, code } = b.dataset, id = Number(b.dataset.id);
    if (act === 'prev' || act === 'next') {
      page = Math.max(0, page + (act === 'next' ? 1 : -1));
      return load();
    }
    if (act === 'noconfirm' || (act === 'confirm' && !b.dataset.go)) {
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
      el.addEventListener('submit', (e) => {
        e.preventDefault();
        query = String(new FormData(e.target).get('q') || '').trim();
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
