import { bindings as K } from '../core/bindings.js';

// Holding the quick-cursor key frees the mouse and letting go locks it again. The cursor stays
// free after release when the press was a tap (under TAP_MS) or the mouse travelled more than
// MOVE_PX while the key was down, since either means the player wants the cursor. A free cursor
// locks again on the next click on the canvas or the next press of the key. Browsers can refuse
// a lock request right after an exit (Chrome waits about a second), so a relock retries every
// RETRY_MS for RETRY_FOR_MS.
const TAP_MS = 200;
const MOVE_PX = 30;
const RETRY_MS = 250;
const RETRY_FOR_MS = 1500;

const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);

export class QuickCursor {
  constructor(ctx) {
    this.ctx = ctx;
    this.held = null;
    this.free = false;
    this.freedAt = 0;
    this.timer = 0;
    addEventListener('keydown', (e) => this.down(e));
    addEventListener('keyup', (e) => this.up(e));
    addEventListener('mousemove', (e) => this.move(e));
    addEventListener('blur', () => {
      if (this.held) this.free = true;
      this.held = null;
    });
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) this.free = false; });
  }

  down(e) {
    if (!K.is(e, 'quickCursor') || isTyping(e)) return;
    e.preventDefault();
    if (e.repeat || this.held || !this.ctx.canLock()) return;
    if (this.free) {
      this.free = false;
      return this.relock();
    }
    this.held = { at: performance.now(), dist: 0, x: null, y: null };
    if (!document.pointerLockElement) return;
    this.freedAt = performance.now();
    document.exitPointerLock();
    this.ctx.tip?.('quickCursor');
  }

  up(e) {
    if (!K.is(e, 'quickCursor')) return;
    e.preventDefault();
    const h = this.held;
    if (!h) return;
    this.held = null;
    if (performance.now() - h.at < TAP_MS || h.dist > MOVE_PX) this.free = true;
    else this.relock();
  }

  move(e) {
    const h = this.held;
    if (!h || document.pointerLockElement) return;
    if (h.x != null) h.dist += Math.hypot(e.clientX - h.x, e.clientY - h.y);
    h.x = e.clientX;
    h.y = e.clientY;
  }

  relock(tries = RETRY_FOR_MS / RETRY_MS) {
    clearTimeout(this.timer);
    if (this.held || this.free || document.pointerLockElement || !this.ctx.canLock()) return;
    this.ctx.lock();
    if (tries > 0) this.timer = setTimeout(() => this.relock(tries - 1), RETRY_MS);
  }

  releasedPointer() {
    const was = performance.now() - this.freedAt < 500;
    this.freedAt = 0;
    return was;
  }
}
