// The menu a player's name in room chat opens (net/chat.js onName): the same actions as Near me and their profile,
// through the same code (safetyButtons/safetyAct, social.act, the profile and message apps). Staff (account.role,
// checked again by the server on every call) also get Mute for a time and Ban. Chat stays open and focused while it
// is up; Esc closes the menu first, then chat.
import { account, call } from '../net/account.js';
import { pushEsc, popEsc } from '../core/escape.js';
import { safetyButtons, safetyAct } from './phone/safetyacts.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/chatmenu.css', document.baseURI).href;
document.head.append(styles);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const btn = (act, code, text, cls = '', extra = '') => '<button type="button" class="ui-btn sm' + cls + '" data-act="' + act + '" data-code="' + esc(code) + '"' + extra + '>' + text + '</button>';
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const MUTES = [['15m', 15 * MIN], ['1h', HOUR], ['24h', DAY]];
const BANS = [['1d', DAY], ['7d', 7 * DAY], ['Forever', 0]];
const ADMIN_ERRORS = { self: "That's you.", not_found: 'Player not found.', forbidden: 'Not allowed.' };

export function chatMenu({ chat, social, safety, toast, profile, message }) {
  const el = document.createElement('div');
  el.className = 'ui-pop chat-menu';
  el.setAttribute('role', 'menu');
  el.hidden = true;
  document.body.append(el);
  let who = null, arming = null;

  const draw = () => {
    const code = who.code, rel = social.relation(code), ready = social.ready;
    const friend = !ready || rel === 'friend' || rel === 'blocked' ? '' : rel === 'outgoing' ? btn('add', code, 'Requested', '', ' disabled') : btn(rel === 'incoming' ? 'accept' : 'add', code, rel === 'incoming' ? 'Accept' : 'Add friend');
    const staff = account.role !== 'admin' ? '' :
      '<div class="cm-staff"><span>Mute</span>' + MUTES.map(([t, ms]) => btn('smute', code, t, ' ghost', ' data-ms="' + ms + '"')).join('') + '</div>' +
      '<div class="cm-staff"><span>Ban</span>' + BANS.map(([t, ms]) => btn('ban', code, arming === t ? 'Confirm' : t, arming === t ? ' danger' : ' ghost', ' data-ms="' + ms + '" data-label="' + t + '"')).join('') + '</div>';
    el.innerHTML = '<b class="cm-name">' + esc(who.name) + '</b>' +
      '<div class="cm-row">' + (ready ? btn('profile', code, 'Profile') : '') + friend + (ready && rel !== 'blocked' ? btn('message', code, 'Message') : '') + '</div>' +
      '<div class="cm-row">' + safetyButtons(safety, code, (act, c, text, cls) => btn(act, c, text, cls)) + '</div>' + staff;
  };

  const place = (anchor) => {
    const r = anchor.getBoundingClientRect(), m = el.getBoundingClientRect();
    const below = r.bottom + m.height + 12 < innerHeight;
    el.dataset.side = below ? 'bottom' : 'top';
    const x = Math.max(8, Math.min(innerWidth - m.width - 8, r.left));
    el.style.left = x + 'px';
    el.style.top = (below ? r.bottom + 10 : r.top - m.height - 10) + 'px';
    el.style.setProperty('--x', Math.max(12, Math.min(m.width - 12, r.left + r.width / 2 - x)) + 'px');
  };

  const close = () => {
    if (el.hidden) return false;
    el.hidden = true;
    who = arming = null;
    popEsc(close);
    if (chat.isOpen) chat.input.focus({ preventScroll: true });
    return true;
  };

  const open = (code, name, anchor) => {
    if (!code || code === social.code) return;
    who = { code, name };
    arming = null;
    draw();
    el.hidden = false;
    place(anchor);
    pushEsc(close);
    el.querySelector('button:not([disabled])')?.focus({ preventScroll: true });
  };

  chat.onName = open;
  chat.keepOpen = (to) => !!to && el.contains(to);
  chat.beforeClose = close;
  el.addEventListener('focusout', (e) => { if (!el.hidden && !el.contains(e.relatedTarget) && e.relatedTarget !== chat.input) { close(); if (chat.isOpen && !e.relatedTarget) chat.close(); } });
  addEventListener('pointerdown', (e) => { if (!el.hidden && !el.contains(e.target) && !e.target.closest?.('.who')) close(); }, true);
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b || !who) return;
    const { act, code } = b.dataset;
    if (act === 'profile' || act === 'message') {
      close();
      chat.close();
      return act === 'profile' ? profile(code) : message(code);
    }
    if (act === 'smute' || act === 'ban') {
      if (act === 'ban' && arming !== b.dataset.label) {
        arming = b.dataset.label;
        return draw();
      }
      const ms = Number(b.dataset.ms) || null;
      const r = await call('POST', '/admin/bans', { action: act === 'ban' ? 'ban' : 'mute', code, ms }).catch(() => null);
      toast(r?.ok ? (act === 'ban' ? 'Banned ' : 'Muted ') + who.name + (ms ? ' for ' + b.textContent : '') : ADMIN_ERRORS[r?.data?.error] || "Couldn't do that.", 2000);
      return close();
    }
    b.disabled = true;
    if (!(await safetyAct(act, code, { safety, social, toast }))) {
      const err = await social.act(act === 'accept' ? 'accept' : 'add', code);
      if (err) toast(err === 'rate_limited' ? 'Too many requests. Try later.' : "Couldn't send the request", 1800);
    }
    if (act === 'block' || act === 'mute') return close();
    if (who) draw();
  });
  return { close };
}
