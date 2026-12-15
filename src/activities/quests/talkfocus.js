import * as THREE from 'three';

// PROTOTYPE (AGA-581), not wired into the game. A short conversation with a quest giver. While it runs, the camera
// frames the speaker over the player's shoulder and holds there. Look and move input belong to the conversation:
// E or a tap goes to the next line, Esc or the close button skips. Any move input, opening the phone, a knock, leaving
// play, a hidden tab or the speaker vanishing ends it at once. Every end puts the camera back where it was and hands
// look and move back. It never runs during fishing, travel or a Courier job: the game starts it only from the giver's
// E target.

/** Seconds to ease into the framing, and back out on a calm end. An interruption snaps back. */
const IN_S = 0.45, OUT_S = 0.3;
/** Speaker framing: m behind and beside the player's shoulder, eye height and how far over the speaker's feet the camera aims. */
const BACK = 2.7, SIDE = 0.85, EYE = 1.72, AIM = 1.35;
/** Phones in portrait stand further back and higher so the speaker and the line fit the narrow frame. */
const PORTRAIT = { back: 3.3, side: 0.95, eye: 1.8, aim: 1.25 };
/** Reasons that end the conversation calmly (ease back) rather than snapping. */
const CALM = new Set(['done', 'skip']);

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4();

/**
 * The framing for speaker `s` ({ x, y, z }) and player `p` ({ x, y, z }), as { pos, look }. The camera stands behind
 * the player on the far side from the speaker, offset to the side so the speaker sits off centre and the player's
 * shoulder fills the near third. Pure, so tools can check it.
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
   * say(speaker, text) (the cast's speech bubble), hush(speaker) (clears it), hint: the interact key's label }
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.active = false;
    this.saved = null;
    this.el = null;
  }

  /** Starts a conversation: `speaker` is the giver's cast entry ({ x, y, z, name }), `lines` 1 to 4 short lines. Answers whether it started. */
  start(speaker, player, lines, onEnd = () => {}) {
    if (this.active || !lines?.length) return false;
    const cam = this.ctx.camera;
    this.saved = { pos: cam.position.clone(), quat: cam.quaternion.clone(), fov: cam.fov };
    this.speaker = speaker;
    this.player = player;
    this.lines = lines;
    this.i = 0;
    this.t = 0;
    this.out = null;
    this.onEnd = onEnd;
    this.active = true;
    this.frame = frameOf(speaker, player, this.ctx.portrait());
    this.show();
    this.ctx.say(speaker, lines[0]);
    return true;
  }

  /** What the game must hold back while the conversation runs. */
  get locks() {
    return this.active ? { look: true, move: true, prompt: true } : null;
  }

  next() {
    if (!this.active || this.out) return;
    if (++this.i >= this.lines.length) return this.end('done');
    this.ctx.say(this.speaker, this.lines[this.i]);
    this.draw();
  }

  skip() {
    this.end('skip');
  }

  /** Ends it now, for any reason the game sees: 'move', 'phone', 'knock', 'state', 'hidden', 'gone'. */
  interrupt(reason) {
    this.end(reason);
  }

  end(reason) {
    if (!this.active || this.out) return;
    this.reason = reason;
    this.ctx.hush?.(this.speaker);
    if (CALM.has(reason)) {
      this.out = { t: 0, from: { pos: this.ctx.camera.position.clone(), quat: this.ctx.camera.quaternion.clone() } };
      this.hide();
      return;
    }
    this.finish();
  }

  finish() {
    const cam = this.ctx.camera, s = this.saved;
    cam.position.copy(s.pos);
    cam.quaternion.copy(s.quat);
    cam.fov = s.fov;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    this.active = false;
    this.out = null;
    this.hide();
    const cb = this.onEnd;
    this.onEnd = null;
    cb?.(this.reason);
  }

  /** Each frame while active: eases the camera in, holds it on the speaker, or eases back out. */
  update(dt) {
    if (!this.active) return;
    const cam = this.ctx.camera;
    if (this.out) {
      this.out.t += dt / OUT_S;
      const k = ease(Math.min(1, this.out.t));
      cam.position.lerpVectors(this.out.from.pos, this.saved.pos, k);
      cam.quaternion.slerpQuaternions(this.out.from.quat, this.saved.quat, k);
      cam.updateMatrixWorld(true);
      if (this.out.t >= 1) this.finish();
      return;
    }
    this.t = Math.min(1, this.t + dt / IN_S);
    const k = ease(this.t), f = this.frame;
    _m.lookAt(f.pos, f.look, THREE.Object3D.DEFAULT_UP);
    const q = new THREE.Quaternion().setFromRotationMatrix(_m);
    cam.position.lerpVectors(this.saved.pos, f.pos, k);
    cam.quaternion.slerpQuaternions(this.saved.quat, q, k);
    cam.updateMatrixWorld(true);
  }

  show() {
    const el = (this.el ||= document.createElement('div'));
    el.className = 'talk-focus';
    el.innerHTML = '<button type="button" class="ui-btn talk-next" data-next></button><button type="button" class="ui-btn icon talk-skip" data-skip aria-label="Skip">\u2715</button>';
    el.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return this.next();
      if ('skip' in b.dataset) this.skip();
      else this.next();
    };
    this.ctx.host.append(el);
    el.hidden = false;
    document.body.classList.add('talk-on');
    this.draw();
  }

  draw() {
    const b = this.el?.querySelector('[data-next]');
    if (!b) return;
    const last = this.i >= this.lines.length - 1;
    b.innerHTML = (this.ctx.touch ? '' : '<kbd>' + this.ctx.hint + '</kbd> ') + (last ? 'OK' : 'Next') + ' <small>' + (this.i + 1) + '/' + this.lines.length + '</small>';
  }

  hide() {
    if (this.el) this.el.hidden = true;
    document.body.classList.remove('talk-on');
  }
}

const ease = (k) => k * k * (3 - 2 * k);

/** The prototype's styles, from the UI kit tokens. */
export const TALK_CSS = `
.talk-focus { position: fixed; left: 50%; bottom: calc(var(--ui-safe-b, 0px) + var(--ui-s6)); transform: translateX(-50%); display: flex; gap: var(--ui-gap-sm); align-items: center; z-index: 5; pointer-events: auto; }
.talk-focus[hidden] { display: none; }
.talk-on #touch, .talk-on #hud-btns, .talk-on #minimap, .talk-on #map-key, .talk-on #t-bag, .talk-on #t-chips, .talk-on #prompt { visibility: hidden; }
.talk-focus .talk-next { min-height: var(--ui-hit); gap: var(--ui-gap-xs); }
.talk-focus .talk-next small { opacity: 0.7; font-size: var(--ui-t-sm); }
.touch .talk-focus { bottom: calc(var(--ui-safe-b, 0px) + var(--ui-s7)); }
.touch .talk-focus .talk-next { min-height: var(--ui-hit-touch); padding: 0 var(--ui-inset-lg); }
.touch .talk-focus .talk-skip { width: var(--ui-hit-touch); height: var(--ui-hit-touch); }
`;
