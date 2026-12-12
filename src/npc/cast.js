import * as THREE from 'three';
import { makeBodies } from './npcbody.js';
import { NpcHud } from './npcui.js';
import { paintMaterial } from '../render/paint.js';
import { ground, clamp } from '../activities/kit/clubkit.js';
import { bystander, flinchPose, registerBystanders } from './bystander.js';
import { pick, facing, bodyAxis } from '../core/interact.js';
import { ambient, REST } from './chatter.js';

const SKIN = ['#f1d0b5', '#e0b08f', '#c98e69', '#a8714f', '#7d4f35', '#5a3825'];
const HAIR = ['#1b1714', '#2e2119', '#4a3121', '#6b4a2b', '#a37b45', '#7a2f1d'];
/** How near (m) a player stands to talk to a cast NPC. */
export const TALK = 2.4;
const BARK = 5, LIE = 0.15;
/** Turns a standing body onto its back, feet at its position and head behind it. */
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

export function castLook(seed, shirt, pants) {
  const pick = (a, k) => a[Math.abs(Math.floor(Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453)) % a.length];
  return { shirt: new THREE.Color(shirt), pants: new THREE.Color(pants), skin: new THREE.Color(pick(SKIN, 1)), hair: new THREE.Color(pick(HAIR, 2)), flags: seed % 3 ? 3 : 2 };
}

/** A beachgoer's look: swimwear or underwear with bare arms, legs and feet. `top` colours the chest band (a bikini top or bra; omit it for bare-chested), `bottom` the trunks, bikini bottoms or briefs. */
export function beachLook(seed, top, bottom) {
  const look = castLook(seed, '#000000', bottom);
  look.shirt = top ? new THREE.Color(top) : look.skin.clone();
  look.flags = 1;
  look.swim = true;
  return look;
}

export class Cast {
  constructor(ctx, max) {
    this.ctx = ctx;
    this.bodies = makeBodies(paintMaterial, max);
    ctx.scene.add(this.bodies.people, this.bodies.umbrellas);
    this.materials = [this.bodies.people.material, this.bodies.umbrellas.material];
    this.list = [];
    /** Whether the cast stands inside a building (an NPC's own `indoor` overrides it): its bodies then take the indoor light (npcbody.js). */
    this.indoor = false;
    this.time = 0;
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.p = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.pose = [0, 0, 0, 0, 0, 0, 1];
    registerBystanders(() => this.live && this.list);
  }

  add(o) {
    const n = { act: 'stand', heading: 0, scale: 1, line: 0, bubble: '', until: 0, near: false, shown: true, seat: 0, ...o };
    n.phase = this.list.length * 1.7;
    n.target = bystander((text) => this.say(n, text, 2600));
    n.target.name = n.name;
    n.y = ground(n.x, n.z);
    this.list.push(n);
    return n;
  }

  place(n, x, z, heading = n.heading) {
    n.x = x;
    n.z = z;
    n.y = ground(x, z);
    n.heading = heading;
  }

  say(n, text, ms = 3600) {
    n.bubble = text;
    n.until = performance.now() + ms;
  }

  talk(n) {
    if (!n.lines?.length) return;
    const local = n.context && !n.lastContext && n.context();
    this.say(n, local || n.lines[n.line++ % n.lines.length]);
    n.lastContext = !!local;
  }

  get nearest() {
    const P = this.ctx.player;
    if (P.riding || P.driving || P.swimming) return (this.focus = null);
    const near = [];
    for (const n of this.list) {
      if (!n.shown || !n.lines?.length || Math.abs(P.pos.y - n.y) >= 2.5) continue;
      const b = bodyAxis(n);
      if (Math.hypot(b.x - P.pos.x, b.z - P.pos.z) < TALK) near.push({ key: n, x: b.x, z: b.z });
    }
    this.focus = near.length ? pick(near, P.pos, facing(this.ctx.camera), this.focus).key : null;
    return this.focus;
  }

  update(dt, on) {
    if (!on) {
      if (this.live) {
        this.bodies.begin(this.time);
        this.bodies.end();
      }
      this.live = false;
      return;
    }
    this.live = true;
    this.time += dt;
    const P = this.ctx.player.pos, pose = this.pose, t = this.time;
    this.bodies.begin(t);
    for (const n of this.list) {
      if (!n.shown) continue;
      const dx = P.x - n.x, dz = P.z - n.z, d = Math.hypot(dx, dz);
      const near = d < BARK && Math.abs(P.y - n.y) < 2.5;
      const now = performance.now();
      if (near && !n.near && now > n.until + 4000 && now > (n.rest || 0) && ambient(3600, now)) {
        this.talk(n);
        n.rest = now + REST;
      }
      n.near = near;
      let amp = 0, arm = 0, sit = 0, wave = 0, look = 0;
      if (n.act === 'walk') {
        n.phase += dt * 4.9 * (n.speed || 1.3);
        amp = 0.55;
        arm = 0.45;
      } else if (n.act === 'type') {
        n.phase += dt * 15;
        sit = 0.86;
        arm = 0.5;
      } else if (n.act === 'sit') sit = 0.86;
      else if (n.act === 'paint') wave = 0.55 + 0.35 * Math.sin(t * 5 + n.phase);
      else if (n.act === 'cheer') wave = 0.5 + 0.5 * Math.sin(t * 3 + n.phase);
      else if (n.act === 'stretch') {
        amp = 0.3 * (0.5 + 0.5 * Math.sin(t * 0.7 + n.phase));
        wave = 0.5 + 0.5 * Math.sin(t * 0.7 + n.phase + 1.5);
      }
      else if (n.act === 'aim') wave = 0.9;
      if (n.act !== 'walk' && n.act !== 'lie' && d < 8) {
        const a = Math.atan2(dx, dz) - n.heading;
        look = clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.1, 1.1);
      } else if (n.act === 'stand') look = Math.sin(t * 0.4 + n.phase) * 0.5;
      pose[0] = n.phase; pose[1] = amp; pose[2] = arm; pose[3] = sit; pose[4] = wave; pose[5] = look;
      this.p.set(n.x, n.y + (n.act === 'lie' ? LIE * n.scale : sit ? n.seat - 0.86 * n.scale : Math.abs(Math.sin(n.phase)) * amp * 0.06), n.z);
      this.q.setFromAxisAngle(this.up, n.heading);
      if (n.act === 'lie') this.q.multiply(FLAT);
      this.m4.compose(this.p, this.q, this.s.setScalar(n.scale));
      if (!n.bodyless) this.bodies.add(this.m4, n.look, flinchPose(n.target, this.m4, pose, n.look, n.heading, n.scale, dt), false, n.target.paint, null, n.indoor ?? this.indoor);
    }
    this.bodies.end();
  }

  hud(show) {
    if (!show && !this.npcHud) return;
    this.npcHud ??= new NpcHud();
    const items = [], now = performance.now(), P = this.ctx.player.pos;
    for (const n of this.list) {
      if (!n.shown) continue;
      const d = Math.hypot(n.x - P.x, n.z - P.z);
      const y = n.y + (n.act === 'type' ? 1.45 : n.act === 'sit' ? 1.2 : n.act === 'lie' ? 0.6 : n.tagY ?? 2.05) * n.scale + (n.act === 'sit' ? n.seat : 0);
      if (n.bubble && now < n.until && d < 30) items.push({ x: n.x, y: y + 0.32, z: n.z, html: n.bubble, kind: 'say' });
      if (d < 12 && n.name) items.push({ x: n.x, y, z: n.z, html: n.name, kind: 'name', opacity: Math.max(0.35, 1 - d / 12) });
    }
    this.npcHud.render(items, this.ctx.camera, show);
  }
}
