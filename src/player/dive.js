import { heightAt, WATER_LEVEL } from '../world/terrain.js';
import { TOUCH } from '../core/quality.js';
import { DIVE, diveWeight } from './divedata.js';
import { DiveKeys } from '../ui/divekeys.js';

const TURN = Math.PI * 2;

/**
 * Diving in the open sea (behind core/flags.js DIVE_OPEN; main.js builds it only then). While the player swims over the
 * sea (terrain under the waterline, no pool or basin, not indoors), holding crouch dives, holding jump rises and with
 * neither the diver floats back up to the surface swim. The floor and ceilings stay the player step's own (the terrain
 * and physics.groundAt under the feet, physics.headroom over the head); under a ceiling that hides the surface the diver
 * is steered out to open water. At the surface the swim, its hop and the mantle onto shore and docks are untouched.
 * A rising diver stops DIVE.gap under a ceiling, so the head never reaches the underside the walls take for an overlap.
 * Sets `player.diving` while a dive lasts (the camera rig and traverse read it).
 * ctx: player, physics, trav (Traverse: mantle, height()), indoors(), playing(), tips.
 */
export class Dive {
  constructor(ctx) {
    this.ctx = ctx;
    this.sea = false;
    this.held = false;
    this.out = null;
    this.lookT = 0;
    this.keys = TOUCH ? null : new DiveKeys();
  }

  /** The open sea at (x, z): terrain under the waterline and no pool or basin over it. */
  seaAt(x, z) {
    return heightAt(x, z) < WATER_LEVEL && this.ctx.physics.waterAt(x, z) == null;
  }

  /** The avatar's dive pose weight (Avatar.swim's o.dive): by depth while swimming at sea, else 0. */
  get pose() {
    return this.sea ? diveWeight(this.ctx.player.pos.y) : 0;
  }

  /** Depth of the swimmer's feet under the surface swim line, 0 at or above it. */
  get depth() {
    return Math.max(0, DIVE.line - this.ctx.player.pos.y);
  }

  /** One fixed step, before Traverse.move: down and up are the held crouch and jump actions, steer whether the player is steering. */
  step(dt, down, up, steer) {
    const { player: P, trav } = this.ctx;
    this.sea = !!P.swimming && !P.seat && !P.riding && !P.driving && !trav.mantle && !this.ctx.indoors() && this.seaAt(P.pos.x, P.pos.z);
    this.keys?.show(this.sea && this.ctx.playing());
    if (!this.sea) {
      this.held = P.diving = false;
      this.out = null;
      return false;
    }
    this.ctx.tips?.show('dive');
    if (down) this.held = true;
    else if (DIVE.line - P.pos.y < DIVE.surface) this.held = false;
    P.diving = this.held;
    if (!this.held) return false;
    const to = down ? -DIVE.sink : up ? DIVE.rise : DIVE.float;
    P.vel.y += (to - P.vel.y) * (1 - Math.exp(-DIVE.ease * dt));
    const tall = trav.height(), roof = this.ctx.physics.ceilingAt(P.pos.x, P.pos.z, P.pos.y + tall - 0.02);
    if (roof < Infinity) P.vel.y = Math.min(P.vel.y, Math.max(0, roof - DIVE.gap - tall - P.pos.y) / dt);
    if (!down) this.escape(dt, steer);
    return true;
  }

  /** Steers a diver held under a ceiling (a dock, pier or hull lower than the surface swim) toward open water. */
  escape(dt, steer) {
    const { player: P, physics, trav } = this.ctx, tall = trav.height(), clear = DIVE.line + tall;
    if (physics.ceilingAt(P.pos.x, P.pos.z, P.pos.y + tall - 0.05) >= clear) {
      this.out = null;
      return;
    }
    this.lookT -= dt;
    if (!this.out || this.lookT <= 0) {
      this.lookT = DIVE.relook;
      this.out = this.open(P.pos, tall, clear);
    }
    if (!this.out || steer) return;
    const dx = this.out.x - P.pos.x, dz = this.out.z - P.pos.z, d = Math.hypot(dx, dz) || 1, k = 1 - Math.exp(-DIVE.ease * dt);
    P.vel.x += ((dx / d) * DIVE.escape - P.vel.x) * k;
    P.vel.z += ((dz / d) * DIVE.escape - P.vel.z) * k;
  }

  /** The nearest point on DIVE.reach's rings over open sea with no ceiling under the surface swim, or null. */
  open(p, tall, clear) {
    const physics = this.ctx.physics;
    for (const r of DIVE.reach) {
      const n = Math.max(8, Math.ceil((TURN * r) / 2));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TURN, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
        if (this.seaAt(x, z) && physics.ceilingAt(x, z, p.y + tall - 0.05) >= clear) return { x, z };
      }
    }
    return null;
  }
}
