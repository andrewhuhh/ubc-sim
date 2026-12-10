// The courier's bag (courier.js): a paper takeout bag hanging from the left hand while a picked-up order is carried on
// foot. It stays upright under the hand as the arm swings. Other players see it through the 'cbag' message (1 on, 0 off),
// re-sent to late joiners on 'join' and dropped with the player on 'leave'. Stowed (hidden, still carried) in a vehicle,
// on the bike, swimming, or while the left hand holds something else (a two-handed held object, a rod, a fight ball).
import * as THREE from 'three';
import { paintMaterial } from '../../render/paint.js';

const KRAFT = '#b98a55', FOLD = '#a77a48', LABEL = '#f4efe2', HANDLE = '#7d5a33';
/** Where the handles sit under the left hand's bone (m, the bone's frame), and how far the bag's top hangs below them. */
const GRIP = new THREE.Vector3(0, -0.075, 0.01), DROP = 0.07;

function merge(parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [g0, hex] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    c.set(hex);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

/** The bag: its handles' top at the origin and the bag below, its wide face along x. */
export function bagGeometry() {
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const handle = (z) => new THREE.TorusGeometry(0.045, 0.006, 4, 10, Math.PI).translate(0, -0.045, z);
  return merge([
    [box(0.22, 0.24, 0.13, 0, -DROP - 0.12, 0), KRAFT],
    [box(0.224, 0.025, 0.134, 0, -DROP - 0.012, 0), FOLD],
    [box(0.1, 0.07, 0.004, 0, -DROP - 0.12, 0.066), LABEL],
    [handle(0.035), HANDLE],
    [handle(-0.035), HANDLE],
  ]);
}

/** The bag's one material, shared by every bag (yours, other players', the sender's). */
export const bagMaterial = () => paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true }), { snow: false });

const _q = new THREE.Quaternion(), _r = new THREE.Quaternion();

export class CourierBag {
  /** ctx: { avatar, net, players, player, stowed: () => boolean (the local player's hands are taken) } */
  constructor(ctx) {
    this.ctx = ctx;
    this.geo = bagGeometry();
    this.material = bagMaterial();
    this.materials = [this.material];
    this.carrying = false;
    this.on = false;
    this.self = this.mesh();
    this.remote = new Map();
    const { net } = ctx;
    net.on('join', (peer) => { if (this.on) this.send(peer.id); });
    net.on('leave', (peer) => this.drop(peer.id));
    net.on('cbag', (d, id) => {
      if (!id) return;
      if (d !== 1) return this.drop(id);
      if (!this.remote.has(id)) this.remote.set(id, this.mesh());
    });
  }

  mesh() {
    const m = new THREE.Mesh(this.geo, this.material);
    m.castShadow = true;
    m.visible = false;
    return m;
  }

  drop(id) {
    this.remote.get(id)?.removeFromParent();
    this.remote.delete(id);
  }

  /** Whether the local player carries an order (picked up, not yet handed over). */
  carry(on) {
    this.carrying = !!on;
  }

  send(to) {
    this.ctx.net.send('cbag', this.on ? 1 : 0, to);
  }

  update() {
    const P = this.ctx.player;
    const on = this.carrying && !(P.driving || P.riding || P.swimming || this.ctx.stowed());
    if (on !== this.on) {
      this.on = on;
      this.send();
    }
    this.hang(this.ctx.avatar, this.self, on);
    for (const [id, m] of this.remote) this.hang(this.ctx.players.entries.get(id)?.avatar, m, true);
  }

  /** Hangs `m` upright from the avatar's left hand, unless that hand holds something else. */
  hang(av, m, on) {
    const free = !!av && on && av.body.visible && !(av.carryW > 0.05 && av.cw[1] > 0) && !(av.rodW > 0.05) && !(av.ballW > 0.05);
    m.visible = free;
    if (!free) return;
    const hand = av.hands[1];
    if (m.parent !== hand) hand.add(m);
    m.position.copy(GRIP);
    hand.updateWorldMatrix(true, false);
    hand.getWorldQuaternion(_q);
    av.root.getWorldQuaternion(_r);
    m.quaternion.copy(_q.invert().multiply(_r));
  }
}
