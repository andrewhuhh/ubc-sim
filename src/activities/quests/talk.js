import * as THREE from 'three';
import { bindings as K } from '../../core/bindings.js';
import { pushEsc, popEsc, unlockPointer } from '../../core/escape.js';
import { face, paintFaces } from '../../ui/face.js';

// A short conversation with a quest giver (quests.js starts it from the giver's E target). While it runs, the camera
// frames the giver over the player's shoulder (a focus pose CameraRig blends to, like a held object's; the other
// shoulder or closer in where a wall or furniture would block it, and no move at all if every framing is blocked), each line shows
// in one panel anchored low on the screen (the speaker's round portrait over its top edge and their name beside it;
// the cast's floating bubble is never shown with it), and the conversation owns input: E, Enter or Space (or Next)
// goes to the next line, and Skip (or Esc, through the game's Esc stack) fast-forwards to the last line, the one naming
// what to do. Skip only moves through the lines: it never ends a conversation early or touches a quest step, and for
// GUARD_MS after it the last line can't be closed, so a double press still leaves it read; on that line Skip hides and
// Esc closes, like OK. Every other key press, tap, click and look is held back from play (releases still reach it, so
// held keys, drags and voice let go); a held key's repeats are ignored.
// Any end (the last line, a move key, or an interruption quests.js reports from the game's state: the phone or another
// held object, the fight's knock screen, leaving play, the giver gone; a hidden tab is caught here) is synchronous:
// the camera pose, HUD, pointer and held inputs are back before end() returns. For GUARD_MS after it, taps and every
// key but the move keys are swallowed, so the press that closed the conversation never lands on a play control.

/** Seconds to ease into the framing. */
const IN_S = 0.45;
/** Ms after Skip or an end during which closing presses, taps and the ending key are swallowed. */
export const GUARD_MS = 450;
/** Speaker framing: m behind and beside the player's shoulder, eye height and how far over the speaker's feet the camera aims. */
const BACK = 2.7, SIDE = 0.85, EYE = 1.72, AIM = 1.35;
/** Phones in portrait stand further back and higher so the speaker and the panel fit the narrow frame. */
const PORTRAIT = { back: 3.3, side: 0.95, eye: 1.8, aim: 1.25 };
/** Move keys end the conversation and still reach play, so the step the player asked for happens. */
const MOVE = ['forward', 'back', 'left', 'right'];
/** Releases always reach play, so a key, drag or touch held from before a conversation lets go (hold-to-talk voice, drag look). */
const RELEASE = ['pointerup', 'mouseup', 'touchend'];
const POINTER = ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click', 'contextmenu', 'mousemove', 'wheel'];

let styled = false;
/** Links talk.css once, when the first Talk (or Courier's panel, activities/courier/couriertalk.js) is built (a page has a base URI; the node checks that build one don't). */
export function style() {
  if (styled || !document.baseURI) return;
  styled = true;
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('src/activities/quests/talk.css', document.baseURI).href }));
}

/**
 * The framing for speaker `s` ({ x, y, z }) and player `p` ({ x, y, z }), as { eye, at }. The camera stands behind
 * the player on the far side from the speaker, offset to the side so the speaker sits off centre. Pure, so tools can check it.
 */
export function frameOf(s, p, portrait = false, side = 1, back = 1) {
  const dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz) || 1, fx = dx / d, fz = dz / d;
  const f = portrait ? PORTRAIT : { back: BACK, side: SIDE, eye: EYE, aim: AIM }, b = f.back * back, o = f.side * side;
  const eye = new THREE.Vector3(p.x - fx * b + fz * o, (p.y ?? 0) + f.eye, p.z - fz * b - fx * o);
  const at = new THREE.Vector3(s.x + fz * o * 0.3, (s.y ?? 0) + f.aim, s.z - fx * o * 0.3);
  return { eye, at };
}

/** Framings tried in order until one sees both heads: over the near shoulder, then the other, then closer in. */
const TRIES = [[1, 1], [-1, 1], [1, 0.7], [-1, 0.7], [1, 0.45], [-1, 0.45]];
/** Head heights (m over the feet) the framing must see: the speaker's and the player's. */
const HEADS = [1.6, 1.5];

/** The first framing in TRIES whose eye sees both heads (\`sees(a, b)\`: nothing solid between), or null: then the camera stays as it is. */
export function frameFor(s, p, portrait, sees = () => true) {
  const hs = new THREE.Vector3(s.x, (s.y ?? 0) + HEADS[0], s.z), hp = new THREE.Vector3(p.x, (p.y ?? 0) + HEADS[1], p.z);
  for (const [side, back] of TRIES) {
    const f = frameOf(s, p, portrait, side, back);
    if (sees(f.eye, hs) && sees(f.eye, hp)) return f;
  }
  return null;
}

export class Talk {
  /**
   * ctx: { host (the HUD element the panel goes in), touch: boolean, release() (lets go of every held key and touch),
   * lock() (asks for the pointer back), sees(a, b) (nothing solid between two points), speakers: { [who]: () => ({ name, look }) } ('giver' and 'me') }
   */
  constructor(ctx) {
    style();
    this.ctx = ctx;
    this.active = false;
    this.focus = null;
    this.guard = 0;
    this.hold = 0;
    this.el = null;
    this.onKey = (e) => this.key(e);
    this.onPointer = (e) => this.pointer(e);
    this.onHidden = () => document.hidden && this.end('hidden');
    this.onEsc = () => (this.skip(), true);
    for (const t of ['keydown', 'keyup']) addEventListener(t, this.onKey, true);
    for (const t of POINTER) addEventListener(t, this.onPointer, { capture: true, passive: false });
    document.addEventListener('visibilitychange', this.onHidden);
  }

  /** Starts a conversation with `speaker` ({ x, y, z }) from `player` ({ x, y, z }): `lines` 1 to 4 short lines, each text (the giver's) or [who, text]. Answers whether it started. */
  start(speaker, player, lines, onEnd = () => {}) {
    if (this.active || !lines?.length || document.hidden) return false;
    this.speaker = speaker;
    this.lines = lines;
    this.i = 0;
    this.onEnd = onEnd;
    this.active = true;
    this.guard = this.hold = 0;
    this.locked = !!document.pointerLockElement;
    if (this.locked) unlockPointer();
    const f = frameFor(speaker, player, innerHeight > innerWidth, this.ctx.sees);
    this.focus = f && { ...f, k: 0 };
    this.ctx.release?.();
    pushEsc(this.onEsc);
    this.show();
    return true;
  }

  get last() {
    return this.i >= this.lines.length - 1;
  }

  next() {
    if (!this.active || performance.now() < this.hold) return;
    if (++this.i >= this.lines.length) return this.end('done');
    this.draw();
  }

  /** Fast-forwards to the last line; on it, closes like OK. */
  skip() {
    if (!this.active || performance.now() < this.hold) return;
    if (this.last) return this.end('done');
    this.i = this.lines.length - 1;
    this.hold = performance.now() + GUARD_MS;
    this.draw();
  }

  /**
   * Ends the conversation synchronously, for a reason the caller sees: 'done', 'move', 'hidden', or what quests.js
   * reports ('held', 'knock', 'state', 'gone'). The camera's focus pose, HUD, locks and held inputs are back before it returns.
   */
  end(reason) {
    if (!this.active) return;
    this.active = false;
    this.focus = null;
    this.guard = performance.now() + GUARD_MS;
    popEsc(this.onEsc);
    this.hide();
    this.ctx.release?.();
    if (this.locked && (reason === 'done' || reason === 'move')) this.ctx.lock?.();
    const cb = this.onEnd;
    this.onEnd = null;
    cb?.(reason);
  }

  get guarded() {
    return !this.active && performance.now() < this.guard;
  }

  /** The one owner of key presses while active: E, Enter or Space for Next; Esc reaches skip() through the Esc stack; a fresh move key ends it and goes on to play; every other press (and, during the guard, every press but the move keys) is held back. Key releases always reach play. */
  key(e) {
    if ((!this.active && !this.guarded) || e.type === 'keyup') return;
    const move = MOVE.some((id) => K.is(e, id));
    if (this.active && move && e.type === 'keydown' && !e.repeat) return void this.end('move');
    if (this.guarded && move) return;
    const next = K.is(e, 'interact') || e.code === 'Enter' || e.code === 'Space';
    e.preventDefault();
    e.stopImmediatePropagation();
    if (this.active && next && e.type === 'keydown' && !e.repeat) this.next();
  }

  /** Taps, clicks and looks: the panel's buttons work while active; every other press, click and look, and every tap during the guard, never reaches play. Releases (RELEASE) always do. */
  pointer(e) {
    if ((!this.active && !this.guarded) || RELEASE.includes(e.type)) return;
    if (this.active && this.el?.contains(e.target) && e.target.closest?.('button')) return;
    if (!this.active && (e.type === 'mousemove' || e.type === 'wheel')) return;
    if (e.cancelable && e.type !== 'mousemove') e.preventDefault();
    e.stopImmediatePropagation();
  }

  /** Each frame while active: eases the focus pose in. */
  update(dt) {
    if (this.focus) this.focus.k = Math.min(1, this.focus.k + dt / IN_S);
  }

  show() {
    const el = (this.el ||= document.createElement('div'));
    if (!el.isConnected) {
      el.className = 'talk-focus';
      el.innerHTML = '<div class="talk-panel" role="dialog" aria-live="polite"><span class="talk-face"></span><b class="talk-who"></b><p class="talk-line"></p></div>'
        + '<div class="talk-ctl"><button type="button" class="talk-btn talk-skip" data-skip>' + (this.ctx.touch ? '' : '<kbd class="ui-key">Esc</kbd> ') + 'Skip</button><button type="button" class="talk-btn talk-next" data-next></button></div>';
      el.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b || !this.active) return;
        if ('skip' in b.dataset) this.skip();
        else this.next();
      };
      this.ctx.host.append(el);
    }
    el.hidden = false;
    delete el.querySelector('.talk-panel').dataset.who;
    document.body.classList.add('talk-on');
    this.draw();
  }

  /** The current line as { who, name, look, text }. */
  get line() {
    const l = this.lines[this.i], [who, text] = Array.isArray(l) ? l : ['giver', l];
    const sp = this.ctx.speakers?.[who]?.() || {};
    return { who, name: sp.name, look: sp.look, text };
  }

  draw() {
    const b = this.el?.querySelector('[data-next]');
    if (!b) return;
    const l = this.line, panel = this.el.querySelector('.talk-panel');
    if (panel.dataset.who !== l.who) {
      panel.dataset.who = l.who;
      panel.querySelector('.talk-face').innerHTML = face(l.look, l.name);
      panel.querySelector('.talk-who').textContent = l.name;
      paintFaces(panel);
    }
    panel.querySelector('.talk-line').textContent = l.text;
    b.innerHTML = (this.ctx.touch ? '' : K.hint('interact') + ' ') + (this.last ? 'OK' : 'Next') + (this.lines.length > 1 ? ' <small>' + (this.i + 1) + '/' + this.lines.length + '</small>' : '');
    this.el.querySelector('[data-skip]').classList.toggle('gone', this.last);
  }

  hide() {
    if (this.el) this.el.hidden = true;
    document.body.classList.remove('talk-on');
  }
}
