import * as THREE from 'three';
import { bindings as K } from '../../core/bindings.js';
import { pushEsc, popEsc } from '../../core/escape.js';
import { face, paintFaces } from '../../ui/face.js';

// PROTOTYPE (AGA-581), not wired into the game. A short conversation with a quest giver. While it runs, the camera
// frames the giver over the player's shoulder, each line shows in one compact panel anchored to the screen (the
// speaker's face and name beside the line, switching with the speaker; the cast's floating bubble is cleared and never
// shown with it), and the conversation owns input: the interact key (E) or Next goes to
// the next line, Esc or ✕ skips, and every other key, tap and click is held back from play. Any end (the last line, a
// skip, or an interruption the game reports: move input, the phone, a knock, leaving play, a vanished giver; a hidden
// tab is caught here) is synchronous: the camera, HUD, locks and held inputs are back before end() returns. For
// GUARD_MS after it, taps and the keys that ended it are swallowed, so the tap or key that closed the conversation
// never lands on a play control (Crouch sits under the thumb). It never runs during fishing, travel or a Courier job:
// the game starts it only from the giver's E target. Esc is the innermost entry on the game's Esc stack while it runs.
// For a rollout, the game's one E dispatcher calls key() first while active (the listener here only covers this
// prototype's captures).

/** Seconds to ease into the framing. */
const IN_S = 0.45;
/** Ms after an end during which taps and the ending key are swallowed. */
const GUARD_MS = 450;
/** Speaker framing: m behind and beside the player's shoulder, eye height and how far over the speaker's feet the camera aims. */
const BACK = 2.7, SIDE = 0.85, EYE = 1.72, AIM = 1.35;
/** Phones in portrait stand further back and higher so the speaker and the line fit the narrow frame. */
const PORTRAIT = { back: 3.3, side: 0.95, eye: 1.8, aim: 1.25 };
/** Move keys end the conversation and still reach play, so the step the player asked for happens. */
const MOVE = ['forward', 'back', 'left', 'right'];
const POINTER = ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click', 'contextmenu'];

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion();

/**
 * The framing for speaker `s` ({ x, y, z }) and player `p` ({ x, y, z }), as { pos, look }. The camera stands behind
 * the player on the far side from the speaker, offset to the side so the speaker sits off centre. Pure, so tools can check it.
 */
export function frameOf(s, p, portrait = false) {
  const dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz) || 1, fx = dx / d, fz = dz / d;
  const side = portrait ? PORTRAIT.side : SIDE, back = portrait ? PORTRAIT.back : BACK, eye = portrait ? PORTRAIT.eye : EYE, aim = portrait ? PORTRAIT.aim : AIM;
  const pos = new THREE.Vector3(p.x - fx * back + fz * side, (p.y ?? 0) + eye, p.z - fz * back - fx * side);
  const look = new THREE.Vector3(s.x + fz * side * 0.3, (s.y ?? 0) + aim, s.z - fx * side * 0.3);
  return { pos, look };
}

export class TalkFocus {
  /**
   * ctx: { camera, host (the HUD element the controls go in), touch: boolean, portrait: () => boolean,
   * hush(speaker) (clears the cast's speech bubble), release() (lets go of every held key and touch),
   * speakers: { [who]: { name, look } } (who 'giver' is the giver) }
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.active = false;
    this.saved = null;
    this.guard = 0;
    this.el = null;
    this.onKey = (e) => this.key(e);
    this.onPointer = (e) => this.pointer(e);
    this.onHidden = () => document.hidden && this.interrupt('hidden');
    this.onEsc = () => (this.skip(), true);
    for (const t of ['keydown', 'keyup']) addEventListener(t, this.onKey, true);
    for (const t of POINTER) addEventListener(t, this.onPointer, { capture: true, passive: false });
    document.addEventListener('visibilitychange', this.onHidden);
  }

  /** Starts a conversation: `speaker` is the giver's cast entry ({ x, y, z, name }), `lines` 1 to 4 short lines, each text (the giver's) or [who, text]. Answers whether it started. */
  start(speaker, player, lines, onEnd = () => {}) {
    if (this.active || !lines?.length || document.hidden) return false;
    const cam = this.ctx.camera;
    this.saved = { pos: cam.position.clone(), quat: cam.quaternion.clone(), fov: cam.fov };
    this.speaker = speaker;
    this.lines = lines;
    this.i = 0;
    this.t = 0;
    this.onEnd = onEnd;
    this.active = true;
    this.guard = 0;
    this.frame = frameOf(speaker, player, this.ctx.portrait());
    this.ctx.release?.();
    this.ctx.hush?.(speaker);
    pushEsc(this.onEsc);
    this.show();
    return true;
  }

  /** What the game holds back while the conversation runs. */
  get locks() {
    return this.active ? { look: true, move: true, prompt: true } : null;
  }

  next() {
    if (!this.active) return;
    if (++this.i >= this.lines.length) return this.end('done');
    this.draw();
  }

  skip() {
    this.end('skip');
  }

  /** Ends it now, for a reason the game sees: 'move', 'phone', 'knock', 'state', 'gone' (and 'hidden', caught here). */
  interrupt(reason) {
    this.end(reason);
  }

  /** Ends the conversation synchronously: camera, HUD, locks and held inputs are restored before it returns. */
  end(reason) {
    if (!this.active) return;
    const cam = this.ctx.camera, s = this.saved;
    this.active = false;
    this.guard = performance.now() + GUARD_MS;
    popEsc(this.onEsc);
    this.ctx.hush?.(this.speaker);
    cam.position.copy(s.pos);
    cam.quaternion.copy(s.quat);
    cam.fov = s.fov;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    this.hide();
    this.ctx.release?.();
    const cb = this.onEnd;
    this.onEnd = null;
    cb?.(reason);
  }

  get guarded() {
    return !this.active && performance.now() < this.guard;
  }

  /** The one owner of keys while active: E, Enter or Space for Next; Esc skips through the game's Esc stack (core/escape.js, the innermost UI); everything else is held back from play. */
  key(e) {
    if (!this.active && !this.guarded) return false;
    if (this.active && e.type === 'keydown' && MOVE.some((id) => K.is(e, id))) {
      this.interrupt('move');
      return false;
    }
    const next = K.is(e, 'interact') || e.code === 'Enter' || e.code === 'Space';
    if (this.guarded && !next) return false;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (this.active && next && e.type === 'keydown' && !e.repeat) this.next();
    return true;
  }

  /** Taps: the controls work while active; every other tap, and every tap during the guard, never reaches play. */
  pointer(e) {
    if (!this.active && !this.guarded) return;
    const mine = this.active && this.el?.contains(e.target);
    if (mine) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  /** Each frame while active: eases the camera into the framing and holds it on the speaker. */
  update(dt) {
    if (!this.active) return;
    const cam = this.ctx.camera, f = this.frame;
    this.t = Math.min(1, this.t + dt / IN_S);
    const k = this.t * this.t * (3 - 2 * this.t);
    _m.lookAt(f.pos, f.look, THREE.Object3D.DEFAULT_UP);
    _q.setFromRotationMatrix(_m);
    cam.position.lerpVectors(this.saved.pos, f.pos, k);
    cam.quaternion.slerpQuaternions(this.saved.quat, _q, k);
    cam.updateMatrixWorld(true);
  }

  show() {
    const el = (this.el ||= document.createElement('div'));
    el.className = 'talk-focus';
    el.innerHTML = '<div class="talk-panel" role="dialog" aria-live="polite"><span class="talk-face"></span><div><b class="talk-who"></b><p class="talk-line"></p></div></div>'
      + '<div class="talk-ctl"><button type="button" class="ui-btn icon talk-skip" data-skip aria-label="Skip">✕</button><button type="button" class="ui-btn talk-next" data-next></button></div>';
    el.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b || !this.active) return;
      if ('skip' in b.dataset) this.skip();
      else this.next();
    };
    this.ctx.host.append(el);
    el.hidden = false;
    delete el.querySelector('.talk-panel').dataset.who;
    document.body.classList.add('talk-on');
    this.draw();
  }

  /** The current line as { who, name, look, text }. */
  get line() {
    const l = this.lines[this.i], [who, text] = Array.isArray(l) ? l : ['giver', l];
    const sp = this.ctx.speakers?.[who] || { name: this.speaker?.name };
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
    const last = this.i >= this.lines.length - 1;
    b.innerHTML = (this.ctx.touch ? '' : K.hint('interact') + ' ') + (last ? 'OK' : 'Next') + ' <small>' + (this.i + 1) + '/' + this.lines.length + '</small>';
    const s = this.el.querySelector('[data-skip]');
    s.innerHTML = this.ctx.touch ? '✕' : '<kbd class="ui-key xs">Esc</kbd>';
  }

  hide() {
    if (this.el) this.el.hidden = true;
    document.body.classList.remove('talk-on');
  }
}

/** The prototype's styles, from the UI kit tokens. Desktop: Next and Esc centred low. Touch: a thumb stack in the lower right, clear of the stick. */
/**
 * The prototype's styles, from the UI kit tokens. The panel is anchored low and centred on desktop, over Next and Esc;
 * on touch it spans the bottom above the lower-right thumb stack (Next, ✕), clear of the scene's middle and the
 * top-left quest tracker.
 */
export const TALK_CSS = `
.talk-focus { position: fixed; inset: 0; z-index: 5; pointer-events: none; }
.talk-focus[hidden] { display: none; }
.talk-panel { position: absolute; left: 50%; bottom: calc(var(--ui-safe-b, 0px) + var(--ui-s6) + var(--ui-hit) + var(--ui-gap)); transform: translateX(-50%); width: min(34rem, calc(100vw - 2 * var(--ui-s4))); display: flex; align-items: center; gap: var(--ui-s3); padding: var(--ui-s3) var(--ui-s4); border-radius: var(--ui-r-lg); background: var(--ui-navy); box-shadow: var(--ui-shadow); color: var(--ui-hud-ink); pointer-events: auto; }
.talk-panel .face { width: var(--ui-s7); height: var(--ui-s7); }
.talk-who { display: block; color: var(--ui-gold-hi); font: var(--ui-w-bold) var(--ui-t-xs) / var(--ui-lh-body) var(--ui-font-display); letter-spacing: var(--ui-track-head); text-transform: uppercase; }
.talk-line { margin: 0; font-size: var(--ui-t-md); line-height: var(--ui-lh-body); }
.talk-ctl { position: absolute; left: 50%; bottom: calc(var(--ui-safe-b, 0px) + var(--ui-s6)); transform: translateX(-50%); display: flex; flex-direction: row-reverse; gap: var(--ui-gap-sm); align-items: center; pointer-events: auto; }
.talk-focus .talk-next { min-height: var(--ui-hit); gap: var(--ui-gap-xs); }
.talk-focus .talk-next small { opacity: 0.7; font-size: var(--ui-t-sm); }
.talk-on #touch, .talk-on #hud-btns, .talk-on #minimap, .talk-on #map-key, .talk-on #t-bag, .talk-on #t-chips, .talk-on #prompt, .talk-on #tip-stack { visibility: hidden; }
.touch .talk-ctl { left: auto; transform: none; right: calc(var(--ui-safe-r, 0px) + var(--ui-s4)); bottom: calc(var(--ui-safe-b, 0px) + var(--ui-s6)); flex-direction: column; align-items: flex-end; gap: var(--ui-gap); }
.touch .talk-panel { left: calc(var(--ui-safe-l, 0px) + var(--ui-s3)); right: calc(var(--ui-safe-r, 0px) + var(--ui-s3)); width: auto; transform: none; bottom: calc(var(--ui-safe-b, 0px) + var(--ui-s6) + var(--ui-hit-touch) * 2.3 + var(--ui-gap) * 2); }
.touch .talk-focus .talk-next { min-height: calc(var(--ui-hit-touch) * 1.3); min-width: calc(var(--ui-hit-touch) * 2.6); padding: 0 var(--ui-inset-lg); font-size: var(--ui-t-lg); }
.touch .talk-focus .talk-skip { width: var(--ui-hit-touch); height: var(--ui-hit-touch); }
`;
