import { unlockPointer } from '../core/escape.js';
import { bindings as K, keyHtml } from '../core/bindings.js';
import { TOUCH } from '../core/quality.js';
import { store } from '../core/store.js';
import { CHAT, CHAT_GUARD, STAFF, safeText } from './protocol.js';
import { replaced, hasLink, sameKey } from './chatfilter.js';
import { sillyLine } from './silly.js';
import { account, serverNow } from './account.js';

const MAX_LEN = CHAT.max;
const LINES = 40;
const FADE = 8000;
const BURST = CHAT.burst;
const RATE = CHAT.rate;
const MUTE = 60000;
const STRIKES = 3;
const { fresh: FRESH, dup: DUP } = CHAT_GUARD;
const LIMITS = {
  dup: () => 'Already sent',
  slow: (l) => 'Slow mode: wait ' + Math.max(1, Math.ceil((l.wait || FRESH.slow) / 1000)) + ' s',
  long: () => 'New players: ' + FRESH.max + ' characters max',
  link: () => 'Links unlock soon',
};

const $ = (id) => document.getElementById(id);

/** The local player as a notice part. */
export const YOU = { you: 1 };

export function cleanText(v) {
  const s = safeText(String(v ?? ''));
  return Array.from(s).slice(0, MAX_LEN).join('').trim();
}

function bucket(cap, rate) {
  return { cap, rate, n: cap, at: performance.now() };
}

function take(b) {
  const now = performance.now();
  b.n = Math.min(b.cap, b.n + ((now - b.at) / 1000) * b.rate);
  b.at = now;
  if (b.n < 1) return false;
  b.n -= 1;
  return true;
}

function hue(id) {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) % 360;
  return 'hsl(' + h + ', 75%, 74%)';
}

/** What a muted player is told when a line is refused: until is the mute's end in server ms, -1 when permanent. */
function mutedLine(until) {
  const min = Math.ceil((Number(until) - serverNow()) / 60000);
  if (!(until > 0) || !(min > 0)) return "You're muted";
  return "You're muted for " + (min < 120 ? min + ' min' : Math.ceil(min / 60) + ' h');
}

/** The badge a staff name carries in chat and Nearby (STAFF.badge: Dev, Mod or Helper), or null for a player. */
export function staffBadge(role) {
  const text = STAFF.badge[role];
  if (!text) return null;
  const s = document.createElement('span');
  s.className = 'ui-badge gold dev';
  s.textContent = text;
  return s;
}

export class Chat {
  constructor({ net, players, safety, enabled, name, onClose, tips }) {
    this.tips = tips;
    this.said = [];
    this.saidAt = -Infinity;
    this.net = net;
    this.safety = safety;
    this.players = players;
    this.name = name;
    this.onClose = onClose;
    this.root = $('chat');
    this.log = $('chat-log');
    this.input = $('chat-input');
    this.input.maxLength = MAX_LEN;
    this.isOpen = false;
    this.mine = bucket(BURST, RATE);
    this.peers = new Map();
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.isComposing || this.keys?.(e)) return;
      if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.key === 'Enter') {
        e.preventDefault();
        this.submit();
      } else if (e.code === 'Escape') {
        e.preventDefault();
        if (!this.beforeClose?.()) this.close();
      }
    });
    this.input.addEventListener('blur', (e) => { if (!this.keepOpen?.(e.relatedTarget)) this.close(); });
    this.log.addEventListener('pointerdown', (e) => { if (e.target.closest('.who')) e.preventDefault(); });
    this.log.addEventListener('click', (e) => {
      const who = e.target.closest('.who');
      if (who) this.onName?.(who.dataset.code, who.textContent, who);
    });
    net.on('chat', (data, id, peer) => this.receive(data, id, peer));
    net.on('said', (data, id) => { if (id == null) this.said(data); });
    net.on('limit', (data, id) => { if (id == null && data && LIMITS[data.why]) this.limited(data); });
    net.on('muted', (until, id) => { if (id == null) this.system(mutedLine(until)); });
    safety.onMute((code, on) => {
      if (on) for (const li of this.log.querySelectorAll('li[data-code]')) if (li.dataset.code === code) li.remove();
    });
    net.on('leave', (peer) => this.peers.delete(peer.id));
    if (!TOUCH && !store.get('chatcue', 0)) {
      this.cue = document.createElement('p');
      this.cue.id = 'chat-cue';
      this.cue.className = 'ui-hudtext';
      this.root.append(this.cue);
      this.drawCue();
      K.on(() => this.drawCue());
    }
    this.setEnabled(enabled);
  }

  /** The first-time hint under the log: the live chat keys, until chat first opens. */
  drawCue() {
    if (!this.cue) return;
    const keys = K.bound('chat').map((c) => '<kbd class="ui-key xs">' + keyHtml(c) + '</kbd>');
    this.cue.innerHTML = keys.join(' or ') + ' to chat';
    this.cue.hidden = !keys.length;
  }

  setEnabled(on) {
    this.enabled = on;
    this.root.hidden = !on;
    if (!on) {
      this.close();
      this.players.clearBubbles();
    }
  }

  open() {
    if (!this.enabled || this.isOpen) return false;
    this.isOpen = true;
    this.root.classList.add('open');
    if (this.cue) {
      this.cue.remove();
      this.cue = null;
      store.set('chatcue', 1);
    }
    unlockPointer();
    this.input.focus();
    this.log.scrollTop = this.log.scrollHeight;
    return true;
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.classList.remove('open');
    this.input.value = '';
    this.edited?.();
    this.input.blur();
    this.log.scrollTop = this.log.scrollHeight;
    this.onClose?.();
  }

  /**
   * Sends chat lines that start with /name to fn(rest) instead of the room. A string fn returns is shown as an error and
   * chat stays open on the line; anything else closes chat.
   */
  command(name, fn) {
    (this.commands ||= new Map()).set(name, fn);
  }

  /** A line starting with / is a command and never reaches the room, known or not. */
  run(text) {
    const [, name, rest] = /^\/(\S*)\s*([^]*)$/.exec(text);
    const fn = this.commands?.get(name.toLowerCase());
    if (!fn) return this.system(name ? 'Unknown command /' + name + ' · /help' : 'Type a command · /help');
    if (!take(this.mine)) return this.system('Slow down a little, one message a second');
    const out = fn(rest.trim());
    if (typeof out === 'string') return this.system(out);
    this.close();
  }

  submit() {
    const text = cleanText(this.input.value);
    if (!text) return this.close();
    if (text.startsWith('/')) return this.run(text);
    if (!take(this.mine)) {
      this.system('Slow down a little, one message a second');
      return;
    }
    const held = this.check(text);
    if (held) return this.limited(held);
    this.said = [...this.said.filter((s) => performance.now() - s.at < DUP.ms), { key: sameKey(text), at: performance.now() }].slice(-DUP.lines);
    this.saidAt = performance.now();
    if (!replaced(text)) {
      this.net.send('chat', text);
      this.lastSelf = this.add(this.name(), text, 'self');
      this.players.say(null, text);
    } else if (this.net.kind === 'relay') {
      this.net.send('chat', text);
      this.awaiting = (this.awaiting || 0) + 1;
    } else {
      const line = (this.silly = sillyLine(this.silly));
      this.net.send('chat', line);
      this.add(this.name(), line, 'self');
      this.players.say(null, line);
    }
    this.close();
  }

  /**
   * The server replaced your last line (a slur or harassment, server/region.js chat) with a generated one: it shows as
   * your line, or replaces the one already shown when the client didn't expect it (an insult aimed at a player's name).
   */
  said(data) {
    const line = cleanText(data);
    if (!line) return;
    if (this.awaiting > 0) {
      this.awaiting--;
      this.add(this.name(), line, 'self');
    } else if (this.lastSelf?.lastChild) this.lastSelf.lastChild.textContent = line;
    else return;
    this.players.say(null, line);
  }

  /** The region's limits on a room line (server/region.js limit), checked before sending so a dropped line never shows as sent. */
  check(text) {
    const now = performance.now(), key = sameKey(text);
    if (key && this.said.some((s) => s.key === key && now - s.at < DUP.ms)) return { why: 'dup' };
    if (!(account.chatOpenAt > serverNow())) return null;
    if (now - this.saidAt < FRESH.slow) return { why: 'slow', wait: FRESH.slow - (now - this.saidAt) };
    if ([...text].length > FRESH.max) return { why: 'long' };
    if (hasLink(text)) return { why: 'link' };
    return null;
  }

  /** A held-back line: one short system line, and the first time a new-player limit is met, the tip that explains them. */
  limited(l) {
    this.system(LIMITS[l.why](l));
    if (l.why !== 'dup') this.tips?.show('newchat');
  }

  receive(data, id, peer) {
    if (!this.enabled || typeof data !== 'string') return;
    const text = cleanText(data);
    if (!text) return;
    const code = peer?.code || null;
    if (this.safety.isMuted(code)) return;
    const now = performance.now();
    let p = this.peers.get(id);
    if (!p) this.peers.set(id, (p = { bucket: bucket(BURST + 1, RATE * 1.25), strikes: 0, strikeAt: 0, muted: 0 }));
    if (now < p.muted) return;
    if (!take(p.bucket)) {
      if (now - p.strikeAt > 10000) p.strikes = 0;
      p.strikeAt = now;
      if (++p.strikes >= STRIKES) {
        p.strikes = 0;
        p.muted = now + MUTE;
        this.system('Muted ' + peer.name + ' for a minute for spamming');
      }
      return;
    }
    this.safety.hear(code, text);
    const shown = this.safety.show(text);
    this.add(peer.name, shown, 'peer', id, code);
    this.players.say(id, shown);
  }

  /** A moderation notice from the server (server/autoban.js), for this player alone. */
  moderation(n) {
    if (n?.k === 'warn') this.system('Warning: keep chat respectful or you will be muted');
  }

  system(text) {
    if (this.enabled) this.add(null, cleanText(text), 'system');
  }

  /**
   * One line. A peer's name (with its friend code) is a .who that onName(code, name, el) opens a menu from; a staff
   * account (account.roles, from the server) gets its role's badge, and so do your own lines when you are staff.
   */
  add(name, text, kind, id, code) {
    const li = document.createElement('li');
    li.className = kind;
    if (code) li.dataset.code = code;
    if (name) {
      const b = document.createElement('b');
      b.textContent = name;
      if (id) b.style.color = hue(id);
      if (code && kind === 'peer') {
        b.className = 'who';
        b.dataset.code = code;
      }
      li.append(b);
      const badge = staffBadge(kind === 'self' ? account.role : code ? account.roles.get(code) : null);
      if (badge) li.append(' ', badge);
      li.append(' ');
    }
    li.append(text);
    this.push(li);
    return li;
  }

  /** A system-style line (class `kind`) whose parts are text, { friend: name } (bold in the friend colour), YOU (the local player: "You", or "you" mid-line) or { text, color } (bold in that colour). */
  notice(parts, kind = 'system') {
    if (!this.enabled) return;
    const li = document.createElement('li');
    li.className = kind;
    for (const p of parts) {
      if (typeof p === 'string') li.append(p);
      else {
        const b = document.createElement('b');
        if (p.friend) {
          b.className = 'friend';
          b.textContent = p.friend;
        } else if (p.you) {
          b.className = 'you';
          b.textContent = li.childNodes.length ? 'you' : 'You';
        } else {
          b.textContent = p.text;
          b.style.color = p.color;
        }
        li.append(b);
      }
    }
    this.push(li);
  }

  push(li) {
    this.log.append(li);
    while (this.log.children.length > LINES) this.log.firstChild.remove();
    setTimeout(() => li.classList.add('old'), FADE);
    this.log.scrollTop = this.log.scrollHeight;
  }
}
