// Party HUD and glue: the compact roster under the wallet (names, leader, who is in the call and talking, and Share
// invite link while the party is just you, which shares a link instead of opening the app), party chat lines in the chat feed (/p
// sends one), joins and leaves (the leader's "<name> joined your party" and a joiner's "You joined <lead>'s party" in every
// channel, the rest in Party), invites on the phone, and the server's notes as toasts.
import { icon } from './kit/icons.js';
import { cleanText } from '../net/chat.js';
import { ACTIONS, bindings as K, keyName } from '../core/bindings.js';
import { ownsEsc, WORLD_ESC } from '../core/escape.js';
import { TOUCH } from '../core/quality.js';
import { canShortcut } from './kit/shortcut.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const TALK_EVERY = 250;
const OPEN = 'BracketRight';
const NOTES = {
  busy: (n) => n + ' is in another party',
  full: () => 'Party is full',
  gone: () => 'That invite has expired',
  declined: (n) => n + ' declined',
  kicked: () => 'You were removed from the party',
};

export class PartyHud {
  /** ctx: { party, call, chat, safety, toast, invite: (code, name) (a fresh invite to answer), tips, root, me: () => code, talking: (code) => bool, open: () => void, share?: () => void (Share invite link), warm?: () => void } */
  constructor(ctx) {
    this.ctx = ctx;
    this.html = '';
    this.timer = 0;
    this.names = new Map();
    const { party, chat, root } = ctx;
    root.addEventListener('click', (e) => (ctx.share && e.target.closest('.pt-inv') ? ctx.share() : ctx.open()));
    party.listen('change', (was) => this.changed(was));
    party.listen('invite', (code, name) => ctx.invite(code, name));
    party.listen('note', (why, code) => {
      if (why === 'muted') return chat.system("You're muted");
      if (why === 'sent') return ctx.toast('Invite sent', 1400);
      const name = this.names.get(code) || party.peerOf(code)?.name || 'They';
      if (NOTES[why]) ctx.toast(NOTES[why](name), 2000);
    });
    party.listen('say', (code, name, text, named, level) => {
      if (ctx.safety.isMuted(code)) return;
      const clean = cleanText(text);
      if (!clean) return;
      ctx.safety.hear(code, clean);
      chat.partyLine(name, ctx.safety.show(clean), code, false, named, level);
    });
    chat.party = { has: () => !!party.id, open: () => ctx.open() };
    chat.command('p', (text) => {
      if (!text) return '/p <text>';
      if (!party.id) {
        chat.system('You are not in a party');
        return true;
      }
      chat.send(text, 'party');
      return true;
    });
  }

  available() {
    return !TOUCH && !!this.ctx.party.id && this.ctx.free?.() && document.hasFocus() && document.activeElement === document.body
      && ownsEsc(WORLD_ESC) && K.live('weapon1') && !ACTIONS.some(({ id }) => K.is(OPEN, id));
  }

  syncShortcut() {
    if (!this.hint) return;
    const on = this.available();
    if (this.hint.hidden === on) this.hint.hidden = !on;
  }

  onKey(e) {
    if (e.code !== OPEN || !this.available() || !canShortcut(e, this.ctx.root, WORLD_ESC)) return false;
    this.ctx.open();
    return true;
  }

  changed(was) {
    const { party, chat, tips } = this.ctx;
    const mine = this.ctx.me();
    const prev = this.names;
    this.names = new Map(party.members.map((m) => [m.code, m.name]));
    const tag = (name) => ({ text: name, color: 'var(--ui-party)' });
    const yours = (code) => party.leading && !this.ctx.safety.isMuted(code);
    if (party.id && party.id === was) {
      for (const [code, name] of this.names) {
        if (prev.has(code) || code === mine) continue;
        if (yours(code)) chat.notice([tag(name), ' joined your party'], 'roster personal', 'all');
        else chat.notice([tag(name), ' joined the party'], 'roster', 'party');
      }
      for (const [code, name] of prev) if (!this.names.has(code) && code !== mine) chat.notice([tag(name), ' left the party'], 'roster', 'party');
    } else if (party.id) {
      const others = party.members.filter((m) => m.code !== mine), lead = !party.leading && party.name(party.lead);
      if (others.length === 1 && yours(others[0].code)) chat.notice([tag(others[0].name), ' joined your party'], 'roster personal', 'all');
      else chat.notice(lead ? ['You joined ', tag(lead), "'s party"] : ['You joined a party'], 'roster personal', 'all');
      tips?.show('party');
    } else if (was) chat.notice(['You left the party'], 'roster personal', 'all');
    chat.drawTabs();
    this.draw();
    clearInterval(this.timer);
    if (party.id) {
      this.timer = setInterval(() => this.draw(), TALK_EVERY);
      this.ctx.warm?.();
    }
  }

  draw() {
    const { party, root, talking } = this.ctx;
    const mine = this.ctx.me(), { call } = this.ctx;
    const links = call.on ? party.members.filter((m) => m.code !== mine && party.call.has(m.code)).map((m) => call.linkState(m.code)) : [];
    const cut = (code) => (code === mine ? links.length > 0 && !links.includes('live') : party.call.has(mine) && call.linkState(code) !== null && call.linkState(code) !== 'live');
    const next = !party.id ? '' : party.members.map((m) =>
      '<p class="pt-row' + (m.on ? '' : ' off') + (m.code === mine ? ' me' : '') + (m.on && talking(m.code) ? ' talk' : '') + '"><i class="pt-dot"></i><span>' + esc(m.name) + '</span>' + (m.code === party.lead ? icon('crown', 'sm') : '') + (party.call.has(m.code) ? icon(m.code === mine && call.muted ? 'mic-off' : 'mic', 'sm pt-mic' + (cut(m.code) ? ' pt-wait' : '')) : '') + '</p>').join('') + (this.ctx.share && party.size === 1 ? '<p class="pt-row pt-inv" role="button">' + icon('plus', 'sm') + '<span>Share invite link</span></p>' : '');
    root.hidden = !next;
    if (next === this.html) return;
    root.innerHTML = this.html = next;
    this.hint = null;
    if (next && !TOUCH && this.ctx.free) {
      this.hint = document.createElement('kbd');
      this.hint.className = 'ui-key sm';
      this.hint.textContent = keyName(OPEN);
      this.hint.hidden = true;
      root.firstElementChild.prepend(this.hint);
    }
  }
}
