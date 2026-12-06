// The starting grid in the world: at the countdown the minigame that owns a race puts the player on the slot the Race
// object gave them (grid.js), with the bike they ride or the coupe they drive, and holds them there until the go.
// The jump is announced to the world room first (net.travel), as a teleport is, so other players see a snap.
import { ground } from '../kit/clubkit.js';

/** ctx: { player, bike, cam, physics, net }; slot: [x, z, heading]. Snaps to the ground, or a roof the player is level with. */
export function placeOnSlot(ctx, slot) {
  const P = ctx.player, [x, z, h] = slot;
  ctx.net?.travel?.(x, z);
  if (P.driving) P.driving.place(x, z, h);
  else {
    const floor = ground(x, z);
    P.pos.set(x, ctx.physics ? ctx.physics.groundAt(x, z, P.pos.y + 2, floor) : floor, z);
    P.vel.set(0, 0, 0);
    P.heading = h;
    if (P.riding && ctx.bike) {
      ctx.bike.pos.copy(P.pos);
      ctx.bike.heading = h;
      ctx.bike.speed = 0;
    }
  }
  if (ctx.cam) ctx.cam.yaw = h + Math.PI;
}

/** Keeps the player on their slot through the countdown: they can look, turn and hop in place but cover no ground. */
export function holdOnSlot(ctx, slot) {
  const P = ctx.player, D = P.driving, [x, z, h] = slot;
  if (D) {
    D.vx = D.vz = D.speed = 0;
    if (D.it && Math.hypot(D.it.x - x, D.it.z - z) > 0.05) D.place(x, z, h);
    return;
  }
  P.pos.x = x;
  P.pos.z = z;
  P.vel.x = P.vel.z = 0;
  if (P.riding && ctx.bike) ctx.bike.speed = 0;
}
