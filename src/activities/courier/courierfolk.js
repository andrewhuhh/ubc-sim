// Courier's sender and recipient (courier.js): one person standing at each end of the open job, at the stop's `hand`
// spot (courierdata.js). The one the job heads to is the handoff: a small talk target for the E pick. The other end
// lingers in place until the player is LINGER m away, so nobody vanishes in front of them; the recipient, gone while the
// player walked to the pickup, stands again once the order is picked up. With no job open, a third body, the walk-up
// sender (`offer`), stands at the pickup of the one board offer the client picked (courier.js) with the bag in hand.
// Three cast bodies in one instanced batch (npc/cast.js), plus the bag one sender holds.
import * as THREE from 'three';
import { Cast, castLook } from '../../npc/cast.js';
import { bodyAxis } from '../../core/interact.js';
import { STOPS, NAMES, handOf } from './courierdata.js';
import { bagGeometry } from './courierbag.js';

const TALK = 2.6, TURN = 6, LINGER = 40, SHOW = 220, TAG_Y = 2.05;
const SHIRTS = ['#2f6f4e', '#c0392b', '#1f7a8c', '#d9a03f', '#6b4fa0', '#e86a33'], PANTS = ['#1d2430', '#3b3f46', '#4a3a2a', '#26344a'];
const seedOf = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) >>> 0;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
/** The sender's bag in their body's frame: hanging from the right hand at their side. */
const SENDER_BAG = new THREE.Vector3(-0.29, 0.86, 0.02);

export class CourierFolk {
  /** ctx: { scene, camera, player, material: the bag material } */
  constructor(ctx) {
    this.ctx = ctx;
    this.cast = new Cast(ctx, 3);
    this.materials = this.cast.materials;
    this.sender = this.cast.add({ name: '', x: 0, z: 0, shown: false, tagY: TAG_Y });
    this.recipient = this.cast.add({ name: '', x: 0, z: 0, shown: false, tagY: TAG_Y });
    this.walker = this.cast.add({ name: '', x: 0, z: 0, shown: false, tagY: TAG_Y });
    for (const n of [this.sender, this.recipient, this.walker]) n.post = null;
    this.offerId = null;
    this.bag = new THREE.Mesh(bagGeometry(), ctx.material);
    this.bag.castShadow = true;
    this.bag.visible = false;
    ctx.scene.add(this.bag);
    this.job = null;
    this.state = null;
  }

  /** Stands the job's people at their stops: called whenever the job or its state changes (null: none open). */
  set(job) {
    const id = job?.id ?? null, state = job?.state ?? null;
    if (id === this.job && state === this.state) return;
    const fresh = id !== this.job;
    this.job = id;
    this.state = state;
    if (!job) {
      for (const n of [this.sender, this.recipient]) if (n.post) n.post.live = false;
      return;
    }
    const seed = seedOf(id), to = STOPS[job.to];
    if (fresh || (state === 'taken' && !this.sender.post)) this.stand(this.sender, job.from, seed, STOPS[job.from].name, ['Order for ' + to.name + '?']);
    if (fresh || (state === 'picked' && !this.recipient.post)) this.stand(this.recipient, job.to, seed + 1, NAMES[seed % NAMES.length], ['Is that my order?']);
    if (this.sender.post) Object.assign(this.sender.post, { live: state === 'taken', bag: state === 'taken' });
    if (this.recipient.post) this.recipient.post.live = state === 'picked';
  }

  /**
   * Stands the walk-up sender for board row `row` at its pickup, bag in hand, or sends them off (null). The same id
   * stands the same person the job's sender is once it is taken, so taking it swaps one body for the other in place.
   */
  offer(row) {
    const id = row?.id ?? null;
    if (id === this.offerId) return;
    this.offerId = id;
    if (!row) {
      this.walker.post = null;
      this.walker.shown = false;
      return;
    }
    this.stand(this.walker, row.from, seedOf(id), STOPS[row.from].name, ['Order for ' + STOPS[row.to].name + '?']);
    this.walker.post.bag = true;
  }

  /** The walk-up sender, when the player stands within talk reach on foot. */
  get offering() {
    return this.reach(this.walker.post ? this.walker : null);
  }

  /** An avatar look for person n's portrait (ui/face.js): their shirt, skin and hair. */
  faceOf(n) {
    const L = n?.look;
    return L && { build: 'broad', top: 'hoodie', hair: 'short', topColor: '#' + L.shirt.getHexString(), pantsColor: '#' + L.pants.getHexString(), skin: '#' + L.skin.getHexString(), hairColor: '#' + L.hair.getHexString(), outfit: 'none' };
  }

  stand(n, stop, seed, name, lines) {
    const h = handOf(stop);
    n.look = castLook(seed, SHIRTS[seed % SHIRTS.length], PANTS[(seed >> 3) % PANTS.length]);
    this.cast.place(n, h.x, h.z, h.heading);
    n.name = esc(name);
    n.target.name = n.name;
    n.lines = lines;
    n.line = 0;
    n.post = { stop, live: true, bag: false };
    n.shown = true;
  }

  /** The person to hand over to: the live end of the job, when the player stands within talk reach. */
  get active() {
    return this.reach(this.sender.post?.live ? this.sender : this.recipient.post?.live ? this.recipient : null);
  }

  /** Person n when the player stands within talk reach of them on foot, else null. */
  reach(n) {
    const P = this.ctx.player;
    if (P.riding || P.driving || P.swimming) return null;
    if (!n?.shown || Math.abs(P.pos.y - n.y) >= 2.5) return null;
    const b = bodyAxis(n);
    return Math.hypot(b.x - P.pos.x, b.z - P.pos.z) < TALK ? n : null;
  }

  /** A line from the person, as a speech bubble. */
  say(n, text) {
    this.cast.say(n, esc(text), 2600);
  }

  update(dt, play) {
    const P = this.ctx.player.pos;
    let any = false;
    for (const n of [this.sender, this.recipient, this.walker]) {
      if (!n.post) continue;
      const d = Math.hypot(P.x - n.x, P.z - n.z);
      if (!n.post.live && d > LINGER) n.post = null;
      n.shown = !!n.post && d < SHOW;
      if (!n.shown) continue;
      any = true;
      if (d < TURN) {
        const a = Math.atan2(P.x - n.x, P.z - n.z) - n.heading;
        n.heading += Math.atan2(Math.sin(a), Math.cos(a)) * (1 - Math.exp(-3 * dt));
      }
    }
    this.cast.bodies.people.visible = any;
    this.cast.bodies.umbrellas.visible = false;
    this.cast.update(dt, any);
    this.cast.hud(any && play);
    const s = this.sender.shown && this.sender.post?.bag ? this.sender : this.walker, held = !!s.shown && !!s.post?.bag;
    this.bag.visible = held;
    if (held) {
      this.bag.position.copy(SENDER_BAG).applyAxisAngle(THREE.Object3D.DEFAULT_UP, s.heading).add({ x: s.x, y: s.y, z: s.z });
      this.bag.rotation.set(0, s.heading, 0);
    }
  }
}
