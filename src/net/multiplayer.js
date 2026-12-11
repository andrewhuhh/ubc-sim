import { createNet, roomFromUrl } from './net.js';
import { shareInvite, renewInvite } from './invite.js';
import { armButton } from '../ui/kit/arm.js';
import { NW_PART } from '../ui/kit/worth.js';
import { RemotePlayers } from './players.js';
import { ChatSafety } from './chatsafety.js';
import { GAIT, STANCE_BYTE, WALL_BYTE, FLOOR_BYTE } from '../player/posedata.js';
import { Chat, YOU, SHINY, cleanText } from './chat.js';
import { NEWS, CHAT } from './protocol.js';
import { HUB } from '../interiors/hubdata.js';
import { BAN_LINES } from './banlines.js';
import { account, onAccount } from './account.js';
import { money } from '../economy/wallet.js';
import { BY_ID as FISH, TIERS, TIER_INK, fmtKg } from '../activities/fishing/fishloot.js';
import { ZONES } from '../activities/fishing/fishzones.js';
import { BY_ID as FUNGI, RARITY } from '../activities/foraging/fungiloot.js';
import { fabledNotice } from '../activities/fishing/fabled.js';
import { COURSES } from '../activities/races/coursedata.js';
import { ZONES as FIGHT_ZONES } from '../activities/ballfight/fightzones.js';
import { SKY } from '../core/skydata.js';
import { forceSky } from '../core/gametime.js';
import { now as serverNow } from '../core/realtime.js';
import { generatedName } from './autoname.js';

const STATUS = {
  off: 'Off',
  connecting: 'Connecting…',
  online: 'Online',
  local: 'Only tabs in this browser',
  offline: 'Cannot reach other players, retrying',
};

const $ = (id) => document.getElementById(id);
const LOSS = 'var(--ui-down-hi)';

/** "A joined", "A and B joined", "A, B and 3 others joined", as parts (names are strings or { friend }). */
function phrase(shown, n, verb) {
  const rest = n - shown.length;
  const parts = [];
  shown.forEach((p, i) => {
    if (i) parts.push(i === shown.length - 1 && !rest ? ' and ' : ', ');
    parts.push(p);
  });
  parts.push(rest ? ' and ' + rest + (rest === 1 ? ' other ' : ' others ') + verb : ' ' + verb);
  return parts;
}

const names = (list, n, verb) => phrase(list.slice(0, n > 3 ? 2 : 3), n, verb).join('');

export class Multiplayer {
  constructor({ scene, look, enabled, chat, unfiltered, announce, feed, notify, toast, joined = (t) => toast(t), tips, onChatClose, build }) {
    this.code = roomFromUrl();
    this.net = createNet({ room: this.code ? 'room-' + this.code : 'world', look, enabled, build });
    this.players = new RemotePlayers(scene, this.net, $('labels'));
    this.look = look;
    this.toast = toast;
    let named = account.name;
    onAccount((a) => {
      if (a.name === named) return;
      named = a.name;
      this.net.setProfile(this.look);
    });
    this.safety = new ChatSafety({ unfiltered });
    this.players.muted = (id) => this.safety.isMuted(this.net.peers.get(id)?.code);
    this.safety.onMute((code, on) => {
      if (on) for (const p of this.net.peers.values()) if (p.code === code) this.players.hush(p.id);
    });
    this.chat = new Chat({ net: this.net, players: this.players, safety: this.safety, enabled: chat, name: () => this.look.name, onClose: onChatClose, tips });
    this.count = -1;
    this.announce = announce;
    /** The local player's friend code, which feed lines about them carry (main.js wires it to social). */
    this.me = () => null;
    /** Called when the Region's room-wide Discord invite item arrives (ui/discordshout.js). */
    this.onInvite = null;
    this.net.on('join', (p, why) => { if (this.announce && this.net.kind !== 'relay' && why !== 'near') notify(p.name + ' joined'); });
    this.joined = joined;
    this.net.on('roster', (news, id) => { if (!id && news) this.rosterNews(news); });
    this.feedOn = feed;
    this.net.on('feed', (items, id) => {
      if (id || !Array.isArray(items)) return;
      for (const it of items.slice(0, 8)) if (it?.k === 'invite') this.onInvite?.();
      else if (this.feedOn || it?.k === 'fabled' || it?.k === 'fightwin' || it?.k === 'ban' || it?.k === 'sky') this.feedLine(it);
    });
    this.net.on('status', () => this.render());
    $('mp-room').textContent = this.code ? 'Private: ' + this.code : 'World';
    $('btn-invite').addEventListener('click', () => shareInvite({ toast, room: this.code }));
    armButton($('btn-invite-new'), 'End the old link?').addEventListener('click', () => renewInvite({ toast, room: this.code }));
    this.render();
  }

  setEnabled(on) {
    this.net.setEnabled(on);
    this.render();
  }

  setLook(look) {
    this.look = look;
    this.net.setProfile(look);
  }

  setAnnounce(on) {
    this.announce = on;
  }

  setFeed(on) {
    this.feedOn = on;
  }

  /** A player's name as a chat part: YOU for the local player, highlighted when they are a friend. */
  who(name, code) {
    if (code && code === this.me()) return YOU;
    const n = cleanText(name).slice(0, 18) || generatedName(code);
    return this.players.isFriend(code) ? { friend: n } : n;
  }

  /** One dimmed chat line for a region feed item: a catch (fish name in its tier colour), a Rare or better mushroom found, a casino win, a coin flip duel win, a frenzy, a race win, a ball fight round won, a newsletter out or an all-time record; a Fabled telegraph, a ball fight round won (fightwin) and a ban notice (net/banlines.js) are full system lines and show even with the feed off, and so does a rare sky event starting (sky; a forced one, f, is laid over the schedule too). */
  feedLine(it) {
    const chat = this.chat, M = Multiplayer.prototype;
    chat.nearby = !!it && M.nearTrigger.call(this, it.code);
    try {
      M.feedBody.call(this, it);
    } finally {
      chat.nearby = false;
    }
  }

  /** Whether the player who triggered a feed item (friend code) is within Nearby chat range of you, you included, and not muted: the item then shows in Nearby too. */
  nearTrigger(code) {
    if (!code || !this.at || this.safety.isMuted(code)) return false;
    if (code === this.me()) return true;
    for (const p of this.net.peers.values()) {
      const s = p.state;
      if (p.code === code && s) return Math.hypot(s.x - this.at.x, s.z - this.at.z) <= CHAT.local && Math.abs(s.y - this.at.y) <= HUB.hear;
    }
    return false;
  }

  feedBody(it) {
    if (!it || typeof it !== 'object') return;
    if (it.k === 'fabled') {
      const parts = fabledNotice(it.st, this.who(it.name, it.code), it.id, ZONES[it.zone]?.name);
      if (parts) this.chat.notice(parts, 'system fabled');
      return;
    }
    if (it.k === 'ban') {
      const line = BAN_LINES[it.n];
      if (!line) return;
      const name = cleanText(it.name).slice(0, 18) || 'A student';
      const [pre, post = ''] = line.split('{name}');
      this.chat.notice([pre, { text: name, color: LOSS }, post], 'system');
      this.toast?.(pre + name + post, 6000);
      return;
    }
    if (it.k === 'sky') {
      const e = SKY.events[it.id];
      if (!e) return;
      if (it.f) forceSky([{ id: it.id, start: it.start, end: it.end }], true);
      if (!it.off && !(it.end <= serverNow())) this.chat.notice([{ text: e.label, color: e.color }, ' · ' + e.hint], 'roster');
      return;
    }
    if (it.k === 'frenzy') {
      const f = FISH[it.id], z = ZONES[it.zone];
      if (f && z) this.chat.notice([TIERS[f.tier] + ' frenzy: ', { text: f.name, color: TIER_INK[f.tier] }, ' off ' + z.name], 'roster');
      return;
    }
    if (it.k === 'fightwin' && FIGHT_ZONES[it.z] && Number.isSafeInteger(it.kos) && Number.isSafeInteger(it.n)) {
      this.chat.notice([this.who(it.name, it.code), ' won the fight at ' + FIGHT_ZONES[it.z].name + ' · ' + it.kos + ' KOs, ' + it.n + ' fighters'], 'system');
      return;
    }
    if (it.k === 'issue' && Number.isSafeInteger(it.n)) {
      this.chat.notice([it.tally ? 'The midweek tally is out' : 'Newsletter No. ' + it.n + ' is out'], 'roster');
      return;
    }
    const who = this.who(it.name, it.code);
    if (it.k === 'record' && it.rec === 'rich' && Number.isSafeInteger(it.c)) {
      this.chat.notice([who, (who === YOU ? ' are' : ' is') + ' the richest ever: ' + money(it.c), NW_PART], 'roster');
    } else if (it.k === 'record' && it.rec === 'fish' && FISH[it.id] && it.kg > 0 && it.kg < 1000) {
      const f = FISH[it.id];
      this.chat.notice([who, ' landed the biggest fish ever: ', { text: f.name, color: TIER_INK[f.tier] }, ' · ' + fmtKg(it.kg)], 'roster');
    } else if (it.k === 'fish' && FISH[it.id]) {
      const f = FISH[it.id];
      const fish = (it.shiny ? [SHINY, ' '] : []).concat({ text: f.name, color: TIER_INK[f.tier] });
      if (it.amb) return this.chat.notice([who, ' landed the ', ...fish, who === YOU ? ' that ambushed your catch' : ' that ambushed their catch'], 'roster');
      const a = it.shiny ? ' caught a ' : /^[aeiou]/i.test(f.name) ? ' caught an ' : ' caught a ';
      this.chat.notice([who, a, ...fish].concat(it.kg > 0 && it.kg < 1000 ? ' · ' + fmtKg(it.kg) : []), 'roster');
    } else if (it.k === 'forage' && FUNGI[it.id]) {
      const f = FUNGI[it.id], a = f.tier === 3 ? ' found the ' : /^[aeiou]/i.test(f.name) ? ' found an ' : ' found a ';
      this.chat.notice([who, a, { text: f.name, color: TIER_INK[RARITY[f.tier]] }].concat(it.kg > 0 && it.kg < 100 ? ' · ' + fmtKg(it.kg) : []), 'roster');
    } else if (it.k === 'derby' && FISH[it.id] && it.kg > 0 && it.kg < 1000) {
      const f = FISH[it.id];
      this.chat.notice([who, who === YOU ? ' lead the derby: ' : ' leads the derby: ', { text: f.name, color: TIER_INK[f.tier] }, ' · ' + fmtKg(it.kg)], 'roster');
    } else if (it.k === 'win' && Object.values(NEWS.games).includes(it.game) && Number.isSafeInteger(it.c)) {
      this.chat.notice([who, ' won ' + money(it.c) + ' at ' + it.game.toLowerCase()], 'roster');
    } else if (it.k === 'loss' && Object.values(NEWS.games).includes(it.game) && Number.isSafeInteger(it.c)) {
      this.chat.notice([who, ' lost ', { text: money(it.c), color: LOSS }, it.game === NEWS.games.flip ? ' in a coin flip' : ' at ' + it.game.toLowerCase()], 'roster');
    } else if (it.k === 'race' && Number.isSafeInteger(it.ms) && Number.isSafeInteger(it.n)) {
      const route = COURSES.find((t) => t.id === it.r);
      if (!route) return;
      const s = it.ms / 1000, m = Math.floor(s / 60);
      this.chat.notice([who, ' won the ' + route.name + ' in ' + m + ':' + (s - m * 60).toFixed(1).padStart(4, '0') + ' · ' + it.n + ' racers'], 'roster');
    } else if (it.k === 'fightround' && FIGHT_ZONES[it.z] && Number.isSafeInteger(it.kos) && Number.isSafeInteger(it.n)) {
      this.chat.notice([who, ' won the fight at ' + FIGHT_ZONES[it.z].name + ' · ' + it.kos + ' KOs, ' + it.n + ' fighters'], 'roster');
    } else if (it.k === 'flip' && Number.isSafeInteger(it.c)) {
      this.chat.notice([who, ' won ' + money(it.c) + ' in a coin flip' + (it.who ? ' against ' : '')].concat(it.who ? [this.who(it.who, it.wc)] : []), 'roster');
    }
  }

  /** The players on one roster side ({ n, names: [[name, code], ...] }), marked when they are friends. */
  people(side) {
    if (!side || !Array.isArray(side.names)) return [];
    return side.names.filter(Array.isArray).map(([name, code]) => ({ code, name: cleanText(name).slice(0, 18) || generatedName(code), friend: this.players.isFriend(code) }));
  }

  /** A region roster event: the friends-joined toast (joined(line, [{ code, name }]), which carries Wave), then (with join alerts on) the first-time and join lines. A leave side (older servers) shows nothing. */
  rosterNews(news) {
    const friends = this.people(news.join).filter((p) => p.friend);
    if (friends.length) this.joined(names(friends.map((p) => p.name), friends.length, 'joined'), friends);
    if (!this.announce) return;
    const first = new Set(this.firsts(news.first).map((p) => p.code));
    const rest = first.size && news.join ? { n: (news.join.n | 0) - first.size, names: news.join.names?.filter?.((w) => !first.has(w?.[1])) } : news.join;
    this.roster(this.people(rest), rest?.n, 'joined');
  }

  /**
   * The Global line for a roster's `first` side (first-ever entries, server/funnel.js firstEntry): up to two names a
   * profile opens from (net/chat.js .who), or "N new players" for three or more. Returns the side's players.
   */
  firsts(side) {
    const list = Array.isArray(side?.names) ? side.names.filter((w) => Array.isArray(w) && typeof w[1] === 'string' && w[1]) : [];
    const people = list.map(([name, code]) => ({ name: cleanText(name).slice(0, 18) || generatedName(code), code }));
    const n = Math.max(people.length, side?.n | 0);
    if (!people.length) return people;
    const shown = n < 3 ? people.map((p) => ({ who: p.name, code: p.code })) : [n + ' new players'];
    this.chat.notice(phrase(shown, shown.length, 'joined for the first time'), 'roster first', 'global');
    return people;
  }

  /** One dimmed chat-feed line for a roster side: friends first, then "and N others". */
  roster(people, n, verb) {
    if (!people.length) return;
    const friends = people.filter((p) => p.friend).slice(0, 2);
    const shown = friends.length ? friends : people.slice(0, 1);
    n = Math.max(people.length, n | 0);
    if (n === shown.length + 1 && people.length === n) shown.push(people.find((p) => !shown.includes(p)));
    this.chat.notice(phrase(shown.map((p) => (p.friend ? { friend: p.name } : p.name)), n, verb), 'roster');
  }

  setChat(on) {
    this.chat.setEnabled(on);
  }

  openChat(text) {
    return this.chat.open(text);
  }

  render() {
    const status = this.net.status;
    const n = this.net.peers.size + 1;
    $('mp-status').textContent = status === 'online' && this.net.kind === 'p2p' ? 'Online, peer-to-peer' : STATUS[status] || status;
    this.count = n;
  }

  update(dt, camera, P, bikeSpeed, state, act, tilt, light) {
    const hs = Math.hypot(P.vel.x, P.vel.z);
    const G = P.posed && GAIT[P.posed];
    const floor = G?.[0] === 'floorSit';
    const mode = floor ? 'sit' : G ? G[0] : P.study ? 'study' : P.driving ? 'drive' : P.seat ? 'sit' : P.riding ? 'ride' : P.wallrun ? 'wallrun' : P.climbing ? 'climb' : P.swimming ? 'swim' : !P.grounded ? 'air' : hs > 0.3 ? 'walk' : 'idle';
    const speed = G ? G[1] : P.driving ? Math.abs(P.driving.speed) : P.riding ? bikeSpeed : P.wallrun ? P.vel.length() : P.climbing ? Math.abs(P.climbSide) : hs;
    const pose = floor ? FLOOR_BYTE : mode === 'sit' ? (P.seat && !G ? 1 : 0) : G?.[2] ? STANCE_BYTE[G[2]] : !G && P.wallrun ? (P.wallrun > 0 ? WALL_BYTE.right : WALL_BYTE.left) : P.study ? (P.study === 'book' ? 1 : 0) | (P.studyDesk ? 2 : 0) : P.slide > 0.5 ? 2 : P.crouch > 0.5 ? 1 : 0;
    this.net.update(dt, { x: P.pos.x, y: P.pos.y, z: P.pos.z, heading: P.heading, mode, speed, drive: P.driving ? P.driving.net : P.deck || null, pose, act, tilt, light });
    this.at = P.pos;
    if (state !== 'play') this.chat.close();
    this.players.update(dt, camera, P.pos, state !== 'intro', P);
    if (this.net.peers.size + 1 !== this.count) this.render();
  }
}
