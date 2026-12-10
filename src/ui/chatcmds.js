// Chat commands: a chat line that starts with / runs one of these instead of reaching the room (net/chat.js run).
// Each calls the path the phone apps use (social for friends and messages, Party, the Bank form, the profile's coin
// flip, Calls, Emotes, the ping, phone/safetyacts.js), so the server's checks and the chat-safety rules apply as
// they do there. /pay and /flip only open the Bank form or the profile's coin flip filled in: the player confirms
// there. Players are found by display name (nearby, then friends; case-insensitive, longest match first, then a
// prefix), then by friend code, never a blocked one. Typing / shows the list above the input: Tab or a tap fills the
// highlighted row in, the arrows move it, Esc closes it (core/escape.js, through [data-esc-close] on #chat).
import { pushEsc, popEsc } from '../core/escape.js';
import { cleanCode, CHAT, REPORT, RT, XFER } from '../net/protocol.js';
import { money } from '../economy/format.js';
import { EMOTES } from '../player/emotedata.js';
import { safetyAct } from './phone/safetyacts.js';
import { FRIEND_ERRORS } from './phone/socialerrors.js';
import { KEEP } from '../net/chat.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/chatcmds.css', document.baseURI).href;
document.head.append(styles);

const ROWS = 7;
const NAMES_SHOWN = 12;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const low = (s) => String(s || '').toLocaleLowerCase();
const words = (s) => String(s || '').split(/\s+/).filter(Boolean);

/** Cents from "5", "$5" or "5.50", or 0. */
export function cents(s) {
  const m = /^\$?(\d{1,7}(?:\.\d{1,2})?)$/.exec(String(s || ''));
  return m ? Math.round(Number(m[1]) * 100) : 0;
}

/**
 * The player at the start of text among people ([{ code, name }]): { hit, rest } for one, { pick, rest } when several
 * match, { miss } when none does, null for empty text. An exact name beats a prefix and a longer match a shorter one;
 * a friend code comes last.
 */
export function resolve(text, people) {
  const w = words(text);
  if (!w.length) return null;
  const named = people.map((p) => ({ p, n: low(p.name) }));
  for (const exact of [true, false]) {
    for (let k = w.length; k > 0; k--) {
      const q = low(w.slice(0, k).join(' '));
      const hits = named.filter((x) => (exact ? x.n === q : x.n.startsWith(q))).map((x) => x.p);
      if (!hits.length) continue;
      const rest = w.slice(k).join(' ');
      return hits.length === 1 ? { hit: hits[0], rest } : { pick: hits, rest };
    }
  }
  const code = cleanCode(w[0]);
  if (code) return { hit: people.find((p) => p.code === code) || { code, name: null }, rest: w.slice(1).join(' ') };
  return { miss: w[0] };
}

/**
 * ctx: { chat, social, safety, net, dms (ui/chatdms.js), people (phone/people.js), party, flip (CoinFlip), bank (the Bank app), emotes,
 * call(code), ping(), profile({ code, name, wager? }), phone(app), omw() (On my way to the newest fight call: why not, or ''), toast, tips }
 */
export function chatCommands(ctx) {
  const { chat, social, safety, net, dms, party, flip, bank, emotes, toast, tips } = ctx;
  let last = null, sel = 0, rows = [], picks = null, dismissed = false, shown = false;
  social.listen('message', (m) => { last = { code: m.from, name: m.name }; });

  const ok = (code) => !!code && code !== social.code && social.relation(code) !== 'blocked';
  const pool = (kind) => {
    const seen = new Map();
    const add = (code, name) => { if (ok(code) && name && !seen.has(code)) seen.set(code, { code, name }); };
    if (kind === 'incoming') for (const f of social.incoming) add(f.code, f.name);
    if (kind === 'player' || kind === 'peer') for (const p of net.peers.values()) add(p.code, p.name);
    if (kind === 'player' || kind === 'friend') for (const f of social.friends.values()) add(f.code, f.name);
    if (kind === 'player') for (const t of social.threads) add(t.code, t.name);
    if (kind === 'online') for (const f of social.friends.values()) if (social.online.has(f.code)) add(f.code, f.name);
    return [...seen.values()];
  };
  const named = (p) => p.name || social.name(p.code) || p.code;

  /**
   * Who an @ can name in a channel, only players this client already knows there: Nearby the players within
   * CHAT.local, Party the members, Global online friends and recent Global speakers. Never yourself or a blocked player.
   */
  const nameable = (scope) => {
    const seen = new Map();
    const add = (code, name) => { if (ok(code) && name && !seen.has(code)) seen.set(code, { code, name }); };
    if (scope === 'local') for (const p of net.peers.values()) if (ctx.people.dist(p.state?.x, p.state?.z) <= CHAT.local) add(p.code, p.name);
    if (scope === 'party') for (const m of party.members || []) add(m.code, m.name);
    if (scope === 'global') {
      for (const f of social.friends.values()) if (social.online.has(f.code)) add(f.code, f.name);
      for (const [code, name] of chat.heard) add(code, name);
    }
    return [...seen.values()];
  };
  /** Whether text has @name at a word start, ending where the name does. */
  const names = (text, name) => {
    const l = low(text), at = '@' + low(name);
    for (let i = l.indexOf(at); i >= 0; i = l.indexOf(at, i + 1)) {
      const next = text[i + at.length];
      if ((i === 0 || /\s/.test(text[i - 1])) && (next === undefined || !/[\p{L}\p{N}_]/u.test(next))) return true;
    }
    return false;
  };
  /**
   * The codes a line mentions in its channel (at most CHAT.mentions): the players picked from the list while it was
   * typed, then each typed @name that only one player in the channel has.
   */
  chat.mentionsIn = (text, scope) => {
    if (!text.includes('@') || !CHAT.scopes.includes(scope)) return [];
    const pool = nameable(scope), out = new Set(), taken = new Set();
    for (const t of chat.tagged) if (names(text, t.name) && pool.some((p) => p.code === t.code)) {
      out.add(t.code);
      taken.add(low(t.name));
    }
    for (const n of new Set(pool.map((p) => low(p.name)))) {
      if (taken.has(n) || !names(text, n)) continue;
      const hits = pool.filter((p) => low(p.name) === n);
      if (hits.length === 1 && !pool.some((p) => low(p.name) !== n && low(p.name).startsWith(n + ' ') && names(text, p.name))) out.add(hits[0].code);
    }
    return [...out].slice(0, CHAT.mentions);
  };
  /** The @name being typed at the end of v: { at, q }, or null. */
  const tail = (v) => {
    const m = /(^|\s)@([^@\n]{0,18})$/u.exec(v);
    return m && { at: m.index + m[1].length, q: m[2] };
  };
  const mentionRows = (v) => {
    const t = tail(v);
    if (!t || !CHAT.scopes.includes(chat.scope)) return [];
    const pool = nameable(chat.scope), hits = pool.filter((p) => low(p.name).startsWith(low(t.q)));
    const dup = (p) => pool.filter((x) => low(x.name) === low(p.name)).length > 1;
    return Object.assign(hits.slice(0, ROWS).map((p) => ({ label: p.name, hint: dup(p) ? p.code : social.isFriend(p.code) ? 'Friend' : '', fill: v.slice(0, t.at) + '@' + p.name + ' ', code: p.code, name: p.name })), { mention: true });
  };

  /** Offers the players a name matched as rows to pick from; the line it returns is the error. */
  const ask = (prefix, hits, rest) => {
    const dup = (p) => hits.filter((x) => low(x.name) === low(p.name)).length > 1;
    picks = Object.assign(hits.slice(0, ROWS).map((p) => ({ label: p.name, hint: dup(p) ? p.code : '', fill: prefix + (dup(p) ? p.code : p.name) + ' ' + rest })), { head: 'Which one?' });
    sel = 0;
    dismissed = false;
    queueMicrotask(update);
    return 'Which one?';
  };
  /** { hit, rest } for the player text starts with, or { err }. */
  const find = (prefix, text, kind = 'player', usage) => {
    const r = resolve(text, pool(kind));
    if (!r) return { err: usage };
    if (r.miss) return { err: "Can't find " + r.miss };
    if (r.pick) return { err: ask(prefix, r.pick, r.rest) };
    if (!ok(r.hit.code)) return { err: "Can't find " + (r.hit.name || r.hit.code) };
    return { hit: { code: r.hit.code, name: named(r.hit) }, rest: r.rest };
  };
  const online = () => (social.ready ? null : "Can't reach the server");

  /** A DM goes to its conversation tab, which chat then shows. */
  const dm = (who, body) => {
    dms.send(who, body);
    dms.show(who);
  };
  const friendAct = (act, who) => {
    const was = social.relation(who.code);
    social.act(act, who.code).then((err) => {
      if (err) return chat.system(FRIEND_ERRORS[err] || "Couldn't do that. Try again.");
      if (act !== 'decline' && social.relation(who.code) !== was && !safety.isMuted(who.code)) return;
      chat.system(act === 'decline' ? 'Declined ' + who.name : social.isFriend(who.code) ? 'Friends with ' + who.name : 'Request sent to ' + who.name);
    });
  };
  const request = (act) => (rest) => {
    const usage = '/' + act + ' [player]';
    const list = pool('incoming');
    if (!list.length) return 'No friend requests';
    if (!rest) return list.length === 1 ? friendAct(act, list[0]) : ask('/' + act + ' ', list, '');
    const r = find('/' + act + ' ', rest, 'incoming', usage);
    return r.err ?? friendAct(act, r.hit);
  };
  const amountOf = (r, usage) => {
    const [amt, ...memo] = words(r.rest);
    const c = cents(amt);
    return c ? { c, memo: memo.join(' ') } : { err: usage };
  };

  const helpLine = () => {
    const names = known().filter((c) => !c.alias).map((c) => '/' + c.name);
    chat.notice([{ text: 'Commands', color: 'var(--ui-text-strong)' }, ' ' + names.join(' ')], 'system personal');
  };

  const COMMANDS = [
    { name: 'help', args: '[command]', label: 'Commands', run: (rest) => {
      const c = rest && known().find((x) => x.name === low(rest).replace(/^\//, ''));
      if (rest && !c) return 'Unknown command /' + rest.replace(/^\//, '');
      if (c) return void chat.notice([{ text: '/' + c.name + ' ' + c.args, color: 'var(--ui-text-strong)' }, ' ' + c.label], 'system personal');
      helpLine();
    } },
    { name: 'msg', args: '<player> [text]', label: 'Message', kinds: ['player', 'text'], run: (rest) => {
      const usage = '/msg <player> [text]';
      const r = find('/msg ', rest, 'player', usage);
      if (r.err) return r.err;
      if (!r.rest) {
        dms.show(r.hit);
        return KEEP;
      }
      return online() ?? dm(r.hit, r.rest);
    } },
    { name: 'w', alias: 'msg' },
    { name: 'r', args: '<text>', label: 'Reply', run: (rest) => {
      if (!rest) return '/r <text>';
      const t = chat.dm() || last || social.threads.find((x) => x.last?.from === x.code);
      if (!t || !ok(t.code)) return 'No one to reply to';
      return online() ?? dm({ code: t.code, name: named(t) }, rest);
    } },
    { name: 'friend', args: '<player|code>', label: 'Add friend', kinds: ['player'], run: (rest) => {
      const r = find('/friend ', rest, 'player', '/friend <player|code>');
      if (r.err) return r.err;
      const rel = social.relation(r.hit.code);
      if (rel === 'friend') return 'Already friends';
      if (rel === 'outgoing') return 'Already requested';
      return online() ?? friendAct(rel === 'incoming' ? 'accept' : 'add', r.hit);
    } },
    { name: 'accept', args: '[player]', label: 'Accept request', kinds: ['incoming'], run: request('accept') },
    { name: 'decline', args: '[player]', label: 'Decline request', kinds: ['incoming'], run: request('decline') },
    { name: 'party', args: '[invite <player> | leave]', label: 'Party', kinds: ['sub', 'peer'], run: (rest) => {
      const [sub = '', ...tail] = words(rest);
      if (!sub) return void ctx.phone('party');
      if (low(sub) === 'leave') return party.id ? void party.leave() : 'You are not in a party';
      if (low(sub) !== 'invite') return '/party [invite <player> | leave]';
      if (!party.ready) return 'Parties need you online';
      if (party.id && !party.leading) return 'Only the leader can invite';
      if (!party.canInvite) return 'Party is full';
      const r = find('/party invite ', tail.join(' '), 'peer', '/party invite <player>');
      if (r.err) return r.err;
      if (party.has(r.hit.code)) return r.hit.name + ' is in your party';
      party.invite(r.hit.code);
    } },
    { name: 'pay', args: '<player> <amount> [memo]', label: 'Send money', kinds: ['friend', 'text'], run: (rest) => {
      const usage = '/pay <player> <amount> [memo]';
      const r = find('/pay ', rest, 'player', usage);
      if (r.err) return r.err;
      if (!social.isFriend(r.hit.code)) return 'Friends only';
      const a = amountOf(r, usage);
      if (a.err) return a.err;
      if (a.c < XFER.min || a.c > XFER.max) return money(XFER.min) + ' to ' + money(XFER.max);
      bank.compose(r.hit.code, 'send', { c: a.c, memo: a.memo.slice(0, XFER.memo) });
      ctx.phone('bank');
    } },
    { name: 'flip', args: '<player> <amount>', label: 'Coin flip', kinds: ['friend', 'text'], run: (rest) => {
      const usage = '/flip <player> <amount>';
      const r = find('/flip ', rest, 'player', usage);
      if (r.err) return r.err;
      const a = amountOf(r, usage);
      if (a.err) return a.err;
      const why = flip.refuse(r.hit.code, a.c);
      if (why) return why;
      ctx.profile({ code: r.hit.code, name: r.hit.name, wager: a.c });
    } },
    { name: 'call', args: '<friend>', label: 'Call', kinds: ['online'], run: (rest) => {
      const r = find('/call ', rest, 'player', '/call <friend>');
      if (r.err) return r.err;
      if (!social.isFriend(r.hit.code)) return 'Friends only';
      if (!social.online.has(r.hit.code)) return r.hit.name + ' is offline';
      ctx.call(r.hit.code);
    } },
    { name: 'profile', args: '<player>', label: 'Profile', kinds: ['player'], run: (rest) => {
      const r = find('/profile ', rest, 'player', '/profile <player>');
      if (r.err) return r.err;
      ctx.profile({ code: r.hit.code, name: r.hit.name });
    } },
    { name: 'who', args: '', label: "Who's around", run: () => who() },
    { name: 'ping', args: '', label: 'Ping where you look', run: () => void queueMicrotask(ctx.ping) },
    { name: 'omw', args: '', label: 'On my way to the fight call', run: () => ctx.omw() || undefined },
    ...EMOTES.map((e) => ({ name: e.id, args: '', label: e.name, emote: true, run: () => {
      if (!emotes.ready()) return "Can't emote right now";
      emotes.play(e.id);
    } })),
    { name: 'mute', args: '<player>', label: 'Mute or unmute', kinds: ['player'], run: (rest) => {
      const r = find('/mute ', rest, 'player', '/mute <player>');
      if (r.err) return r.err;
      safetyAct('mute', r.hit.code, { safety, social, toast });
      chat.system((safety.isMuted(r.hit.code) ? 'Muted ' : 'Unmuted ') + r.hit.name);
    } },
    { name: 'block', args: '<player>', label: 'Block', kinds: ['player'], run: (rest) => {
      const r = find('/block ', rest, 'player', '/block <player>');
      if (r.err) return r.err;
      if (online()) return online();
      safetyAct('block', r.hit.code, { safety, social, toast }).then(() => { if (social.relation(r.hit.code) === 'blocked') chat.system('Blocked ' + r.hit.name); });
    } },
    { name: 'report', args: '<player> <reason> [note]', label: 'Report', kinds: ['player', 'reason', 'text'], run: (rest) => {
      const r = find('/report ', rest, 'player', '/report <player> <reason> [note]');
      if (r.err) return r.err;
      const [word = '', ...note] = words(r.rest);
      const reason = word && Object.keys(REPORT.reasons).find((k) => k.startsWith(low(word)) || low(REPORT.reasons[k]).startsWith(low(word)));
      if (!reason) return 'Reason: ' + Object.keys(REPORT.reasons).join(', ');
      if (reason === 'other' && !note.length) return 'Add a note for other';
      if (safety.reported.has(r.hit.code)) return 'Already reported';
      const why = { reason, note: note.join(' ').slice(0, REPORT.noteMax) };
      safetyAct('report', r.hit.code, { safety, social, toast, pick: async () => why });
    } },
  ];
  const USAGE = { p: { name: 'p', args: '<text>', label: 'Party chat' } };
  const byName = new Map(COMMANDS.map((c) => [c.name, c]));
  for (const c of COMMANDS) {
    const run = c.alias ? byName.get(c.alias).run : c.run;
    if (c.alias) Object.assign(c, { args: byName.get(c.alias).args, label: byName.get(c.alias).label, kinds: byName.get(c.alias).kinds });
    chat.command(c.name, run);
  }
  const known = () => [...COMMANDS, ...Object.values(USAGE).filter((u) => chat.commands?.has(u.name))];

  /** /who: the players Nearby lists within view, then your online friends, by name only. */
  function who() {
    const list = (title, names) => chat.notice([{ text: title + ' · ' + names.length, color: 'var(--ui-text-strong)' }, names.length ? ' ' + names.slice(0, NAMES_SHOWN).join(', ') + (names.length > NAMES_SHOWN ? ' +' + (names.length - NAMES_SHOWN) : '') : ''], 'system personal');
    const near = [];
    if (net.status !== 'off') for (const p of net.peers.values()) {
      if (p.code && (p.code === social.code || social.relation(p.code) === 'blocked' || social.relation(p.code) === 'friend')) continue;
      if (ctx.people.dist(p.state?.x, p.state?.z) <= RT.view) near.push(p.name || 'Player');
    }
    const friends = [...social.friends.values()].filter((f) => social.online.has(f.code)).map((f) => f.name || 'Player');
    list('Within ' + RT.view + ' m', near.sort((a, b) => a.localeCompare(b)));
    list('Friends online', friends.sort((a, b) => a.localeCompare(b)));
  }

  /** The rows for the line so far: commands while the name is typed, then what the argument at the end can be. */
  const suggest = (v) => {
    if (!v.startsWith('/')) return mentionRows(v);
    const m = /^\/(\S*)(\s?)([^]*)$/.exec(v);
    if (!m[2]) return known().filter((c) => c.name.startsWith(low(m[1]))).map((c) => ({ label: '/' + c.name, args: c.args, hint: c.label, fill: '/' + c.name + (c.args ? ' ' : '') }));
    const c = known().find((x) => x.name === low(m[1]));
    let at = 1 + m[1].length + 1, tail = m[3];
    for (const kind of c?.kinds || []) {
      const opts = kind === 'sub' ? [{ name: 'invite' }, { name: 'leave' }] : kind === 'reason' ? Object.keys(REPORT.reasons).map((k) => ({ name: k, hint: REPORT.reasons[k] })) : kind === 'text' ? null : pool(kind);
      if (!opts) return [];
      const done = opts.filter((o) => low(tail).startsWith(low(o.name) + ' ')).sort((a, b) => b.name.length - a.name.length)[0];
      const code = !done && /\s/.test(tail) && cleanCode(words(tail)[0]);
      if (done || code) {
        const used = done ? done.name.length + 1 : tail.indexOf(words(tail)[0]) + words(tail)[0].length + 1;
        at += used;
        tail = tail.slice(used);
        if (kind === 'sub' && low(done?.name) !== 'invite') return [];
        continue;
      }
      return opts.filter((o) => low(o.name).startsWith(low(tail))).slice(0, ROWS).map((o) => ({ label: o.name, hint: o.hint || (social.isFriend(o.code) ? 'Friend' : ''), fill: v.slice(0, at) + o.name + ' ' }));
    }
    return [];
  };

  const el = document.createElement('div');
  el.className = 'chat-cmds';
  el.setAttribute('role', 'listbox');
  el.hidden = true;
  chat.root.append(el);

  const hide = () => {
    if (!shown) return false;
    shown = false;
    el.hidden = true;
    chat.root.removeAttribute('data-esc-close');
    popEsc(onEsc);
    return true;
  };
  const onEsc = () => {
    dismissed = true;
    picks = null;
    return hide();
  };
  function update() {
    const v = chat.input.value;
    const next = chat.isOpen && !dismissed ? picks || suggest(v) : [];
    if (!next.length) return void hide();
    const same = next.length === rows.length && next.every((r, i) => r.fill === rows[i].fill);
    if (!same) sel = 0;
    rows = next;
    el.innerHTML = (rows.head ? '<p class="cc-head">' + esc(rows.head) + '</p>' : '') + rows.map((r, i) => '<button type="button" role="option" class="cc-row' + (i === sel ? ' on' : '') + '" aria-selected="' + (i === sel) + '" data-i="' + i + '"><b>' + esc(r.label) + '</b>' +
      (r.args ? '<span class="cc-args">' + esc(r.args) + '</span>' : '') + (r.hint ? '<small>' + esc(r.hint) + '</small>' : '') + '</button>').join('');
    el.style.setProperty('--cc-input', chat.input.offsetHeight + 'px');
    if (shown) return;
    shown = true;
    el.hidden = false;
    chat.root.setAttribute('data-esc-close', '');
    pushEsc(onEsc);
  }
  const fill = (i) => {
    const r = rows[i];
    if (!r) return;
    picks = null;
    if (r.code) chat.tagged.push({ code: r.code, name: r.name });
    chat.input.value = r.fill;
    chat.input.focus({ preventScroll: true });
    chat.input.setSelectionRange(r.fill.length, r.fill.length);
    update();
  };
  const move = (d) => {
    sel = (sel + d + rows.length) % rows.length;
    el.querySelectorAll('.cc-row').forEach((b, i) => { b.classList.toggle('on', i === sel); b.setAttribute('aria-selected', String(i === sel)); });
    el.querySelector('.cc-row.on')?.scrollIntoView({ block: 'nearest' });
  };

  chat.input.addEventListener('input', () => {
    picks = null;
    dismissed = false;
    update();
  });
  chat.input.addEventListener('focus', () => { if (chat.isOpen) tips?.show('chatcmds'); });
  chat.edited = () => {
    picks = null;
    dismissed = false;
    update();
  };
  chat.completing = () => shown && (rows.mention ? 'mention' : true);
  chat.keys = (e) => {
    if (e.code === 'Tab' && shown && (chat.input.value.startsWith('/') || rows.mention)) {
      e.preventDefault();
      fill(sel);
      return true;
    }
    if (!shown || (e.code !== 'ArrowDown' && e.code !== 'ArrowUp')) return false;
    e.preventDefault();
    move(e.code === 'ArrowDown' ? 1 : -1);
    return true;
  };
  const keep = chat.keepOpen;
  chat.keepOpen = (to) => (!!to && el.contains(to)) || !!keep?.(to);
  const press = (e) => e.preventDefault();
  el.addEventListener('pointerdown', press);
  el.addEventListener('mousedown', press);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]');
    if (b) fill(Number(b.dataset.i));
  });
  return { suggest, update };
}
