// The home key's look (recall.js), for the player and everyone near them: while the recall channels, a column of light
// (races/beam.js, so its program is the race beam's, warmed at boot through `materials`) gathers around the avatar and,
// over the last stretch, lifts it off the ground; on completion the column flashes and takes it up. Arriving (in the room,
// or back where the recall started) the avatar comes down through a flash of the same column. Peers send it as the
// `rapture` event: 'c' channel, 'x' cancelled, 'g' gone, 'a' arrived; each keeps its own column from a small pool.
import * as THREE from 'three';
import { Beam } from '../races/beam.js';
import { RECALL } from './homedata.js';

/** The column's colour: dim while it gathers (additive, so the avatar inside stays readable), full at the flash. */
const DIM = new THREE.Color('#2e2a22'), GATHERED = new THREE.Color('#8f7b52'), COLOR = new THREE.Color('#fff1c8');
/** Columns kept for players at once (the player's own and peers'). */
const POOL = 4;
/** Share of the channel before the lift starts, and how high (m) it lifts by the end; the lift on completion and on arrival. */
const LIFT_FROM = 0.55, LIFT = 0.9, GONE_LIFT = 2.2, GONE = 0.45, ARRIVE = 0.9, ARRIVE_FROM = 1.6, FADE = 0.5;
/** How long a peer's event waits (s) for their avatar to show up (an arrival right after a region join). */
const WAIT = 2;

const ease = (k) => k * k * (3 - 2 * k);
const clamp = (k) => Math.max(0, Math.min(1, k));

export class Rapture {
  /** ctx: { scene, net, self() => { root (the own avatar's Object3D) }, avatarOf(peerId) => avatar | null } */
  constructor(ctx) {
    this.ctx = ctx;
    this.beams = Array.from({ length: POOL }, () => {
      const b = new Beam(ctx.scene);
      return b;
    });
    this.fx = new Map();
    ctx.net?.on('rapture', (data, from) => {
      if (typeof data === 'string' && 'cxga'.includes(data) && data.length === 1) this.play(from, data, false);
    });
  }

  /** What the loader's warm-up draws: the column's material. */
  get materials() {
    return [this.beams[0].mat];
  }

  /** The beams, which a realm keeps in the scene (main.js keep), so the arrival in the room shows. */
  get objects() {
    return this.beams.map((b) => b.mesh);
  }

  /** Plays phase `kind` ('c', 'x', 'g', 'a') for the player (`who` 'me', sent to peers when `send`) or a peer. */
  play(who, kind, send = who === 'me') {
    if (send) this.ctx.net?.send('rapture', kind);
    let f = this.fx.get(who);
    if (kind === 'x') {
      if (f) f.kind = 'x', f.t = 0;
      return;
    }
    if (!f) {
      const beam = this.beams.find((b) => ![...this.fx.values()].some((o) => o.beam === b));
      if (!beam) return;
      f = { beam, lift: 0, root: null, y: null, wait: WAIT, color: new THREE.Color() };
      this.fx.set(who, f);
    }
    Object.assign(f, { kind, t: 0, from: f.lift });
    if (kind === 'g') f.beam.flash();
    if (kind === 'a') f.beam.u.uFlash.value = 0.5;
  }

  rootOf(who) {
    return who === 'me' ? this.ctx.self()?.root : this.ctx.avatarOf?.(who)?.root ?? null;
  }

  /** After the avatars have been placed for the frame: moves each column onto its player and lifts them. */
  update(dt) {
    for (const [who, f] of this.fx) {
      const root = this.rootOf(who);
      if (f.root && f.root === root && f.y != null && root.position.y === f.y) root.position.y -= f.lift;
      if (!root) {
        if ((f.wait -= dt) > 0) continue;
        this.drop(who, f);
        continue;
      }
      f.t += dt;
      let lift = 0, r = 0.3, on = true;
      if (f.kind === 'c') {
        const k = clamp(f.t / RECALL.channel);
        r = 0.3 + 0.25 * ease(k);
        lift = LIFT * ease(clamp((k - LIFT_FROM) / (1 - LIFT_FROM)));
        f.color.copy(DIM).lerp(GATHERED, ease(k)).multiplyScalar(1 + 0.15 * Math.sin(f.t * 9) * k);
      } else if (f.kind === 'g') {
        const k = clamp(f.t / GONE);
        r = 0.75 * (1 - ease(k)) + 0.05;
        lift = f.from + (GONE_LIFT - f.from) * ease(k);
        on = k < 1;
      } else if (f.kind === 'a') {
        const k = clamp(f.t / ARRIVE);
        lift = ARRIVE_FROM * (1 - ease(k));
        r = 0.45 * (1 - clamp((f.t - ARRIVE) / FADE)) + 0.02;
        on = f.t < ARRIVE + FADE;
      } else {
        const k = clamp(f.t / 0.3);
        lift = f.from * (1 - ease(k));
        r = 0.3 * (1 - k);
        on = k < 1;
      }
      if (!on) {
        f.root = root;
        this.drop(who, f);
        continue;
      }
      if (f.kind !== 'c') f.color.copy(COLOR).multiplyScalar(f.kind === 'x' ? 0.3 : 0.6);
      f.lift = lift;
      f.beam.u.uR.value = r;
      const p = root.position;
      f.beam.place({ x: p.x, z: p.z, base: p.y, color: f.color });
      f.beam.update(dt);
      p.y += lift;
      f.root = root;
      f.y = p.y;
    }
  }

  drop(who, f) {
    if (f.root && f.y != null && f.root.position.y === f.y) f.root.position.y -= f.lift;
    f.beam.hide();
    this.fx.delete(who);
  }

  /** Whether the player's own column is up (the arrival or the lift is still playing). */
  get busy() {
    return this.fx.has('me');
  }
}
