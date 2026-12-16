// The Messages app: 1:1 conversations with unread counts, and one conversation at a time with a reply box.
import { ICONS } from './icons.js';
import { SOCIAL, cleanMessage } from '../../net/protocol.js';
import { face, paintFaces } from '../face.js';
import { safetyAct } from './safetyacts.js';
import { DM_ERRORS, NEW_PLAYER } from './socialerrors.js';
import { socialKeys } from './socialkeys.js';
import { setPhoneShortcut } from './shortcuts.js';
import { armedButton } from '../kit/arm.js';

const said = (body) => cleanMessage(body) || '';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const timeFmt = new Intl.DateTimeFormat('en-CA', { hour: 'numeric', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' });
const when = (t) => (Date.now() - t < 20 * 3600 * 1000 ? timeFmt.format(t) : dayFmt.format(t));

export function messagesApp({ social, safety, isOpen, toast, tips }) {
  const keys = socialKeys();
  let el = null, list = null, view = null, code = null, messages = [], name = '', loading = 0;
  const drawList = () => {
    view.hidden = true;
    list.hidden = false;
    list.innerHTML = !social.ready ? '<p class="ui-empty">Messages need a connection.</p>' : social.threads.length
      ? '<ul class="ui-group ms-threads">' + social.threads.map((t) => '<li class="ui-row' + (t.unread ? ' unread' : '') + '" data-code="' + esc(t.code) + '">' + face(t.look || social.friends.get(t.code)?.look, t.name) + '<span class="fr-name"><b>' + esc(t.name || 'Player') + '</b><small>' + (t.last.from === social.code ? 'You: ' + esc(said(t.last.body)) : esc(safety.show(said(t.last.body)))) + '</small></span><small class="ms-when">' + when(t.last.at) + '</small></li>').join('') + '</ul>'
      : '<p class="ui-empty">No messages yet.</p>';
    paintFaces(list);
    keys.draw(list);
  };
  const drawThread = (scroll) => {
    const log = view.querySelector('.ms-log');
    const who = view.querySelector('.ms-with');
    who.innerHTML = face(social.friends.get(code)?.look || social.threads.find((t) => t.code === code)?.look, name, ' sm') + '<span></span>';
    who.lastChild.textContent = name;
    paintFaces(who);
    view.querySelector('[data-act="report"]').textContent = safety.reported.has(code) ? 'Reported' : 'Report';
    log.innerHTML = messages.map((m) => '<li class="' + (m.from === social.code ? 'me">' + esc(said(m.body)) : 'them">' + esc(safety.show(said(m.body)))) + '</li>').join('') || '<li class="ms-none">Say hi.</li>';
    if (!scroll) return;
    log.scrollTop = log.scrollHeight;
    log.lastElementChild?.scrollIntoView({ block: 'nearest' });
  };
  const openThread = async (c) => {
    keys.reset();
    code = c;
    name = social.name(c) || 'Player';
    messages = [];
    list.hidden = true;
    view.hidden = false;
    view.querySelector('.ms-head').dataset.code = c;
    const input = view.querySelector('input');
    if (input.dataset.to !== c) input.value = '';
    input.dataset.to = c;
    for (const b of view.querySelectorAll('[data-act]')) b.dataset.code = c;
    drawThread(true);
    keys.draw(view);
    if (safety.reported.has(c)) setPhoneShortcut(view.querySelector('[data-act="report"]'));
    const focus = document.activeElement;
    const mine = ++loading;
    const got = await social.conversation(c);
    if (mine !== loading || code !== c || !isOpen()) return;
    messages = got || [];
    drawThread(true);
    social.markRead(c);
    if (document.activeElement === focus && !armedButton()) input.focus();
  };
  const back = () => {
    if (!code) return false;
    keys.reset('thread:' + code);
    loading++;
    code = null;
    drawList();
    return true;
  };
  return {
    id: 'messages',
    name: 'Messages',
    icon: ICONS.messages,
    ...keys.routes,
    open: openThread,
    render(root) {
      el = root;
      keys.mount(root);
      el.innerHTML = '<div class="ms-list"></div><div class="ms-thread" hidden><div class="ms-head"><b class="ms-with"></b><span class="fr-acts"><button type="button" class="ui-btn sm ghost" data-act="report">Report</button><button type="button" class="ui-btn sm ghost" data-act="block">Block</button></span></div><ul class="ms-log"></ul>' +
        '<form class="ms-form"><input class="ui-input" name="body" maxlength="' + SOCIAL.messageMax + '" placeholder="Message" autocomplete="off" aria-label="Message"><button class="ui-btn sm" type="submit">Send</button></form></div>';
      list = el.querySelector('.ms-list');
      view = el.querySelector('.ms-thread');
      list.addEventListener('click', (e) => {
        const row = e.target.closest('[data-code]');
        if (row) openThread(row.dataset.code);
      });
      view.querySelector('.ms-head').addEventListener('click', async (e) => {
        const b = e.target.closest('button[data-act]');
        if (!b || !code) return;
        const act = b.dataset.act, target = code;
        b.disabled = true;
        await safetyAct(act, target, { safety, social, toast, name });
        b.disabled = false;
        if (code !== target) return;
        if (act === 'report' && safety.reported.has(code)) {
          b.textContent = 'Reported';
          setPhoneShortcut(b);
        }
        if (act === 'block' && social.relation(code) === 'blocked') back();
      });
      view.querySelector('form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = e.target.elements.body, body = input.value.trim(), to = code;
        if (!body || !to) return;
        input.value = '';
        const r = await social.send(to, body);
        if (r.error) {
          if (input.dataset.to === to && !input.value) input.value = body;
          if (DM_ERRORS[r.error] !== '') toast(DM_ERRORS[r.error] || "Couldn't send. Try again.", 1800);
          if (NEW_PLAYER.has(r.error)) tips?.show('newchat', input.closest('.ph-device'));
        }
      });
      social.listen('sent', (m) => {
        if (m.to !== code || messages.some((x) => x.id === m.id)) return;
        messages.push(m);
        drawThread(true);
      });
      social.listen('message', (m) => {
        if (m.from !== code || !isOpen()) return;
        messages.push(m);
        drawThread(true);
        social.markRead(code);
      });
      social.listen('threads', () => { if (!el.hidden && !code) drawList(); });
    },
    viewing: (c) => isOpen() && code === c,
    onOpen(topic) {
      if (topic) return openThread(topic);
      if (code) {
        social.markRead(code);
        return openThread(code);
      }
      drawList();
    },
    onLeave() {
      loading++;
      keys.reset();
    },
    back,
    up: () => (code ? 'Messages' : null),
  };
}
