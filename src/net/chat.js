import { unlockPointer } from '../core/escape.js';
import { bindings as K, keyHtml } from '../core/bindings.js';
import { TOUCH } from '../core/quality.js';
import { store } from '../core/store.js';
import { chatTab, stepScope, CHAT_TABS } from '../core/chatkey.js';
import { CHAT, CHAT_GUARD, STAFF, safeText } from './protocol.js';
import { replaced, hasLink, sameKey } from './chatfilter.js';
import { sillyLine } from './silly.js';
import { account, serverNow } from './account.js';
import { ZONES as FIGHT_ZONES, callParts } from '../activities/ballfight/fightdata.js';

const MAX_LEN = CHAT.max;
const LINES = 120;
/** How near the newest line (px) the open log counts as pinned to it, so new lines keep it scrolled down. */
const PIN_SLACK = 8;
const SCOPES = CHAT_TABS;
const LABEL = { local: 'Nearby', party: 'Party', global: 'Global' };
const HINT = { local: 'Within ' + CHAT.local + ' m', party: 'Your party', global: 'Everyone online' };
/** The placeholder's nudge to the command list; alone on touch, where the input is too narrow for the channel hint too. */
const COMMANDS = '/ for commands';
const FADE = 8000;
/** How much shorter (px) the visual viewport is with the soft keyboard up. */
const KEYBOARD = 120;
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
  party: () => 'Not in a party',
  global: (l) => (l.wait ? 'Global: wait ' + Math.max(1, Math.ceil(l.wait / 1000)) + ' s' : 'Global opens after your first few minutes'),
};
/** The new-player limits, which bring up the tip that explains them. */
const FRESH_WHY = new Set(['slow', 'long', 'link']);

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

/** Refills a { left, at } bucket of `burst` gaining one per `ms` and answers whether it holds a whole token. */
function peek(b, burst, ms) {
  const now = performance.now();
  b.left = Math.min(burst, b.left + (now - b.at) / ms);
  b.at = now;
  return b.left >= 1;
}

function spend(b, burst, ms) {
  if (peek(b, burst, ms)) b.left -= 1;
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
    this.recent = [];
    this.saidAt = -Infinity;
    this.scope = SCOPES.includes(store.get('chatscope')) ? store.get('chatscope') : 'global';
    this.unread = { local: 0, party: 0, global: 0 };
    this.globalBucket = { left: CHAT.global.burst, at: performance.now() };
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
    this.buildTabs();
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      const tab = chatTab(e, { value: this.input.value, completing: !!this.completing?.() });
      if (tab && tab !== 'complete') {
        e.preventDefault();
        this.setScope(stepScope(SCOPES, this.scope, tab, this.inParty()));
      } else if (this.keys?.(e)) {
        return;
      } else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.key === 'Enter') {
        e.preventDefault();
        this.submit();
      } else if (e.code === 'Escape') {
        e.preventDefault();
        if (!this.beforeClose?.()) this.close();
      }
    });
    this.input.addEventListener('blur', (e) => { if (!this.keepOpen?.(e.relatedTarget)) this.close(); });
    this.log.addEventListener('pointerdown', (e) => { if (e.target.closest('.who, [data-go]') || (e.pointerType === 'touch' && this.isOpen)) e.preventDefault(); });
    this.pinned = true;
    this.log.addEventListener('scroll', () => { if (this.isOpen) this.pinned = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < PIN_SLACK; });
    if (TOUCH) {
      for (const t of [window.visualViewport, window].filter(Boolean)) t.addEventListener('resize', () => { this.fit(); this.keyboardGone(); });
      document.addEventListener('pointerdown', (e) => {
        if (this.isOpen && !this.root.contains(e.target) && !e.target.closest('[data-act="chat"]') && !this.keepOpen?.(e.target)) this.close();
      }, true);
    }
    this.log.addEventListener('click', (e) => {
      const who = e.target.closest('.who');
      if (who) this.onName?.(who.dataset.code, who.textContent, who);
      const go = e.target.closest('[data-go]');
      const zone = go && FIGHT_ZONES[go.dataset.v];
      if (go) this.onGo?.(go.dataset.go, go.dataset.go === 'at' ? zone && { name: zone.name, x: zone.x, z: zone.z } : go.dataset.v);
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

  /**
   * The channel tabs between the log and the input (shown while chat is open) and the unread chips under the log
   * (while it is closed): a kit segmented control (.ui-seg). A press on a tab keeps the input focused, so chat stays
   * open. The Tab key hint shows only while the input has focus, the only time Tab steps the channel.
   */
  buildTabs() {
    this.tabs = document.createElement('div');
    this.tabs.id = 'chat-tabs';
    this.tabs.innerHTML = '<div class="ui-seg chat-seg" role="tablist">' + SCOPES.map((sc) => '<button type="button" role="tab" class="chat-tab" data-scope="' + sc + '">' + LABEL[sc] + '<span class="chat-n" hidden></span></button>').join('') + '</div>'
      + (TOUCH ? '<button type="button" class="ui-btn icon chat-x" aria-label="Close chat">\u00d7</button>' : '<kbd class="ui-key xs chat-tabkey">Tab</kbd>');
    const typing = () => this.root.classList.toggle('typing', document.activeElement === this.input);
    this.input.addEventListener('focus', typing);
    this.input.addEventListener('blur', typing);
    this.tabs.addEventListener('pointerdown', (e) => e.preventDefault());
    this.tabs.addEventListener('click', (e) => {
      if (e.target.closest('.chat-x')) return this.close();
      const b = e.target.closest('.chat-tab');
      if (b) this.setScope(b.dataset.scope);
    });
    this.noParty = document.createElement('div');
    this.noParty.id = 'chat-noparty';
    this.noParty.innerHTML = '<span>Not in a party</span><button type="button" class="ui-btn sm">Party app</button>';
    this.noParty.addEventListener('pointerdown', (e) => e.preventDefault());
    this.noParty.querySelector('button').addEventListener('click', () => {
      this.close();
      this.party?.open();
    });
    this.chips = document.createElement('p');
    this.chips.id = 'chat-unread';
    this.log.after(this.chips, this.tabs, this.noParty);
    this.drawTabs();
  }

  /** Whether the Party channel can be picked: you are in a party (PartyHud sets this.party). */
  inParty() {
    return !!this.party?.has();
  }

  drawTabs() {
    if (!this.tabs) return;
    const party = this.inParty(), blocked = this.scope === 'party' && !party;
    this.root.dataset.scope = this.scope;
    for (const b of this.tabs.querySelectorAll('.chat-tab')) {
      const sc = b.dataset.scope;
      b.setAttribute('aria-selected', String(sc === this.scope));
      b.classList.toggle('on', sc === this.scope);
      b.classList.toggle('off', sc === 'party' && !party);
      const n = b.lastChild;
      n.hidden = !this.unread[sc];
      n.textContent = this.unread[sc] > 9 ? '9+' : String(this.unread[sc]);
    }
    if (blocked && this.input.offsetHeight) this.noParty.style.height = this.input.offsetHeight + 'px';
    this.noParty.hidden = !blocked;
    this.root.classList.toggle('noparty', blocked);
    this.input.placeholder = TOUCH ? COMMANDS : HINT[this.scope] + ' · ' + COMMANDS;
    const waiting = SCOPES.filter((sc) => sc !== this.scope && this.unread[sc]);
    this.chips.innerHTML = waiting.map((sc) => '<span data-scope="' + sc + '">' + LABEL[sc] + ' ' + (this.unread[sc] > 9 ? '9+' : this.unread[sc]) + '</span>').join('');
    this.chips.hidden = !waiting.length;
  }

  /** Picks the channel you talk in and read; kept between sessions. Party can be picked out of a party, showing why it can't send. */
  setScope(scope) {
    if (!SCOPES.includes(scope)) return;
    this.scope = scope;
    this.unread[scope] = 0;
    store.set('chatscope', scope);
    this.drawTabs();
    this.log.scrollTop = this.log.scrollHeight;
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

  open(text = '') {
    if (!this.enabled || this.isOpen) return false;
    this.isOpen = true;
    this.root.classList.add('open');
    if (this.cue) {
      this.cue.remove();
      this.cue = null;
      store.set('chatcue', 1);
    }
    unlockPointer();
    this.unread[this.scope] = 0;
    this.drawTabs();
    this.full = window.visualViewport?.height ?? innerHeight;
    this.input.focus();
    if (text) {
      this.input.value = text;
      this.input.setSelectionRange(text.length, text.length);
      this.edited?.();
    }
    this.fit();
    this.pinned = true;
    this.log.scrollTop = this.log.scrollHeight;
    this.tips?.show('chatscopes');
    return true;
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.raised = false;
    this.root.classList.remove('open');
    this.input.value = '';
    this.edited?.();
    this.input.blur();
    this.fit();
    this.pinned = true;
    this.log.scrollTop = this.log.scrollHeight;
    this.onClose?.();
  }

  /**
   * On touch, the open log takes the room left below it down to the visible bottom (the visual viewport, so a raised
   * keyboard shrinks it), as --chat-room for touch.css; closed, it goes back to its HUD height.
   */
  fit() {
    if (!TOUCH) return;
    if (!this.isOpen) return this.root.style.removeProperty('--chat-room');
    const vv = window.visualViewport, bottom = vv ? vv.offsetTop + vv.height : innerHeight;
    this.root.style.setProperty('--chat-room', Math.floor(bottom - this.log.getBoundingClientRect().top) + 'px');
  }

  /** A raised keyboard that goes away while the input keeps focus (Android's back gesture or hide button never blurs it) closes chat. */
  keyboardGone() {
    if (!this.isOpen) return;
    const h = window.visualViewport?.height ?? innerHeight;
    this.full = Math.max(this.full ?? h, h);
    if (h < this.full - KEYBOARD) this.raised = true;
    else if (this.raised) this.close();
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
    if (this.scope === 'party' && !this.inParty()) return this.limited({ why: 'party' });
    if (!take(this.mine)) {
      this.system('Slow down a little, one message a second');
      return;
    }
    if (this.send(text, this.scope)) this.close();
  }

  /**
   * Sends a line to a channel after the client's copy of the server's limits, showing it as yours at once, or when it
   * may be replaced (a slur), when the server answers with the line everyone saw. Local lines also go over your head.
   * Answers false when a limit held it back.
   */
  send(text, scope) {
    const held = this.check(text, scope);
    if (held) {
      this.limited(held);
      return false;
    }
    if (scope === 'global') spend(this.globalBucket, CHAT.global.burst, CHAT.global.ms);
    this.recent = [...this.recent.filter((s) => performance.now() - s.at < DUP.ms), { key: sameKey(text), at: performance.now() }].slice(-DUP.lines);
    this.saidAt = performance.now();
    const out = scope === 'local' ? undefined : scope;
    if (!replaced(text)) {
      this.net.send('chat', text, undefined, out);
      this.lastSelf = this.add(this.name(), text, 'self', null, null, scope);
      if (scope === 'local') this.players.say(null, text);
    } else if (this.net.kind === 'relay') {
      this.net.send('chat', text, undefined, out);
      (this.awaiting ||= []).push(scope);
    } else {
      const line = (this.silly = sillyLine(this.silly));
      this.net.send('chat', line, undefined, out);
      this.add(this.name(), line, 'self', null, null, scope);
      if (scope === 'local') this.players.say(null, line);
    }
    return true;
  }

  /**
   * The server replaced your last line (a slur or harassment, server/region.js chat) with a generated one: it shows as
   * your line, or replaces the one already shown when the client didn't expect it (an insult aimed at a player's name).
   */
  said(data) {
    const line = cleanText(data);
    if (!line) return;
    const scope = this.awaiting?.length ? this.awaiting.shift() : null;
    if (scope) this.lastSelf = this.add(this.name(), line, 'self', null, null, scope);
    else if (this.lastSelf?.lastChild) this.lastSelf.lastChild.textContent = line;
    else return;
    if ((scope || this.lastSelf.dataset.ch) === 'local') this.players.say(null, line);
  }

  /** The region's limits on a room line (server/region.js limit), checked before sending so a dropped line never shows as sent. */
  check(text, scope = 'local') {
    const now = performance.now(), key = sameKey(text);
    if (key && this.recent.some((s) => s.key === key && now - s.at < DUP.ms)) return { why: 'dup' };
    const fresh = account.chatOpenAt > serverNow();
    if (scope === 'global' && fresh) return { why: 'global' };
    if (scope === 'global' && !peek(this.globalBucket, CHAT.global.burst, CHAT.global.ms)) return { why: 'global', wait: (1 - this.globalBucket.left) * CHAT.global.ms };
    if (!fresh) return null;
    if (now - this.saidAt < FRESH.slow) return { why: 'slow', wait: FRESH.slow - (now - this.saidAt) };
    if ([...text].length > FRESH.max) return { why: 'long' };
    if (hasLink(text)) return { why: 'link' };
    return null;
  }

  /** A held-back line: one short system line, and the first time a new-player limit is met, the tip that explains them. */
  limited(l) {
    this.system(LIMITS[l.why](l));
    if (FRESH_WHY.has(l.why) || (l.why === 'global' && !l.wait)) this.tips?.show('newchat');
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
    this.add(peer.name, shown, 'peer', id, code, 'local');
    this.players.say(id, shown);
  }

  /** A global line from Presence (['g', [code, name], text]): the server already left out anyone the sender blocks or is blocked by. */
  global(from, data) {
    if (!this.enabled || !Array.isArray(from) || typeof data !== 'string') return;
    const text = cleanText(data), code = typeof from[0] === 'string' ? from[0] : null, name = cleanText(from[1]).slice(0, 18) || 'Player';
    if (!text || !code || this.safety.isMuted(code)) return;
    this.safety.hear(code, text);
    this.add(name, this.safety.show(text), 'peer', code, code, 'global');
  }

  /**
   * A ball fight call from Presence (['gf', { code, name, z, ball, line }], server/presence.js fightCall), the server's
   * line in Global: its name opens the caller's profile and its place tracks the zone, both through onGo(kind, value)
   * with kind 'who' (value the friend code) or 'at' (value the zone's { name, x, z }).
   */
  fightCall(d) {
    const place = FIGHT_ZONES[d?.z];
    if (!this.enabled || !place || typeof d.code !== 'string' || this.safety.isMuted(d.code)) return;
    const name = cleanText(d.name).slice(0, 18) || 'Player', ball = cleanText(d.ball).slice(0, 24);
    if (!ball) return;
    const [pre, , mid, , post] = callParts(name, place.name, ball);
    const li = document.createElement('li');
    li.className = 'system call';
    li.dataset.ch = 'global';
    li.dataset.code = d.code;
    const link = (text, go, v) => {
      const b = document.createElement('b');
      b.className = 'go ' + go;
      b.textContent = text;
      b.dataset.go = go;
      b.dataset.v = v;
      return b;
    };
    li.append(pre, link(name, 'who', d.code), mid, link(place.name, 'at', String(d.z)), post);
    this.push(li);
  }

  /** A party line, yours (self) or a member's, in the Party channel. */
  partyLine(name, text, code, self) {
    if (self) this.lastSelf = this.add(name, text, 'self', null, null, 'party');
    else this.add(name, text, 'peer', code, code, 'party');
  }

  /** A moderation notice from the server (server/autoban.js), for this player alone. */
  moderation(n) {
    if (n?.k === 'warn') this.system('Warning: keep chat respectful or you will be muted');
  }

  /** A line for you alone (a limit, a mute, a big opening): shown in every channel. */
  system(text) {
    if (this.enabled) this.add(null, cleanText(text), 'system', null, null, 'all');
  }

  /**
   * One line. A peer's name (with its friend code) is a .who that onName(code, name, el) opens a menu from; a staff
   * account (account.roles, from the server) gets its role's badge, and so do your own lines when you are staff.
   */
  add(name, text, kind, id, code, ch = 'local') {
    const li = document.createElement('li');
    li.className = kind + (ch === 'local' || ch === 'all' ? '' : ' ' + ch);
    li.dataset.ch = ch;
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

  /**
   * A system-style line (class `kind`) whose parts are text, { friend: name } (bold in the friend colour), { who: name, code }
   * (a name that opens onName's menu, like a peer's), YOU (the
   * local player: "You", or "you" mid-line) or { text, color } (bold in that colour), in channel `ch`: room news and
   * joins ('roster') in Global, the rest in every channel.
   */
  notice(parts, kind = 'system', ch = kind === 'roster' ? 'global' : 'all') {
    if (!this.enabled) return;
    const li = document.createElement('li');
    li.className = kind;
    li.dataset.ch = ch;
    for (const p of parts) {
      if (typeof p === 'string') li.append(p);
      else {
        const b = document.createElement('b');
        if (p.friend) {
          b.className = 'friend';
          b.textContent = p.friend;
        } else if (p.who) {
          b.className = 'who';
          b.textContent = p.who;
          b.dataset.code = p.code;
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

  /** Adds a line; a player's line in another channel than the one shown counts as unread there. */
  push(li) {
    const ch = li.dataset.ch;
    if (li.classList.contains('peer') && ch !== this.scope && Object.hasOwn(this.unread, ch)) {
      this.unread[ch]++;
      this.drawTabs();
    }
    this.log.append(li);
    while (this.log.children.length > LINES) this.log.firstChild.remove();
    setTimeout(() => li.classList.add('old'), FADE);
    if (!this.isOpen || this.pinned || li.classList.contains('self')) {
      this.log.scrollTop = this.log.scrollHeight;
      this.pinned = true;
    }
  }
}
