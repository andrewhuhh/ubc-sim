// Party HUD and glue: the compact roster under the wallet (names, leader, who is in the call and talking), party
// chat lines in the chat feed (/p sends one), joins and leaves, invites on the phone, and the server's notes as toasts.
import { icon } from './kit/icons.js';
import { cleanText } from '../net/chat.js';
import { replaced } from '../net/chatfilter.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const TALK_EVERY = 250;
const NOTES = {
  busy: (n) => n + ' is in another party',
  full: () => 'Party is full',
  gone: () => 'That invite has expired',
  declined: (n) => n + ' declined',
  kicked: () => 'You were removed from the party',
};

export class PartyHud {
  /** ctx: { party, call, chat, safety, toast, notify, tips, root, me: () => code, talking: (code) => bool, open: () => void } */
  constructor(ctx) {
    this.ctx = ctx;
    this.html = '';
    this.timer = 0;
    this.names = new Map();
    const { party, chat, root } = ctx;
    root.addEventListener('click', () => ctx.open());
    party.listen('change', (was) => this.changed(was));
    party.listen('invite', (code, name) => {
      ctx.notify({ icon: 'party-popper', from: name, text: 'Party invite', open: ['party'] });
      ctx.toast(name + ' invited you to a party', 2400);
    });
    party.listen('note', (why, code) => {
      if (why === 'muted') return chat.system("You're muted");
      if (why === 'sent') return ctx.toast('Invite sent', 1400);
      const name = this.names.get(code) || party.peerOf(code)?.name || 'They';
      if (NOTES[why]) ctx.toast(NOTES[why](name), 2000);
    });
    party.listen('say', (code, name, text) => {
      if (ctx.safety.isMuted(code)) return;
      const clean = cleanText(text);
      if (!clean) return;
      ctx.safety.hear(code, clean);
      this.line(name, ctx.safety.show(clean));
    });
    chat.command('p', (text) => {
      if (!party.id) {
        chat.system('You are not in a party');
        return true;
      }
      if (party.say(text) && !replaced(text)) this.line(chat.name(), text, true);
      return true;
    });
  }

  line(name, text, self) {
    this.ctx.chat.notice([{ text: 'Party', color: 'var(--ui-party)' }, ' ', { text: name, color: self ? 'var(--ui-gold)' : 'var(--ui-text-strong)' }, ' ' + text], 'party');
  }

  changed(was) {
    const { party, chat, tips } = this.ctx;
    const mine = this.ctx.me();
    const prev = this.names;
    this.names = new Map(party.members.map((m) => [m.code, m.name]));
    if (party.id && party.id === was) {
      for (const [code, name] of this.names) if (!prev.has(code) && code !== mine) chat.notice([{ text: name, color: 'var(--ui-party)' }, ' joined the party'], 'roster');
      for (const [code, name] of prev) if (!this.names.has(code) && code !== mine) chat.notice([{ text: name, color: 'var(--ui-party)' }, ' left the party'], 'roster');
    } else if (party.id) {
      chat.notice(['You joined a party'], 'roster');
      tips?.show('party');
    } else if (was) chat.notice(['You left the party'], 'roster');
    this.draw();
    clearInterval(this.timer);
    if (party.id) this.timer = setInterval(() => this.draw(), TALK_EVERY);
  }

  draw() {
    const { party, root, talking } = this.ctx;
    const mine = this.ctx.me(), { call } = this.ctx;
    const links = call.on ? party.members.filter((m) => m.code !== mine && party.call.has(m.code)).map((m) => call.linkState(m.code)) : [];
    const cut = (code) => (code === mine ? links.length > 0 && !links.includes('live') : party.call.has(mine) && call.linkState(code) !== null && call.linkState(code) !== 'live');
    const next = !party.id ? '' : party.members.map((m) =>
      '<p class="pt-row' + (m.on ? '' : ' off') + (m.code === mine ? ' me' : '') + (m.on && talking(m.code) ? ' talk' : '') + '"><i class="pt-dot"></i><span>' + esc(m.name) + '</span>' + (m.code === party.lead ? icon('crown', 'sm') : '') + (party.call.has(m.code) ? icon(m.code === mine && call.muted ? 'mic-off' : 'mic', 'sm pt-mic' + (cut(m.code) ? ' pt-wait' : '')) : '') + '</p>').join('');
    root.hidden = !next;
    if (next === this.html) return;
    root.innerHTML = this.html = next;
  }
}
