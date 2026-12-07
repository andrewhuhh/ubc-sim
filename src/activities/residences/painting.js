import { PAINTS } from './homedata.js';
import { roomProp, paintWalls } from './roomlook.js';
import { wallAt } from './decorfit.js';
import { repaint } from '../../economy/home.js';
import { HOME } from '../../economy/prices.js';
import { money } from '../../economy/format.js';
import { pushEsc, popEsc } from '../../core/escape.js';
import { PaintBar } from '../../ui/paintbar.js';

// Painting your own room (units.js) at its paint tin: E opens a swatch strip over the view, each swatch shows on the
// walls at once (roomlook.js paintWalls, no rebuild), and "Paint · $20" buys the colour (economy/home.js repaint) before
// anything moves. Then the player takes the tin off the floor and rolls the wall in front of them, the new colour
// spreading from the roller across every wall. The roller and tin are built in the room's own warmed materials, so
// painting compiles nothing.

/** The stroke: how long it lasts (s), when the colour starts to spread and how long the spread takes, and the roller's strokes a second. */
const STROKE = { time: 2.6, spread: 0.45, run: 1.8, rate: 1.6 };
/** Where the roller and the colour start: this high up the wall (m). */
const AT_Y = 1.3;

/** The roller (sleeve in the new colour) held at its grip, and the tin hanging from the other hand, as room props. */
export function paintProps(colour) {
  const roller = roomProp([
    [0, 0.13, 0, 0.022, 0.26, 0.022, '#c99a5c', 'wood'], [0, 0.28, 0.02, 0.008, 0.06, 0.008, '#9aa0a6', 'metal'],
    [0.06, 0.31, 0.04, 0.12, 0.008, 0.008, '#9aa0a6', 'metal'], [0.12, 0.31, 0.07, 0.23, 0.055, 0.055, colour, 'fabric'],
  ]);
  const tin = roomProp([
    [0, -0.2, 0, 0.22, 0.24, 0.22, '#8d949b', 'metal'], [0, -0.075, 0, 0.225, 0.012, 0.225, colour, 'plain'], [0, -0.02, 0, 0.006, 0.1, 0.006, '#5e646a', 'metal'],
  ]);
  return { roller, tin };
}

/** The point on the wall nearest the player (room-local metres, the room group's frame), where the colour starts. */
export function wallPoint(P, s, t) {
  const [W, D] = P.size, r = wallAt(P, s, t), [ws, wt] = [[s, D], [0, t], [s, 0], [W, t]][r];
  return [ws - W / 2, AT_Y, -wt];
}

/**
 * One stroke: the player holds the roller (avatar carry pose 'paint') and the tin, the room's own tin hides, and the
 * walls go from `from` to `to` outward from `at`. update(dt) returns false once it is over and everything is put back.
 */
export class PaintStroke {
  constructor({ avatar, look, P, from, to, at }) {
    Object.assign(this, { avatar, look, from, to, at, t: 0 });
    const [W, D, H] = P.size;
    this.reach = Math.hypot(W, D, H);
    this.props = paintProps(to);
    this.props.tin.position.set(0, -0.06, 0.02);
    avatar.hands[1].add(this.props.tin);
    if (look.objects.paint) look.objects.paint.visible = false;
  }

  update(dt) {
    this.t += dt;
    const { time, spread, run, rate } = STROKE, t = this.t, k = Math.min(1, Math.max(0, (t - spread) / run)), w = Math.min(1, t / 0.25, (time - t) / 0.25);
    paintWalls({ from: this.from, to: this.to, at: this.at, r: this.reach * k * k * (3 - 2 * k) });
    if (t < time) {
      this.avatar.attachToHands(this.props.roller, 'paint', Math.max(0, w), 0.5 - 0.5 * Math.cos(t * rate * Math.PI * 2));
      return true;
    }
    this.end();
    return false;
  }

  /** Puts the props away and the room's tin back, leaving the walls in the new colour. */
  end() {
    if (this.avatar.prop === this.props.roller) this.avatar.detachFromHands();
    this.props.tin.removeFromParent();
    if (this.look.objects.paint) this.look.objects.paint.visible = true;
    paintWalls({ from: this.to });
    for (const g of [this.props.roller, this.props.tin]) g.traverse((m) => m.geometry?.dispose());
  }
}

export class Painter {
  /** ctx: { units, avatar, toast, release() (frees the pointer and the keys), lock() } */
  constructor(ctx) {
    this.ctx = ctx;
    this.picking = false;
    this.stroke = null;
    this.i = 0;
    this.bar = new PaintBar(PAINTS);
    this.esc = () => this.cancel();
    addEventListener('keydown', (e) => {
      if (!this.busy || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!this.picking || e.repeat) return;
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') this.pick((this.i + (e.code === 'ArrowLeft' ? PAINTS.length - 1 : 1)) % PAINTS.length);
      else if (e.code === 'Enter' || e.code === 'KeyE') this.paint();
    }, true);
  }

  /** Whether the strip is open or the stroke runs: the player is busy (main.js engaged.paint). */
  get busy() {
    return this.picking || !!this.stroke;
  }

  /** The walls' colour index now. */
  get now() {
    return this.ctx.units.home?.paint || 0;
  }

  /** Opens the swatch strip at the tin, on the walls' colour. */
  start() {
    if (this.busy || !this.ctx.units.inside || !this.ctx.units.room?.look) return false;
    this.picking = true;
    this.ctx.release();
    pushEsc(this.esc);
    this.bar.show({ pick: (i) => this.pick(i), paint: () => this.paint(), cancel: () => this.cancel() });
    this.pick(this.now);
    return true;
  }

  /** Shows colour i on the walls and on the strip. */
  pick(i) {
    this.i = i;
    paintWalls({ from: PAINTS[i] });
    this.bar.set(i, this.now, 'Paint · ' + money(HOME.paint), i !== this.now);
  }

  /** Puts the walls back and closes the strip. */
  cancel() {
    if (!this.picking) return;
    paintWalls({ from: PAINTS[this.now] });
    this.close();
  }

  close() {
    this.picking = false;
    this.bar.hide();
    popEsc(this.esc);
    this.ctx.lock();
  }

  /** Buys the picked colour, then rolls it on. */
  paint() {
    const from = this.now, to = this.i, b = this.ctx.units.room;
    if (!this.picking || to === from || !b?.look) return;
    const r = repaint(to);
    if (!r.ok) {
      this.ctx.toast?.(r.err === 'funds' ? 'Not enough on your meal plan' : 'Can\'t repaint now', 1800);
      return this.cancel();
    }
    this.close();
    const P = b.pl.P, [s, t] = this.ctx.units.planPos();
    this.stroke = new PaintStroke({ avatar: this.ctx.avatar, look: b.look, P, from: PAINTS[from], to: PAINTS[to], at: wallPoint(P, s, t) });
  }

  update(dt) {
    if (this.picking && !this.ctx.units.inside) this.cancel();
    if (this.stroke && (!this.ctx.units.inside || !this.stroke.update(dt))) {
      if (this.ctx.units.inside) this.stroke = null;
      else {
        this.stroke.end();
        this.stroke = null;
      }
    }
  }
}
