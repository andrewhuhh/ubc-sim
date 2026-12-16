// The menu a player's name in room chat opens (net/chat.js onName): the same actions as Nearby and their profile,
// through the same code (safetyButtons/safetyAct, social.act, the profile and message apps). Staff get
// the moderation section their role allows instead, under the everyday row, for players ranked below them
// (phone/modacts.js; focus never lands on a button that arms, and with a keyboard lands in a confirm's reason field). Report turns the
// menu into the report picker (phone/reportpick.js) until Send or Cancel. Chat stays open and focused while it is up; Esc closes the menu
// first, then chat. A press inside it never moves focus (Safari and Firefox don't focus a clicked button, so chat would
// close and the game relock the pointer under the click), and Profile and Message open the phone before chat closes, so
// closing chat doesn't relock the pointer and shut the phone again.
import { ownsEsc, pushEsc, popEsc } from '../core/escape.js';
import { actionKeys, chatHit } from './chatactions.js';
import { safetyButtons, safetyAct } from './phone/safetyacts.js';
import { reportForm, pickReason, readReport } from './phone/reportpick.js';
import { modActs } from './phone/modacts.js';
import { TOUCH } from '../core/quality.js';
import { nameBadges } from './badges.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/chatmenu.css', document.baseURI).href;
document.head.append(styles);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const btn = (act, code, text, cls = '', extra = '') => '<button type="button" class="ui-btn sm' + cls + '" data-act="' + act + '" data-code="' + esc(code) + '"' + extra + '>' + text + '</button>';

export function chatMenu({ chat, social, safety, toast, profile, message }) {
  const el = document.createElement('div');
  el.className = 'ui-pop chat-menu';
  el.setAttribute('role', 'menu');
  el.hidden = true;
  document.body.append(el);
  let who = null, pressed = 0, anchor = null, reporting = false, drawing = false;
  const pending = new Set();
  const mod = modActs({ toast });
  const focusFirst = () => ((!TOUCH && el.querySelector('.ui-confirm input')) || el.querySelector('button:not([disabled]):not([data-arm])'))?.focus({ preventScroll: true });

  const draw = () => {
    const code = who.code, rel = social.relation(code), ready = social.ready;
    if (reporting) {
      el.innerHTML = '<b class="cm-name"></b>' + reportForm() + '<div class="cm-row">' + btn('rcancel', code, 'Cancel', ' ghost') + btn('rsend', code, 'Send', ' primary') + '</div>';
      el.firstChild.textContent = 'Report ' + who.name;
      return;
    }
    const friend = !ready || rel === 'friend' || rel === 'blocked' ? ''
      : rel === 'outgoing' ? btn('add', code, 'Requested', '', ' disabled')
      : btn(rel === 'incoming' ? 'accept' : 'add', code, rel === 'incoming' ? 'Accept' : 'Add friend', '', pending.has(code) ? ' disabled' : '');
    const badges = nameBadges(code);
    el.innerHTML = '<b class="cm-name">' + esc(who.name) + '</b>' + (badges ? '<div class="cm-row cm-badges">' + badges + '</div>' : '') +
      '<div class="cm-row cm-actions">' + (ready ? btn('profile', code, 'Profile') : '') + friend + (ready && rel !== 'blocked' ? btn('message', code, 'Message') : '') + '</div>' +
      (ready && !TOUCH ? '<div class="ui-legend">' + actionKeys + '<span><kbd>Enter</kbd>Choose</span></div>' : '') +
      (mod.can(code) ? mod.buttons(code, btn, { name: who.name }) : '<div class="cm-row">' + safetyButtons(safety, code, (act, c, text, cls) => btn(act, c, text, cls)) + '</div>');
  };

  const place = () => {
    if (!anchor?.isConnected) return;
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
    who = null;
    reporting = false;
    mod.reset();
    popEsc(close);
    if (chat.isOpen) chat.input.focus({ preventScroll: true });
    return true;
  };

  const open = (code, name, at) => {
    if (!code || code === social.code) return;
    who = { code, name, scope: chat.scope };
    anchor = at;
    reporting = false;
    mod.reset();
    draw();
    el.hidden = false;
    pushEsc(close);
    focusFirst();
    place();
  };

  chat.onName = open;
  chat.keepOpen = (to) => (!!to && el.contains(to)) || (!el.hidden && performance.now() - pressed < 500);
  chat.beforeClose = close;
  el.addEventListener('focusout', (e) => { if (!drawing && !el.hidden && e.target.isConnected && performance.now() - pressed > 500 && !el.contains(e.relatedTarget) && e.relatedTarget !== chat.input) { close(); if (chat.isOpen && !e.relatedTarget) chat.close(); } });
  addEventListener('pointerdown', (e) => { if (!el.hidden && !el.contains(e.target) && !e.target.closest?.('.who')) close(); }, true);
  const press = (e) => {
    pressed = performance.now();
    if (e.target.closest('button')) e.preventDefault();
  };
  el.addEventListener('pointerdown', press);
  el.addEventListener('mousedown', press);
  const redraw = () => {
    drawing = true;
    draw();
    drawing = false;
    place();
    if (ownsEsc(close)) focusFirst();
  };
  chat.menuKey = (e) => {
    const b = e.target;
    if (el.hidden || !b.matches?.('button') || !el.contains(b)) return false;
    const enter = e.key === 'Enter';
    if (enter && (e.repeat || e.isComposing || e.keyCode === 229)) e.preventDefault();
    if (!ownsEsc(close)) {
      if (b.closest('.cm-actions') && (enter || e.code === 'Space')) {
        e.preventDefault();
        return true;
      }
      return false;
    }
    if (TOUCH || !b.closest('.cm-actions')) return true;
    const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if ((!dir && !enter && e.code !== 'Space') || e.defaultPrevented) return true;
    if (e.isComposing || e.keyCode === 229 || e.touch || e.repeat || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey ||
        !document.hasFocus() || document.activeElement !== b || !chatHit(b)) {
      e.preventDefault();
      return true;
    }
    const { code, act } = b.dataset, rel = social.relation(code);
    if (!chat.enabled || who?.scope !== chat.scope || !chat.log.contains(anchor) || anchor.dataset.code !== code || who?.code !== code || !social.ready ||
        !['profile', 'message', 'add', 'accept'].includes(act) ||
        (act === 'add' && rel) || (act === 'accept' && rel !== 'incoming') || (act === 'message' && rel === 'blocked')) {
      e.preventDefault();
      close();
      return true;
    }
    if (dir) {
      e.preventDefault();
      const items = [...el.querySelectorAll('.cm-actions button:enabled')].filter(chatHit);
      items[(items.indexOf(b) + dir + items.length) % items.length]?.focus({ preventScroll: true });
    }
    return true;
  };
  el.addEventListener('keydown', (e) => {
    if (chat.menuKey(e)) return e.stopPropagation();
    if (e.key === 'Enter' && !e.defaultPrevented && !e.repeat && !e.isComposing && e.keyCode !== 229 && ownsEsc(close) && e.target.matches('.rp-note')) el.querySelector('[data-act="rsend"]')?.click();
  });
  el.addEventListener('click', async (e) => {
    const r = e.target.closest('[data-reason]');
    if (r) return pickReason(el, r);
    const b = e.target.closest('button[data-act]');
    if (!b || !who) return;
    const { act, code } = b.dataset;
    if ((act === 'report' && !safety.reported.has(code)) || act === 'rcancel') {
      reporting = act === 'report';
      return redraw();
    }
    if (act === 'rsend') {
      const why = readReport(el);
      if (!why) return;
      b.disabled = true;
      await safetyAct('report', code, { safety, social, toast, pick: async () => why });
      if (!who) return;
      reporting = false;
      return redraw();
    }
    if (act === 'profile' || act === 'message') {
      close();
      if (act === 'profile') profile(code);
      else message(code);
      return chat.close();
    }
    const done = mod.can(code) ? await mod.act(act, code, Number(b.dataset.ms) || 0, who.name, null, b) : null;
    if (done === 'done') return close();
    if (done) return redraw();
    const friend = act === 'add' || act === 'accept';
    if (friend) {
      if (pending.has(code)) return;
      pending.add(code);
      if (b === document.activeElement) focusFirst();
    }
    b.disabled = true;
    if (!(await safetyAct(act, code, { safety, social, toast }))) {
      const err = await social.act(act === 'accept' ? 'accept' : 'add', code);
      pending.delete(code);
      if (err) toast(err === 'rate_limited' ? 'Too many requests. Try later.' : "Couldn't send the request", 1800);
    }
    if (act === 'block' || act === 'mute') return close();
    if (who?.code === code && !reporting) redraw();
  });
  return { close };
}
