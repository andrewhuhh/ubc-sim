// The Messages app: 1:1 conversations with unread counts, and one conversation at a time with a reply box.
import { ICONS } from './icons.js';
import { SOCIAL, cleanMessage } from '../../net/protocol.js';
import { face, paintFaces } from '../face.js';
import { safetyAct } from './safetyacts.js';

const said = (body) => cleanMessage(body) || '';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const ERRORS = { rate_limited: 'Slow down a little.', wait_reply: 'Wait for a reply first.', not_found: "Can't message this player.", not_sent: 'Message not sent', muted: "You're muted.", bad_message: '',
  duplicate: 'Already sent.', too_long: 'Too long for now.', no_links: 'Links unlock soon.', new_dm: 'For now, message players nearby or who messaged you.' };
const NEW_PLAYER = new Set(['too_long', 'no_links', 'new_dm']);
const timeFmt = new Intl.DateTimeFormat('en-CA', { hour: 'numeric', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric' });
const when = (t) => (Date.now() - t < 20 * 3600 * 1000 ? timeFmt.format(t) : dayFmt.format(t));

export function messagesApp({ social, safety, isOpen, toast, tips }) {
  let el = null, list = null, view = null, code = null, messages = [], name = '', loading = 0;
  const drawList = () => {
    view.hidden = true;
    list.hidden = false;
    list.innerHTML = !social.ready ? '<p class="ui-empty">Messages need a connection.</p>' : social.threads.length
      ? '<ul class="ui-group ms-threads">' + social.threads.map((t) => '<li class="ui-row' + (t.unread ? ' unread' : '') + '" data-code="' + esc(t.code) + '">' + face(t.look || social.friends.get(t.code)?.look, t.name) + '<span class="fr-name"><b>' + esc(t.name || 'Player') + '</b><small>' + (t.last.from === social.code ? 'You: ' + esc(said(t.last.body)) : esc(safety.show(said(t.last.body)))) + '</small></span><small class="ms-when">' + when(t.last.at) + '</small></li>').join('') + '</ul>'
      : '<p class="ui-empty">No messages yet.</p>';
    paintFaces(list);
  };
  const drawThread = (scroll) => {
    const log = view.querySelector('.ms-log');
    const who = view.querySelector('.ms-with');
    who.innerHTML = face(social.friends.get(code)?.look || social.threads.find((t) => t.code === code)?.look, name, ' sm') + '<span></span>';
    who.lastChild.textContent = name;
    paintFaces(who);
    view.querySelector('[data-act="report"]').textContent = safety.reported.has(code) ? 'Reported' : 'Report';
    log.innerHTML = messages.map((m) => '<li class="' + (m.from === social.code ? 'me">' + esc(said(m.body)) : 'them">' + esc(safety.show(said(m.body)))) + '</li>').join('') || '<li class="ms-none">Say hi.</li>';
    if (scroll) log.scrollTop = log.scrollHeight;
  };
  const openThread = async (c) => {
    code = c;
    name = social.name(c) || 'Player';
    messages = [];
    list.hidden = true;
    view.hidden = false;
    drawThread(true);
    const mine = ++loading;
    const got = await social.conversation(c);
    if (mine !== loading || code !== c) return;
    messages = got || [];
    drawThread(true);
    social.markRead(c);
    view.querySelector('input').focus();
  };
  const back = () => {
    if (!code) return false;
    code = null;
    drawList();
    return true;
  };
  return {
    id: 'messages',
    name: 'Messages',
    icon: ICONS.messages,
    open: openThread,
    render(root) {
      el = root;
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
        const act = b.dataset.act;
        b.disabled = true;
        await safetyAct(act, code, { safety, social, toast, name });
        b.disabled = false;
        if (act === 'block' && social.relation(code) === 'blocked') back();
      });
      view.querySelector('form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = e.target.elements.body, body = input.value.trim(), to = code;
        if (!body || !to) return;
        input.value = '';
        const r = await social.send(to, body);
        if (r.error) {
          if (!input.value) input.value = body;
          if (ERRORS[r.error] !== '') toast(ERRORS[r.error] || "Couldn't send. Try again.", 1800);
          if (NEW_PLAYER.has(r.error)) tips?.show('newchat');
          return;
        }
        if (code !== to) return;
        messages.push(r.message);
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
    onLeave() {},
    back,
    up: () => (code ? 'Messages' : null),
  };
}
