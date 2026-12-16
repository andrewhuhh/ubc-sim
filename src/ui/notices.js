// Actionable notifications: a note about something the player can answer carries acts, its one-tap answers (Accept,
// Join, Reply, Answer, Open). The phone draws them on its banner and tray rows (ui/phone/phone.js), and while the phone
// is away the HUD toast carries them. The newest note on screen takes the interact key whenever no world target has an
// E action (resolveTarget in main.js), and its first act shows that key while it holds it. Every answer re-checks its
// note first (stale) and says why it can't run instead of acting on a withdrawn request, an expired invite or an
// ended call. A question (ask) shows every answer plain and never takes E, so no answer is favoured or picked by
// accident. The builders below turn each source's event into a note; one from another player (a message, a friend
// request, a wave, a party or room invite, a call) is `social`, which lights the tab icon's dot (ui/tabicon.js).
import { bindings as K, keyName, norm } from '../core/bindings.js';
import { ownsEsc, WORLD_ESC } from '../core/escape.js';
import { TOUCH } from '../core/quality.js';
import { PARTY } from '../net/protocol.js';
import { canShortcut, pressShortcut, setShortcut } from './kit/shortcut.js';
import { WAVE_ERRORS } from './phone/socialerrors.js';
import { phoneShortcutReserved } from './phone/shortcuts.js';

const SHOW_MS = 6000;
const SAY_MS = 2200;
const FRIEND_ERRORS = { rate_limited: 'Too many requests. Try later.', friends_full: 'Your friends list is full.' };
const WORLD = phoneShortcutReserved('').concat('chat', 'command');
const OTHER = WORLD.filter((id) => id !== 'interact');
const blocked = (code, reserved) => reserved.some((id) => id === code || K.is(code, id));
const interact = (code) => !['Shift', 'Ctrl', 'Meta', 'Alt'].includes(code) && !blocked(code, OTHER);
const enabled = (b) => !b.matches(':disabled') && !b.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"]') && (document.activeElement === document.body || document.activeElement === b);
const modified = (e) => e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey;

function choice(button, digit, reserved) {
  const conflicts = reserved && enabled(button) ? ['Digit' + digit, 'Numpad' + digit].filter((code) => blocked(code, reserved)) : null;
  const spec = conflicts && [digit, ...conflicts].join(' ');
  if (button.dataset.shortcut !== (spec || undefined)) setShortcut(button, spec && digit, conflicts || []);
}

/** The note's one HUD line: `line` when given (text or toast parts), else "from: text" or its label. */
const lineOf = (n) => n.line ?? (n.from ? n.from + ': ' + n.text : n.label);

export class Notices {
  /**
   * ctx: { phone, el: the HUD toast, toast(text, ms), out: () => bool (the phone is held out), open(app, topic),
   * ready: () => bool (the game is in play), hudFree: () => bool (the HUD can take a note now) }
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.top = null;
    this.later = [];
    this.hudQueue = [];
    this.hudNotes = new WeakMap();
    this.hudShowing = null;
    Object.assign(ctx.phone.ctx, {
      answer: (n, i) => this.answer(n, i),
      attach: (el, n, close) => this.attach(el, n, close),
      bannerActs: (n, reserved) => this.bannerActs(n, reserved),
    });
    ctx.el.addEventListener('click', (e) => {
      const t = this.live;
      if (t?.el === ctx.el && t.note.open && !e.target.closest('.note-acts, .ui-x')) this.go(t.note.open, t.note);
    }, true);
  }

  /**
   * Adds note to the phone's tray (with a buzz) and shows it: on the phone's banner while it is out, else on the HUD toast.
   * Before play (the title's phone, onboarding) it waits until the HUD is free in play (update), where its answers can open what they name.
   */
  post(note) {
    if (!(this.ctx.ready?.() ?? true)) return void this.later.push(note);
    this.ctx.phone.notify(note);
    if (!this.ctx.out()) this.show(note);
  }

  derbyStart(label) {
    const note = openNote({ icon: 'trophy', label, ask: true, open: ['derby'] }, 'Open derby');
    if (this.ctx.out()) this.ctx.phone.flash(note);
    else this.show(note);
  }

  /**
   * A HUD-only note (a level reached): never on the phone, it waits until the HUD is free in play, shows on the HUD
   * toast, and calls shown(as shown) once the player had it: Open, the close chip, or its time running out. One pushed
   * off the toast by another toast or note within SAY_MS (or while the tab was hidden), or whose Open can't open now
   * (ctx.open answers false: a study session or the knock cam took the player), waits again. The queue keeps the note
   * object, so its owner may update it meanwhile; one updated while it showed shows again after shown.
   */
  hud(note, shown) {
    if (this.hudNotes.has(note)) return;
    const w = { note, shown };
    this.hudNotes.set(note, w);
    this.hudQueue.push(w);
  }

  /** Each frame: settles the HUD-only note on the toast, then, once the HUD is free in play, posts the next note that waited for play or shows the next HUD-only note. */
  update() {
    const s = this.hudShowing;
    if (s) {
      if (document.hidden) s.away = true;
      const pushed = !s.note.done && !s.box.isConnected;
      if (pushed && (s.away || performance.now() - s.at < SAY_MS)) {
        this.hudShowing = null;
        this.hudQueue.unshift(s);
      } else if (pushed || s.note.done || this.ctx.el.hidden) this.settle(s);
      else return;
    }
    if ((!this.later.length && !this.hudQueue.length) || !(this.ctx.hudFree?.() ?? (!this.ctx.out() && !this.live))) return;
    while (this.later.length) {
      const n = this.later.shift();
      if (!n.stale?.()) return this.post(n);
    }
    const w = this.hudQueue.shift();
    if (!w) return;
    w.note.done = false;
    this.show(w.note);
    Object.assign(w, { box: this.top.box, at: performance.now(), away: document.hidden, as: { ...w.note } });
    this.hudShowing = w;
  }

  settle(w) {
    this.hudShowing = null;
    w.shown?.(w.as);
    if (w.note.label === w.as.label) return void this.hudNotes.delete(w.note);
    this.hudQueue.unshift(w);
  }

  /** Shows note on the HUD toast only, for news the tray doesn't keep. */
  show(note) {
    this.ctx.toast(lineOf(note), note.acts ? SHOW_MS : undefined);
    this.ctx.el.classList.toggle('ui-crit', !!note.crit);
    if (note.acts) this.attach(this.ctx.el, note, () => { this.ctx.el.hidden = true; });
  }

  /** Puts note's acts on el (the HUD toast or the phone banner) and makes it the newest note on screen. */
  attach(el, note, close) {
    this.clearKeys();
    let body;
    if (!TOUCH && el === this.ctx.el && note.open) {
      body = document.createElement('button');
      body.type = 'button';
      body.className = 'note-open';
      body.append(...(el.childNodes ?? el.children));
      el.replaceChildren(body);
    }
    const box = document.createElement('span');
    box.className = note.ask ? 'note-acts ask' : 'note-acts';
    box.innerHTML = note.acts.map((a, i) => '<button type="button" class="ui-btn sm note-act ' + (i || note.ask ? 'ghost' : 'primary') + '" data-i="' + i + '"><span></span></button>').join('');
    note.acts.forEach((a, i) => { box.children[i].lastChild.textContent = a.label; });
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      e.stopPropagation();
      if (b) this.answer(note, +b.dataset.i);
    });
    el.append(box);
    this.top = { note, el, box, body, close };
  }

  /** The newest note still on screen and answerable, or null; one on the phone's banner only while the phone is out. */
  get live() {
    const t = this.top;
    return t && t.box.isConnected && !t.el.hidden && !t.note.done && (t.el === this.ctx.el || this.ctx.out()) ? t : null;
  }

  /** The interact target for resolveTarget when nothing in the world shows a prompt: E answers the newest note, or null. */
  target() {
    const t = this.live;
    return t && !t.note.ask && this.owner(t) && enabled(t.box.children[0]) ? { key: 'notice', notice: t } : null;
  }

  clearKeys() {
    const t = this.top;
    if (!t?.keys) return;
    for (const button of t.keys) setShortcut(button, null);
    t.keys = null;
  }

  owner(t) {
    const { phone } = this.ctx;
    if (!t || !document.hasFocus() || phone.ctx.shortcutBusy?.() || !K.live('weapon1') || t.note.stale?.()) return null;
    const banner = t.el !== this.ctx.el;
    if (banner !== this.ctx.out() || (banner && (phone.trayOn || phone.drag.moved || phone.bannerNote !== t.note))) return null;
    const owner = banner ? this.ctx.phoneEsc?.() : WORLD_ESC;
    return ownsEsc(owner) ? owner : null;
  }

  bannerActs(note, reserved) {
    const t = this.live;
    if (TOUCH || !t || t.el === this.ctx.el) return null;
    t.reserved = note === t.note && reserved && this.owner(t) ? WORLD.concat(reserved) : null;
    this.choices(t, t.reserved);
    return t.reserved ? t.box : null;
  }

  choices(t, reserved) {
    t.keys ??= t.body ? [t.body, ...t.box.children] : [...t.box.children];
    if (t.body) choice(t.body, '9', reserved);
    for (let i = t.note.ask ? 0 : 1; i < t.box.children.length; i++) {
      choice(t.box.children[i], t.note.ask ? String(4 + i) : '8', reserved);
    }
  }

  arm(granted) {
    if (TOUCH) return;
    const t = this.live, owner = this.owner(t);
    if (!owner) return this.clearKeys();
    this.choices(t, owner === WORLD_ESC ? WORLD : t.reserved);
    if (t.note.ask) return;
    const b = t.box.children[0];
    const code = granted === t && enabled(b) && K.live('interact') && K.bound('interact').find(interact);
    const label = code && keyName(code);
    if (label && b.dataset.keycap !== label) b.dataset.keycap = label;
    else if (!label && b.dataset.keycap) delete b.dataset.keycap;
  }

  onKey(e, target) {
    const t = this.live;
    const native = t && (e.target?.closest?.('.note-acts') === t.box || e.target === t.body);
    if (native && ['Enter', 'Space'].includes(norm(e.code)) && (modified(e) || !this.owner(t))) {
      e.preventDefault();
      return true;
    }
    if (e.repeat) {
      if (!t || t.el !== this.ctx.el || norm(e.code) !== 'Enter') return false;
      if (pressShortcut(e, t.el, WORLD_ESC)) return true;
      if (!native) return false;
      e.preventDefault();
      return true;
    }
    if (target?.notice && K.is(e, 'interact')) {
      const b = t?.box.children[0];
      if (target.notice !== t || !interact(norm(e.code))) return true;
      const owner = this.owner(t);
      const allowed = TOUCH
        ? owner && !e.touch && !e.defaultPrevented && !modified(e) && enabled(b) && b.checkVisibility({ opacityProperty: true, visibilityProperty: true })
        : b.dataset.keycap && canShortcut(e, b, owner);
      if (allowed) {
        e.preventDefault();
        b.click();
      }
      return true;
    }
    return !!t?.keys && this.owner(t) === WORLD_ESC && !blocked(norm(e.code), WORLD) && pressShortcut(e, t.keys, WORLD_ESC);
  }

  go(open, note) {
    if (!open) return;
    const ok = this.ctx.open(...open), w = this.hudNotes.get(note), i = this.hudQueue.indexOf(w);
    if (!w) return;
    if (ok !== false) {
      note.done = true;
      if (i >= 0) this.hudQueue.splice(i, 1);
      return;
    }
    note.done = false;
    if (this.hudShowing === w) this.hudShowing = null;
    if (i < 0) this.hudQueue.unshift(w);
  }

  /** Runs note's act i (or its open with none), after checking the note still stands; a failure is said in a toast. */
  async answer(note, i) {
    const a = note.acts?.[i];
    if (!a || note.done) return;
    if (this.top?.note === note) this.top.close?.();
    const why = note.stale?.();
    note.done = true;
    this.ctx.phone.renderNotes();
    if (why) return this.ctx.toast(why, SAY_MS);
    const err = a.run ? await a.run() : null;
    if (err) {
      note.done = !!note.stale?.();
      this.ctx.phone.renderNotes();
      return this.ctx.toast(err, SAY_MS);
    }
    this.go(a.open, note);
  }
}

/** A friend request from f ({ code, name }): Accept or Decline; stale once withdrawn or answered elsewhere. */
export const friendNote = (social, f) => {
  const name = f.name || 'Player', reply = (act) => () => social.act(act, f.code).then((e) => (e ? FRIEND_ERRORS[e] || "Couldn't do that. Try again." : null));
  return {
    icon: 'user', social: true, from: name, text: 'Friend request', line: name + ' sent a friend request', open: ['friends'],
    stale: () => (social.relation(f.code) === 'incoming' ? null : social.isFriend(f.code) ? 'Already friends' : 'Request withdrawn'),
    acts: [{ label: 'Accept', run: reply('accept') }, { label: 'Decline', run: reply('decline') }],
  };
};

/** Waves at friend code, answering with what to say on a refusal or null. */
const waveAt = (social, code) => social.wave(code).then((why) => (why === 'ok' ? null : WAVE_ERRORS[why] || "Couldn't wave. Try again."));

/** Friends who joined your region (net/multiplayer.js rosterNews, [{ code, name }]): Wave waves at each; stale once none can be. */
export const joinNote = (social, line, friends) => ({
  line, open: ['near'],
  stale: () => (friends.some((f) => social.canWave(f.code)) ? null : 'You waved recently.'),
  acts: [{ label: 'Wave', run: () => Promise.all(friends.filter((f) => social.canWave(f.code)).map((f) => waveAt(social, f.code))).then((errs) => (errs.every(Boolean) ? errs[0] : null)) }],
});

/** A friend's wave: one line and Wave back; stale once you're no longer friends. */
export const waveNote = (social, code) => {
  const name = social.name(code) || 'Player';
  return {
    icon: 'hand', social: true, from: name, text: 'Waved', line: name + ' waved',
    stale: () => (social.isFriend(code) ? null : 'No longer friends'),
    acts: [{ label: 'Wave back', run: () => waveAt(social, code) }],
  };
};

/** A party invite: Join or Decline, or Open (the Party app) while you're already in a party; stale once it expires. */
export const partyNote = (party, code, name) => {
  const invite = party.invites.get(code), joined = !!party.id;
  return {
    icon: 'party-popper', social: true, from: name, text: 'Party invite', line: name + ' invited you to a party', open: ['party'],
    stale: () => (!invite || party.invites.get(code) !== invite || performance.now() - invite.at >= PARTY.invite || !!party.id !== joined ? 'That invite has expired' : null),
    acts: joined ? [{ label: 'Open', open: ['party'] }]
      : [{ label: 'Join', run: () => (party.accept(code) ? null : "Can't reach the server") }, { label: 'Decline', run: () => { party.decline(code); } }],
  };
};

/** A friend's invite into their dorm room (activities/residences/visits.js): Go or Decline; stale once it expires or is voided. */
export const visitNote = (visits, inv) => {
  const name = String(inv.from[1] || 'Player');
  return {
    icon: 'house', social: true, from: name, text: 'Room invite', line: name + ' invited you over',
    stale: () => (visits.invites.get(inv.id) === inv && inv.expires > Date.now() ? null : 'That invite has expired'),
    acts: [{ label: 'Go', run: () => visits.go(inv.id) }, { label: 'Decline', run: () => { visits.invites.delete(inv.id); } }],
  };
};

/** A friend asking to visit your room: Invite; stale once you've left it. */
export const visitAskNote = (visits, code, name) => ({
  icon: 'house', social: true, from: name || 'Player', text: 'Wants to visit', line: (name || 'Player') + ' wants to visit',
  stale: () => (visits.hosting ? null : 'You left your room'),
  acts: [{ label: 'Invite', run: () => visits.invite(code) }],
});

/** A direct message from the player with code from: Reply opens the thread. */
export const messageNote = (from, name, text) => ({
  icon: 'message-square', social: true, from: name || 'Player', text, open: ['messages', from], acts: [{ label: 'Reply', open: ['messages', from] }],
});

/** The ringing incoming call (calls.call): Answer (and the call screen) or Decline; stale once it stops ringing. */
export const callNote = (calls, text) => {
  const c = calls.call;
  return {
    icon: 'phone', social: true, label: text, open: ['call'], crit: true,
    stale: () => (calls.call === c && c?.phase === 'ringing' ? null : 'Call ended'),
    acts: [{ label: 'Answer', run: () => { calls.accept(); }, open: ['call'] }, { label: 'Decline', run: () => { calls.decline(); } }],
  };
};

/** A friend's coin-flip challenge: Open shows the flip screen, where the stake is accepted; stale once it is answered or runs out. */
export const flipNote = (flip, text) => {
  const duel = flip.cur;
  return {
    icon: 'coins', label: text, open: ['flip'],
    stale: () => (flip.cur === duel && duel?.dir === 'in' && duel.phase === 'ask' && (duel.until == null || duel.until > performance.now()) ? null : 'That flip has expired'),
    acts: [{ label: 'Open', open: ['flip'] }],
  };
};

/** The one identity question (ui/phone/whoask.js): FUNNEL.who's answers, Skip last; answer(key) keeps the pick. */
export const whoNote = (keys, answer) => ({
  icon: 'graduation-cap', from: 'Quick question', text: 'Are you a UBC student, alum, incoming, or just visiting?', ask: true,
  acts: keys.map((k) => ({ label: k[0].toUpperCase() + k.slice(1), run: () => { answer(k); } })),
});

/** Any note with somewhere to go: one act that opens it (Open unless label says otherwise). */
export const openNote = (note, label = 'Open') => ({ ...note, acts: [{ label, open: note.open }] });
