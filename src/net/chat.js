import { unlockPointer } from '../core/escape.js';
import { bindings as K, keyHtml } from '../core/bindings.js';
import { TOUCH } from '../core/quality.js';
import { store } from '../core/store.js';
import { chatTab, stepScope, CHAT_TABS } from '../core/chatkey.js';
import { CHAT, CHAT_GUARD, SOCIAL, safeText, cleanMessage, safeLink } from './protocol.js';
import { icon } from '../ui/kit/icons.js';
import { chatActions } from '../ui/chatactions.js';
import { leadChip } from './levelrule.js';
import { isContributor, contribChip } from '../ui/badges.js';
import { replaced, hasLink, sameKey, repeatKey, nearSame } from './chatfilter.js';
import { sillyLine } from './silly.js';
import { account, serverNow } from './account.js';
import { shownTips, markShown } from '../ui/tipshown.js';
import { ZONES as FIGHT_ZONES, CALL, callParts, goLine } from '../activities/ballfight/fightdata.js';

const MAX_LEN = CHAT.max;
const LINES = 120;
/** How near the newest line (px) the open log counts as pinned to it, so new lines keep it scrolled down. */
const PIN_SLACK = 8;
const SCOPES = CHAT_TABS;
/** Conversation tabs open at once; opening one more closes the one idle longest. */
const DM_TABS = 4;
/** Own lines and commands kept for Up and Down (store key chathist). */
const HISTORY = 50;
const isDm = (scope) => String(scope).startsWith('dm:');
/** The tipshown id of the /r hint, shown once ever. */
const REPLY_HINT = 'chat-reply';
/** Global speakers kept as @mention suggestions for Global. */
const HEARD = 30;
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
const { fresh: FRESH, dup: DUP, repeat: REPEAT } = CHAT_GUARD;
const LIMITS = {
  dup: () => 'Already sent',
  repeat: () => 'Already sent',
  slow: (l) => 'Slow mode: wait ' + Math.max(1, Math.ceil((l.wait || FRESH.slow) / 1000)) + ' s',
  long: () => 'New players: ' + FRESH.max + ' characters max',
  link: () => 'Links unlock soon',
  party: () => 'Not in a party',
  global: (l) => (l.wait ? 'Global: wait ' + Math.max(1, Math.ceil(l.wait / 1000)) + ' s' : 'Global opens after your first few minutes'),
};
/** The new-player limits, which bring up the tip that explains them. */
const FRESH_WHY = new Set(['slow', 'long', 'link']);

const $ = (id) => document.getElementById(id);

/** What a command returns to keep chat open with the input cleared. */
export const KEEP = Symbol('keep');

/** The local player as a notice part. */
export const YOU = { you: 1 };

/** The word shiny as a notice part, with its sparkle. */
export const SHINY = { shiny: 1 };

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

/** The one chip a chat name leads with (levelrule.js leadChip): a staff badge in gold ('Dev'), else the level ('Lv 5'), or null. */
export function nameChip(level, role) {
  const chip = leadChip(level, role);
  if (!chip) return null;
  const s = document.createElement('span');
  s.className = chip.staff ? 'ui-badge gold inline staff' : 'ui-badge inline lvchip';
  s.textContent = chip.text;
  return s;
}

/** The tag a Party or Nearby line leads with, so it reads apart from Global in the merged view: "Party" in the party colour, a map pin for Nearby. Null for any other channel. */
function scopeTag(ch) {
  if (ch !== 'party' && ch !== 'local') return null;
  const s = document.createElement('span');
  s.className = 'ui-badge inline scope ' + ch;
  if (ch === 'party') s.textContent = 'Party';
  else {
    s.innerHTML = icon('map-pin');
    s.title = s.ariaLabel = 'Nearby';
  }
  return s;
}

export class Chat {
  constructor({ net, players, safety, enabled, name, onClose, tips }) {
    this.tips = tips;
    this.recent = [];
    this.nearby = false;
    this.saidAt = -Infinity;
    this.scope = SCOPES.includes(store.get('chatscope')) ? store.get('chatscope') : 'global';
    this.unread = { local: 0, party: 0, global: 0 };
    this.dms = [];
    this.heard = new Map();
    this.seen = new Map();
    this.tagged = [];
    this.calls = new Map();
    const hist = store.get('chathist', []);
    this.history = Array.isArray(hist) ? hist.filter((s) => typeof s === 'string').slice(-HISTORY) : [];
    this.hpos = this.history.length;
    this.draft = '';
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
    if (!TOUCH) this.actions = chatActions(this);
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.isComposing || e.keyCode === 229) return this.actions?.clear();
      if (e.repeat && (e.key === 'Enter' || e.key === 'Tab')) return e.preventDefault();
      if (this.actions?.key(e)) return;
      const tab = chatTab(e, { value: this.input.value, completing: this.completing?.() || false });
      if (tab && tab !== 'complete') {
        e.preventDefault();
        this.setScope(stepScope(this.order(), this.scope, tab, this.inParty()));
      } else if (this.walk(e, true) || this.keys?.(e) || this.walk(e)) {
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
    this.log.addEventListener('pointerdown', (e) => { if (e.target.closest('.who, [data-go], a.sys-link') || (e.pointerType === 'touch' && this.isOpen)) e.preventDefault(); });
    this.pinned = true;
    this.stuck = 0;
    this.log.addEventListener('scroll', () => {
      if (!this.isOpen) return;
      const l = this.log;
      this.pinned = l.scrollHeight - l.scrollTop - l.clientHeight < PIN_SLACK || (this.pinned && l.scrollTop >= this.stuck - 1);
    });
    this.sized = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.follow()) : null;
    this.sized?.observe(this.log);
    if (TOUCH) {
      for (const t of [window.visualViewport, window].filter(Boolean)) t.addEventListener('resize', () => { this.fit(); this.keyboardGone(); });
      document.addEventListener('pointerdown', (e) => {
        if (this.isOpen && !this.root.contains(e.target) && !e.target.closest('[data-act="chat"]') && !this.keepOpen?.(e.target)) this.close();
      }, true);
    }
    this.log.addEventListener('click', (e) => {
      const link = e.target.closest('a.sys-link');
      if (link) {
        e.stopPropagation();
        unlockPointer();
        this.onLink?.(link.href);
        return;
      }
      const who = e.target.closest('.who');
      if (who) this.onName?.(who.dataset.code, who.textContent, who);
      const go = e.target.closest('[data-go]');
      const zone = go && FIGHT_ZONES[go.dataset.v];
      if (go?.dataset.go === 'rsvp') this.rsvpTap(go);
      else if (go) this.onGo?.(go.dataset.go, go.dataset.go === 'at' ? zone && { name: zone.name, x: zone.x, z: zone.z } : go.dataset.v);
    });
    net.on('chat', (data, id, peer, more) => this.receive(data, id, peer, more));
    net.on('said', (data, id) => { if (id == null) this.said(data); });
    net.on('limit', (data, id) => { if (id == null && data && LIMITS[data.why]) this.limited(data); });
    net.on('muted', (until, id) => { if (id == null) this.system(mutedLine(until)); });
    safety.onMute((code, on) => {
      if (on) for (const li of this.log.querySelectorAll('li[data-code]')) if (li.dataset.code === code) li.remove();
      for (const call of this.calls.values()) if (call.names.has(code)) this.drawGoing(call);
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
    this.tabs.innerHTML = '<div class="ui-seg chat-seg" role="tablist"></div>';
    const seg = this.tabs.firstChild;
    seg.addEventListener('scroll', () => this.fadeTabs(), { passive: true });
    addEventListener('resize', () => this.fadeTabs());
    const typing = () => this.root.classList.toggle('typing', document.activeElement === this.input);
    this.input.addEventListener('focus', typing);
    this.input.addEventListener('blur', typing);
    this.tabs.addEventListener('pointerdown', (e) => e.preventDefault());
    this.tabs.addEventListener('click', (e) => {
      if (e.target.closest('.chat-new')) return this.newDm();
      const b = e.target.closest('.chat-tab');
      if (b && e.target.closest('.chat-shut')) this.closeDm(b.dataset.scope.slice(3));
      else if (b) this.setScope(b.dataset.scope);
    });
    this.tabs.addEventListener('auxclick', (e) => {
      const b = e.button === 1 && e.target.closest('.chat-tab.dm');
      if (b) this.closeDm(b.dataset.scope.slice(3));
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

  /** Every tab in Tab order: the channels, then the open conversations (dm:CODE). */
  order() {
    return [...SCOPES, ...this.dms.map((d) => 'dm:' + d.code)];
  }

  /** The open conversation tab's { code, name, at }, or null in a channel. */
  dm(scope = this.scope) {
    return isDm(scope) ? this.dms.find((d) => 'dm:' + d.code === scope) || null : null;
  }

  label(scope) {
    return this.dm(scope)?.name ?? LABEL[scope];
  }

  /** A tab's unread count: players' lines for a channel, the conversation's unread messages (dmUnread, from Messages) for a DM. */
  count(scope) {
    return isDm(scope) ? this.dmUnread?.(scope.slice(3)) || 0 : this.unread[scope];
  }

  /** Marks the tab row .more-l or .more-r while it can scroll further that way, for the edge fades. */
  fadeTabs() {
    const seg = this.tabs?.firstChild;
    if (!seg) return;
    seg.classList.toggle('more-l', seg.scrollLeft > 1);
    seg.classList.toggle('more-r', seg.scrollLeft + seg.clientWidth < seg.scrollWidth - 1);
  }

  drawTabs() {
    if (!this.tabs) return;
    this.actions?.clear();
    const party = this.inParty(), blocked = this.scope === 'party' && !party, d = this.dm();
    const n = (c) => (c > 9 ? '9+' : String(c));
    this.root.dataset.scope = d ? 'dm' : this.scope;
    const seg = this.tabs.firstChild;
    seg.replaceChildren(...this.order().map((sc) => {
      const b = document.createElement('button'), c = this.count(sc);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.className = 'chat-tab' + (isDm(sc) ? ' dm' : '') + (sc === this.scope ? ' on' : '') + (sc === 'party' && !party ? ' off' : '');
      b.dataset.scope = sc;
      b.setAttribute('aria-selected', String(sc === this.scope));
      const name = document.createElement('span');
      name.textContent = this.label(sc);
      const k = document.createElement('span');
      k.className = 'chat-n';
      k.hidden = !c;
      k.textContent = n(c);
      b.append(name, k);
      if (isDm(sc)) b.insertAdjacentHTML('beforeend', '<span class="chat-shut" aria-label="Close">\u00d7</span>');
      return b;
    }));
    seg.insertAdjacentHTML('beforeend', '<button type="button" class="chat-tab chat-new" aria-label="New message">+</button>');
    seg.querySelector('.chat-tab.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    this.fadeTabs();
    requestAnimationFrame(() => this.fadeTabs());
    if (blocked && this.input.offsetHeight) this.noParty.style.height = this.input.offsetHeight + 'px';
    this.noParty.hidden = !blocked;
    this.root.classList.toggle('noparty', blocked);
    this.input.maxLength = d ? SOCIAL.messageMax : MAX_LEN;
    this.input.placeholder = TOUCH ? COMMANDS : (d ? 'To ' + d.name : HINT[this.scope]) + ' · ' + COMMANDS;
    for (const li of this.log.querySelectorAll('li[data-ch^="dm:"]')) li.classList.toggle('cur', li.dataset.ch === this.scope);
    const waiting = this.order().filter((sc) => sc !== this.scope && this.count(sc));
    this.chips.replaceChildren(...waiting.map((sc) => {
      const s = document.createElement('span');
      s.dataset.scope = isDm(sc) ? 'dm' : sc;
      s.textContent = this.label(sc) + ' ' + n(this.count(sc));
      return s;
    }));
    this.chips.hidden = !waiting.length;
  }

  /**
   * Picks the tab you talk in and read. A channel is kept between sessions (Party can be picked out of a party,
   * showing why it can't send); a conversation tab is not, and reading it marks the conversation read (dmRead).
   */
  setScope(scope) {
    if (!this.order().includes(scope)) return;
    this.scope = scope;
    this.tips?.hide('chatscopes');
    if (isDm(scope)) {
      this.dm().at = performance.now();
      if (this.isOpen) this.dmRead?.(scope.slice(3));
    } else {
      this.unread[scope] = 0;
      store.set('chatscope', scope);
    }
    this.drawTabs();
    this.follow(true);
  }

  /**
   * Opens a conversation tab with a player (or finds the open one) and answers its scope; dmOpened(code, live) fills a
   * new one with what is in memory but the live message (id) being added. Past DM_TABS open, the one idle longest that isn't shown closes.
   */
  openDm(code, name, live) {
    let d = this.dms.find((x) => x.code === code);
    if (d) {
      if (name) d.name = name;
      d.at = performance.now();
      this.drawTabs();
      return 'dm:' + code;
    }
    while (this.dms.length >= DM_TABS) {
      const idle = this.dms.filter((x) => 'dm:' + x.code !== this.scope).sort((a, b) => a.at - b.at)[0];
      if (!idle) break;
      this.closeDm(idle.code);
    }
    this.dms.push((d = { code, name: name || 'Player', at: performance.now() }));
    this.dmOpened?.(code, live);
    this.drawTabs();
    return 'dm:' + code;
  }

  /** Closes a conversation tab and its lines (Messages keeps them); shown, chat goes back to the last channel picked. */
  closeDm(code) {
    const i = this.dms.findIndex((d) => d.code === code);
    if (i < 0) return;
    this.dms.splice(i, 1);
    for (const li of this.log.querySelectorAll('li[data-ch="dm:' + code + '"]')) li.remove();
    if (this.scope === 'dm:' + code) this.setScope(SCOPES.includes(store.get('chatscope')) ? store.get('chatscope') : 'global');
    else this.drawTabs();
  }

  /** The + tab: the /msg player list, which opens a conversation tab once a name is picked. */
  newDm() {
    if (!this.isOpen) this.open();
    this.input.value = '/msg ';
    this.input.focus();
    this.edited?.();
  }

  /**
   * A live message (id) in a conversation tab, yours (self) or theirs; a tab it opens first shows what was before it
   * (dmOpened). The first of theirs to land while you read Global, Party or Nearby is followed there by the /r hint,
   * once per device ever (ui/tipshown.js), never in a conversation tab.
   */
  dmLine(code, name, text, self, id) {
    if (!this.enabled) return;
    const scope = this.openDm(code, self ? null : name, id);
    this.dmAdd(code, name, text, self);
    if (!self && !isDm(this.scope) && this.shows() && !shownTips()[REPLY_HINT]) {
      markShown(REPLY_HINT);
      const li = document.createElement('li');
      li.className = 'system personal hint';
      li.dataset.ch = this.scope;
      li.append('Type ', Object.assign(document.createElement('b'), { textContent: '/r' }), ' to reply');
      this.push(li);
    }
    if (!self && this.isOpen && this.scope === scope) this.dmRead?.(code);
  }

  /** One message in code's conversation tab: yours as "You to Name: text", theirs as "Name to You: text" (the name opens onName's menu either way). */
  dmAdd(code, name, text, self) {
    const scope = 'dm:' + code, them = name || this.dm(scope)?.name || 'Player';
    const you = Object.assign(document.createElement('b'), { className: 'you', textContent: 'You' });
    if (self) {
      const li = this.line(null, text, 'self', null, null, scope), who = Object.assign(document.createElement('b'), { className: 'who', textContent: them });
      who.dataset.code = code;
      who.style.color = hue(code);
      li.prepend(you, ' to ', who, ': ');
      const chip = nameChip(this.net?.level, account.role), ct = isContributor(null, true);
      if (chip || ct) li.classList.add('lv');
      if (ct) li.prepend(contribChip());
      if (chip) li.prepend(chip);
      return this.push(li);
    }
    const li = this.line(them, this.safety.show(text), 'peer', code, code, scope, false, this.seen.get(code) || 0), gap = li.lastChild.previousSibling;
    gap.replaceWith(' to ', you, ': ');
    return this.push(li);
  }

  /** Whether chat can show a line now: on, and on screen (not under a full-screen activity). */
  shows() {
    return this.enabled && this.root.getClientRects().length > 0;
  }

  /**
   * Up and Down walk your own sent lines and commands, shell-style, keeping the line being typed for the way back
   * down. With recalled, only while the input still holds an untouched recalled line (ahead of the command list).
   */
  walk(e, recalled) {
    if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return false;
    const h = this.history, v = this.input.value, on = this.hpos < h.length && v === h[this.hpos];
    if (recalled && !on) return false;
    if (!on) {
      this.draft = v;
      this.hpos = h.length;
    }
    const i = this.hpos + (e.key === 'ArrowUp' ? -1 : 1);
    if (i > h.length) return false;
    e.preventDefault();
    if (i < 0) return true;
    this.hpos = i;
    const text = i === h.length ? this.draft : h[i];
    this.input.value = text;
    this.input.setSelectionRange(text.length, text.length);
    this.edited?.();
    return true;
  }

  /** Keeps a line you sent for Up (at most HISTORY, a repeat of the last one only once). */
  remember(text) {
    const h = this.history;
    if (h[h.length - 1] !== text) h.push(text);
    h.splice(0, h.length - HISTORY);
    this.hpos = h.length;
    store.set('chathist', h);
  }

  /** Drops a kept line the server refused or replaced for safety. */
  forget(text) {
    const i = this.history.lastIndexOf(text);
    if (i < 0) return;
    this.history.splice(i, 1);
    this.hpos = this.history.length;
    store.set('chathist', this.history);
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
    this.actions?.open();
    this.root.classList.add('open');
    if (this.cue) {
      this.cue.remove();
      this.cue = null;
      store.set('chatcue', 1);
    }
    unlockPointer();
    if (isDm(this.scope)) this.dmRead?.(this.scope.slice(3));
    else this.unread[this.scope] = 0;
    this.hpos = this.history.length;
    this.draft = '';
    this.drawTabs();
    this.full = window.visualViewport?.height ?? innerHeight;
    this.input.focus();
    if (text) {
      this.input.value = text;
      this.input.setSelectionRange(text.length, text.length);
      this.edited?.();
    }
    this.fit();
    this.follow(true);
    this.tips?.show('chatscopes', this.root);
    this.fit();
    return true;
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.actions?.close();
    if (this.tips?.frame === this.root) this.tips.hide();
    else this.tips?.hide('chatcmds');
    this.tagged = [];
    this.raised = false;
    this.root.classList.remove('open');
    this.input.value = '';
    this.edited?.();
    this.input.blur();
    this.fit();
    this.follow(true);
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
    if (!fn) {
      const near = name && [...(this.commands?.keys() || [])].find((k) => k.startsWith(name.toLowerCase()));
      return this.system(!name ? 'Type a command · /help' : 'Unknown command /' + name + ' · ' + (near ? 'did you mean /' + near + '?' : '/help'));
    }
    if (!take(this.mine)) return this.system('Slow down a little, one message a second');
    this.remember(text);
    const out = fn(rest.trim());
    if (typeof out === 'string') return this.system(out);
    if (out !== KEEP) return this.close();
    this.input.value = '';
    this.edited?.();
  }

  submit() {
    const d = this.dm(), raw = this.input.value.trim();
    const text = d && !raw.startsWith('/') ? cleanMessage(this.input.value) || '' : cleanText(this.input.value);
    if (!text) return this.close();
    if (text.startsWith('/')) return this.run(text);
    if (this.scope === 'party' && !this.inParty()) return this.limited({ why: 'party' });
    if (!take(this.mine)) {
      this.system('Slow down a little, one message a second');
      return;
    }
    if (d) {
      this.remember(text);
      this.dmSend?.(d, text);
      return this.close();
    }
    if (this.send(text, this.scope, this.mentionsIn?.(text, this.scope) || [])) this.close();
  }

  /**
   * Sends a line to a channel after the client's copy of the server's limits, showing it as yours at once, or when it
   * may be replaced (a slur), when the server answers with the line everyone saw. Local lines also go over your head.
   * Answers false when a limit held it back.
   */
  send(text, scope, mentions = []) {
    const held = this.check(text, scope);
    if (held) {
      this.limited(held);
      return false;
    }
    if (scope === 'global') spend(this.globalBucket, CHAT.global.burst, CHAT.global.ms);
    this.recent = [...this.recent.filter((s) => performance.now() - s.at < DUP.ms), { key: sameKey(text), at: performance.now() }].slice(-DUP.lines);
    this.saidAt = performance.now();
    const out = scope === 'local' ? undefined : scope;
    const named = mentions.length ? mentions : undefined;
    if (!replaced(text)) {
      this.remember(text);
      this.net.send('chat', text, undefined, out, named);
      this.lastSelf = this.add(this.name(), text, 'self', null, null, scope);
      if (scope === 'local') this.players.say(null, text);
    } else if (this.net.kind === 'relay') {
      this.net.send('chat', text, undefined, out, named);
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
    if (!scope && this.lastSelf?.lastChild) this.forget(this.lastSelf.lastChild.textContent);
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
    if (scope === 'global') {
      const rk = repeatKey(text);
      this.repeats = (this.repeats || []).filter((s) => now - s.at < REPEAT.ms);
      const n = this.repeats.filter((s) => nearSame(s.key, rk)).length;
      this.repeats.push({ key: rk, at: now });
      if (n >= REPEAT.n - 1) return { why: 'repeat' };
    }
    if (!fresh) return null;
    if (now - this.saidAt < FRESH.slow) return { why: 'slow', wait: FRESH.slow - (now - this.saidAt) };
    if ([...text].length > FRESH.max) return { why: 'long' };
    if (hasLink(text)) return { why: 'link' };
    return null;
  }

  /** A held-back line: one short system line, and the first time a new-player limit is met, the tip that explains them. */
  limited(l) {
    this.system(LIMITS[l.why](l));
    if (FRESH_WHY.has(l.why) || (l.why === 'global' && !l.wait)) this.tips?.show('newchat', this.root);
  }

  /** A Nearby line; `more` is 1 on the copy the server flagged for you as @mentioned. */
  receive(data, id, peer, more) {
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
    this.add(peer.name, shown, 'peer', id, code, 'local', more === 1, peer.level);
    this.players.say(id, shown);
  }

  /** A global line from Presence (['g', [code, name], text]): the server already left out anyone the sender blocks or is blocked by. */
  global(from, data, named = false) {
    if (!this.enabled || !Array.isArray(from) || typeof data !== 'string') return;
    const text = cleanText(data), code = typeof from[0] === 'string' ? from[0] : null, name = cleanText(from[1]).slice(0, 18) || 'Player';
    if (!text || !code || this.safety.isMuted(code)) return;
    this.safety.hear(code, text);
    this.heard.delete(code);
    this.heard.set(code, name);
    if (this.heard.size > HEARD) this.heard.delete(this.heard.keys().next().value);
    this.add(name, this.safety.show(text), 'peer', code, code, 'global', named, from[2]);
  }

  /**
   * A ball fight call from Presence (['gf', { code, name, z, ball, line }], server/presence.js fightCall), the server's
   * line in Global: its name opens the caller's profile and its place tracks the zone, both through onGo(kind, value)
   * with kind 'who' (value the friend code) or 'at' (value the zone's { name, x, z }). A live call (id, ms) that isn't
   * yours (mine) ends with an On my way button, onGo('rsvp', id), and a tail of who is on their way (fightGo).
   */
  fightCall(d, mine = false) {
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
    const ms = Number.isFinite(d.ms) ? Math.min(d.ms, CALL.zoneMs) : 0;
    if (typeof d.id === 'string' && ms > 0) {
      const call = { li, mine, names: new Map(), n: 0, going: false, tail: document.createElement('span'), btn: null };
      call.tail.className = 'going';
      li.append(call.tail);
      if (!mine) {
        call.btn = Object.assign(document.createElement('button'), { type: 'button', className: 'omw', textContent: 'On my way' });
        call.btn.dataset.go = 'rsvp';
        call.btn.dataset.v = d.id;
        li.append(' ', call.btn);
      }
      for (const [k, c] of this.calls) if (!c.li.isConnected) this.calls.delete(k);
      this.calls.set(d.id, call);
      setTimeout(() => this.callEnded(d.id), ms);
    }
    this.push(li);
  }

  /** Someone on their way to a call (['gfo', { id, code, name, n }], server/presence.js fightGo); mine: it's you. The caller's line comes back to the bottom. */
  fightGo(d, mine = false) {
    const call = this.calls.get(d?.id);
    if (!this.enabled || !call || typeof d.code !== 'string' || !Number.isSafeInteger(d.n)) return;
    call.names.delete(d.code);
    call.names.set(d.code, cleanText(d.name).slice(0, 18) || 'Player');
    call.n = Math.max(call.n, d.n);
    if (mine) {
      call.going = true;
      call.btn?.remove();
    }
    this.drawGoing(call);
    if (call.mine && call.li.isConnected) this.push(call.li);
  }

  /** The call's tail: who is on their way, newest first, muted players counted but not named. */
  drawGoing(call) {
    const names = [...call.names].reverse().filter(([code]) => !this.safety.isMuted(code)).map(([, name]) => name);
    call.tail.textContent = call.n ? ' · ' + goLine(names, call.n) : '';
  }

  /** The newest call you can still answer, for /omw, or null. */
  openCall() {
    let open = null;
    for (const [id, call] of this.calls) if (!call.mine && !call.going) open = id;
    return open;
  }

  /** A tap on a call's On my way: held for a moment so a double tap sends once. */
  rsvpTap(btn) {
    if (btn.disabled) return;
    btn.disabled = true;
    setTimeout(() => { btn.disabled = false; }, CALL.goGapMs);
    this.onGo?.('rsvp', btn.dataset.v);
  }

  /** The call ended: its button goes, its tail stays. */
  callEnded(id) {
    this.calls.get(id)?.btn?.remove();
    this.calls.delete(id);
  }

  /** A party line, yours (self) or a member's (named when the server flagged it as @mentioning you), in the Party channel. */
  partyLine(name, text, code, self, named = false, level = 0) {
    if (self) this.lastSelf = this.add(name, text, 'self', null, null, 'party');
    else this.add(name, text, 'peer', code, code, 'party', named, level);
  }

  /** A moderation notice from the server (server/autoban.js), for this player alone. */
  moderation(n) {
    if (n?.k === 'warn') this.system('Warning: keep chat respectful or you will be muted');
  }

  /** A system line in every channel: for you alone (a limit, a mute, command feedback) unless `shared`, a line other players get too. */
  system(text, shared = false) {
    if (this.enabled) this.add(null, cleanText(text), shared ? 'system' : 'system personal', null, null, 'all');
  }

  eventCountdown(text) {
    if (!text) {
      this.countdownLine?.remove();
      this.countdownLine = null;
      return;
    }
    if (!this.countdownLine) {
      this.countdownLine = this.line(null, '', 'system', null, null, 'global');
      this.countdownLine.style.textWrap = 'balance';
      this.log.append(this.countdownLine);
    }
    this.countdownLine.textContent = text;
    this.follow();
  }

  /**
   * One line. A peer's name (with its friend code) is a .who that onName(code, name, el) opens a menu from. The name
   * leads with one chip: a staff account's badge (account.roles, from the server; yours from account.role), else its level,
   * then the Contributor badge when it has one (ui/badges.js).
   */
  add(name, text, kind, id, code, ch = 'local', named = false, level = 0) {
    return this.push(this.line(name, text, kind, id, code, ch, named, level));
  }

  /** The line add shows, not yet in the log. */
  line(name, text, kind, id, code, ch = 'local', named = false, level = 0) {
    const li = document.createElement('li');
    li.className = kind + (ch === 'local' || ch === 'all' ? '' : ' ' + (isDm(ch) ? 'dm' : ch));
    li.dataset.ch = ch;
    if (code) li.dataset.code = code;
    if (name) {
      if (code && level > 0) this.seen.set(code, level);
      const chip = nameChip(kind === 'self' ? this.net?.level : level, kind === 'self' ? account.role : code ? account.roles.get(code) : null);
      const ct = isContributor(code, kind === 'self');
      const tag = scopeTag(ch);
      if (chip || ct || tag) li.classList.add('lv');
      if (tag) li.append(tag);
      if (chip) li.append(chip);
      if (ct) li.append(contribChip());
      const b = document.createElement('b');
      b.textContent = name;
      if (id) b.style.color = hue(id);
      if (code && kind === 'peer') {
        b.className = 'who';
        b.dataset.code = code;
      }
      li.append(b, ' ');
    }
    if (named && kind === 'peer' && this.mention(li, text)) li.classList.add('mention');
    else li.append(text);
    return li;
  }

  /**
   * Appends text with each @ of your name in a <mark>, as text nodes only, and answers whether it found one: the
   * server's flag alone never highlights a line that doesn't name you.
   */
  mention(li, text) {
    const me = this.name?.();
    if (!me) return false;
    const at = '@' + me.toLocaleLowerCase(), low = text.toLocaleLowerCase(), parts = [];
    let from = 0, i = low.indexOf(at);
    while (i >= 0) {
      const end = i + at.length, next = text[end];
      if ((i === 0 || /\s/.test(text[i - 1])) && (next === undefined || !/[\p{L}\p{N}_]/u.test(next))) {
        parts.push(text.slice(from, i));
        const m = document.createElement('mark');
        m.className = 'at';
        m.textContent = text.slice(i, end);
        parts.push(m);
        from = end;
      }
      i = low.indexOf(at, end);
    }
    if (!from) return false;
    li.append(...parts, text.slice(from));
    return true;
  }

  /**
   * A system-style line (class `kind`) whose parts are text, SHINY, { friend: name } (bold in the friend colour), { who: name, code }
   * (a name that opens onName's menu, like a peer's), YOU (the
   * local player: "You", or "you" mid-line), { text, color?, cls? } (bold in that colour, or that class) or { link, text } (an anchor when `link` is an
   * https URL on LINK_HOSTS (net/protocol.js safeLink), else plain text; only code and server items build these, never player text), in channel `ch`: room news and
   * joins ('roster') in Global, the rest in every channel. Answers the line.
   */
  notice(parts, kind = 'system', ch = kind === 'roster' ? 'global' : 'all') {
    if (!this.enabled) return;
    const li = document.createElement('li');
    li.className = kind;
    li.dataset.ch = ch;
    if (this.nearby && ch === 'global') {
      li.classList.add('near', 'lv');
      li.append(scopeTag('local'));
    }
    for (const p of parts) {
      if (typeof p === 'string') li.append(p);
      else {
        const b = document.createElement(p.link && safeLink(p.link) ? 'a' : 'b');
        if (p.link && b.tagName === 'A') {
          b.className = 'sys-link';
          b.href = safeLink(p.link);
          b.target = '_blank';
          b.rel = 'noopener noreferrer';
          b.textContent = p.text ?? p.link;
        } else if (p.link) {
          b.textContent = p.text ?? p.link;
        } else if (p.friend) {
          b.className = 'friend';
          b.textContent = p.friend;
        } else if (p.who) {
          b.className = 'who';
          b.textContent = p.who;
          b.dataset.code = p.code;
        } else if (p.shiny) {
          b.className = 'shiny';
          b.textContent = 'shiny';
        } else if (p.you) {
          b.className = 'you';
          b.textContent = li.childNodes.length ? 'you' : 'You';
        } else {
          b.textContent = p.text;
          b.style.color = p.color;
          if (p.cls) b.className = p.cls;
        }
        li.append(b);
      }
    }
    return this.push(li);
  }

  /**
   * Adds a line and answers it; a player's line in another channel than the one shown counts as unread there. A line
   * in a conversation tab shows only while that tab does (.cur), set before it is measured.
   */
  push(li) {
    const ch = li.dataset.ch;
    if (li.classList.contains('peer') && ch !== this.scope && Object.hasOwn(this.unread, ch)) {
      this.unread[ch]++;
      this.drawTabs();
    }
    if (isDm(ch)) li.classList.toggle('cur', ch === this.scope);
    this.log.insertBefore(li, this.countdownLine ?? null);
    while (this.log.children.length > LINES) this.log.firstChild.remove();
    clearTimeout(li.fade);
    li.classList.remove('old');
    li.fade = setTimeout(() => li.classList.add('old'), FADE);
    if (this.newest) this.sized?.unobserve(this.newest);
    this.sized?.observe((this.newest = li));
    this.follow(li.classList.contains('self'));
    return li;
  }

  /**
   * Keeps the log on its newest line while it follows: always closed, and open until the player scrolls up (pinned),
   * which only scrolling back down, a tab pick, your own line or reopening undoes. Runs on every line, and on any
   * change to the log's or the newest line's size (shown again, a resize, the keyboard, a line that grows).
   */
  follow(force = false) {
    if (force || !this.isOpen) this.pinned = true;
    if (!this.pinned) return;
    this.log.scrollTop = this.log.scrollHeight;
    this.stuck = this.log.scrollTop;
  }
}
