import * as THREE from 'three';
import { paintMaterial, readable } from '../../render/paint.js';
import { makeBodies } from '../../npc/npcbody.js';
import { merge, canvasTex } from './clubkit.js';
import { bindings as K } from '../../core/bindings.js';
import { bystander, flinchPose, registerBystanders } from '../../npc/bystander.js';
import { ambient, REST } from '../../npc/chatter.js';
import { gameNow } from '../../net/clock.js';

const SHIRTS = ['#2b4a7a', '#7a2b33', '#2f6b4f', '#d6b14a', '#e8e4dc', '#3b3f46', '#8a5a9e', '#c9663a', '#4f86b8', '#1f2a44', '#b83b5e', '#002145', '#f2a900', '#6b8f71'];
const PANTS = ['#2d3340', '#24334f', '#3c4f6e', '#1d1f23', '#6f6a5c', '#8a7b62', '#4a4f58'];
const SKIN = ['#f1d0b5', '#e0b08f', '#c98e69', '#a8714f', '#7d4f35', '#5a3825'];
const HAIR = ['#1b1714', '#2e2119', '#4a3121', '#6b4a2b', '#a37b45', '#d8c08a', '#7a2f1d'];
const proj = new THREE.Vector3();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
/** Interiors events (not network messages). */
const [OPEN, CLOSE] = ['open', 'close'];
export const pick = (a) => a[Math.floor(Math.random() * a.length)];

export function npcLook(seed, o = {}) {
  let a = (seed * 2654435761) >>> 0;
  const r = () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296);
  const c = (list, hex) => new THREE.Color(hex || list[Math.floor(r() * list.length)]);
  return { shirt: c(SHIRTS, o.shirt), pants: c(PANTS, o.pants), skin: c(SKIN), hair: c(HAIR), umbrella: new THREE.Color('#1f2a44'), flags: o.flags ?? (r() < 0.5 ? 1 : 0) + (r() < 0.7 ? 2 : 0), hasUmbrella: false };
}

export const gameHour = () => gameNow().hour;

export const keyChip = (id, label) => '<span class="vk-key" data-touch="' + K.code(id) + '" data-label="' + esc(label) + '">' + K.hint(id) + '<i>' + esc(label) + '</i></span>';

export class Site {
  /**
   * A venue's place in an interior: the interior's frame, and the spots its layout tags with the venue's id
   * (`room.spot('venue', s, t, level, { tag: { venue: id, role } })`), bound while that interior is open. The venue's
   * cast stands in the interior's own frame (s, t) on its level, so nothing about the room is laid out here.
   */
  constructor(ctx, match, id) {
    this.ctx = ctx;
    this.id = id;
    this.it = ctx.interiors?.find(match) ?? null;
    this.o = this.it?.frame ?? { x: 0, z: 0, a: 0 };
    this.ux = Math.cos(this.o.a);
    this.uz = Math.sin(this.o.a);
    this.y = 0;
    this.spots = null;
    this.group = new THREE.Group();
    this.group.position.set(this.o.x, 0, this.o.z);
    this.group.rotation.y = -this.o.a;
    this.group.visible = false;
    ctx.scene.add(this.group);
    ctx.interiors?.riders.push(this.group);
    if (!this.it) return;
    ctx.interiors.on(OPEN, (e, st) => {
      if (e !== this.it) return;
      const mine = (st.spots || []).filter((sp) => sp.tag?.venue === id);
      this.spots = mine.length ? mine : null;
      this.y = mine[0]?.y ?? 0;
      this.group.position.y = this.y;
      this.group.updateMatrixWorld(true);
      this.onBind?.();
    });
    ctx.interiors.on(CLOSE, (e) => {
      if (e !== this.it) return;
      this.spots = null;
      this.group.visible = false;
    });
  }

  get ready() {
    return !!this.spots;
  }

  /** The first spot with this role, or every one with all. */
  spot(role) {
    return this.spots?.find((sp) => sp.tag.role === role) ?? null;
  }

  all(role) {
    return this.spots?.filter((sp) => sp.tag.role === role) ?? [];
  }

  /** A spot's heading in the interior's frame (a cast member's yaw), and its unit direction in (s, t). */
  yaw(sp) {
    return sp.heading + this.o.a;
  }

  dir(sp) {
    const y = this.yaw(sp);
    return [Math.sin(y), Math.cos(y)];
  }

  pt(s, t, y = 0) {
    return new THREE.Vector3(this.o.x + this.ux * s - this.uz * t, this.y + y, this.o.z + this.uz * s + this.ux * t);
  }

  local(p) {
    const dx = p.x - this.o.x, dz = p.z - this.o.z;
    return [dx * this.ux + dz * this.uz, -dx * this.uz + dz * this.ux];
  }

  get here() {
    const P = this.ctx.player.pos;
    return !!this.spots && this.ctx.interiors.inside === this.it && Math.abs(P.y - this.y) < 1.6;
  }

  /** Whether the player is on this level within r of a spot. */
  near(sp, r) {
    if (!sp || !this.here) return false;
    const P = this.ctx.player.pos;
    return Math.hypot(P.x - sp.x, P.z - sp.z) < r;
  }

  /** Whether the player is in rect [s0, s1, t0, t1] of the interior's frame on this level. */
  within([s0, s1, t0, t1]) {
    if (!this.here) return false;
    const [s, t] = this.local(this.ctx.player.pos);
    return s > s0 && s < s1 && t > t0 && t < t1;
  }

  mesh(parts, mat) {
    const m = new THREE.Mesh(merge(parts), mat);
    m.castShadow = m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  sign(w, h, mat) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    this.group.add(m);
    return m;
  }

  show() {
    this.group.visible = !!this.spots && this.ctx.interiors.inside === this.it;
    return this.group.visible;
  }
}

export const box = (w, h, d, s, y, t, rot = 0) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0).rotateY(rot).translate(s, y, t);
export const cyl = (r0, r1, h, s, y, t, n = 10) => new THREE.CylinderGeometry(r0, r1, h, n).translate(s, y + h / 2, t);
export const propMaterial = () => paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, flatShading: true }));
export const signMaterial = (w, h, draw) => readable(paintMaterial(new THREE.MeshStandardMaterial({ map: canvasTex(w, h, draw), roughness: 0.8 })));

export class Cast {
  /** spare: room for people added later (a café's customers, a class stood on its marks when the interior opens). */
  constructor(site, people, spare = 12) {
    this.site = site;
    this.people = [];
    people.forEach((p, i) => this.add({ ...p, look: p.look || npcLook(i * 31 + (p.seed || 0)), s0: p.s, t0: p.t }));
    this.bodies = makeBodies(paintMaterial, Math.max(1, people.length + spare));
    site.group.add(this.bodies.people);
    this.materials = [this.bodies.people.material];
    this.layer = Cast.layer();
    this.pool = [];
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.sc = new THREE.Vector3();
    this.p = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.time = 0;
    site.group.updateMatrixWorld(true);
    registerBystanders(() => site.group.visible && this.people);
  }

  static layer() {
    let el = document.getElementById('social-tags');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'social-tags';
    document.body.insertBefore(el, document.getElementById('hud'));
    return el;
  }

  add(n) {
    const c = { yaw: 0, scale: 1, pose: [0, 0, 0, 0, 0, 0, 1], say: '', until: 0, near: false, next: 0, line: 0, ...n };
    c.target = bystander((text) => this.speak(c, text, 2600));
    c.target.name = c.name;
    this.people.push(c);
    return c;
  }

  remove(c) {
    this.people = this.people.filter((x) => x !== c);
  }

  speak(c, text, ms = 3200) {
    c.say = text;
    c.until = performance.now() + ms;
  }

  world(c, y = 0) {
    return this.site.pt(c.s, c.t, (c.y || 0) + y);
  }

  nearest(r = 2.2) {
    if (!this.site.here) return null;
    const P = this.site.ctx.player.pos;
    let best = null, bd = r;
    for (const c of this.people) {
      if (!c.lines) continue;
      const w = this.world(c), d = Math.hypot(w.x - P.x, w.z - P.z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  chat(c) {
    this.speak(c, c.lines[c.line++ % c.lines.length], 3600);
    c.next = performance.now() + 9000;
  }

  greet() {
    if (!this.site.here) return;
    const P = this.site.ctx.player.pos, now = performance.now();
    for (const c of this.people) {
      if (!c.lines) continue;
      const w = this.world(c), d = Math.hypot(w.x - P.x, w.z - P.z);
      if (d < 3 && !c.near && now > c.next && ambient(3600, now)) {
        this.chat(c);
        c.next = now + REST;
      }
      if (d < 3) c.near = true;
      else if (d > 4.5) c.near = false;
    }
  }

  render(time) {
    const b = this.bodies, dt = Math.max(0, time - this.time), g = this.site.group;
    this.time = time;
    b.begin(time);
    for (const c of this.people) {
      this.p.set(c.s, c.y || 0, c.t);
      this.q.setFromAxisAngle(this.up, c.yaw);
      this.sc.setScalar(c.scale);
      this.m.compose(this.p, this.q, this.sc);
      b.add(this.m, c.look, flinchPose(c.target, this.m, c.pose, c.look, c.yaw + g.rotation.y, c.scale, dt, g.matrixWorld), false, c.target.paint, null, !!this.site.it);
    }
    b.end();
  }

  tags(camera, show) {
    const items = [];
    if (show) {
      const now = performance.now(), P = this.site.ctx.player.pos;
      for (const c of this.people) {
        const w = this.world(c, 2.05 * c.scale - (c.pose[3] > 0 ? c.pose[3] * 0.6 : 0));
        const d = Math.hypot(w.x - P.x, w.z - P.z);
        if (c.say && now < c.until && d < 16) items.push([w.clone().setY(w.y + 0.3), esc(c.say), 'say']);
        if (c.name && d < 7) items.push([w, esc(c.name) + (c.role ? ' <small>' + esc(c.role) + '</small>' : ''), 'name']);
      }
    }
    const W = innerWidth, H = innerHeight;
    let used = 0;
    for (const [w, html, kind] of items) {
      proj.copy(w).project(camera);
      if (proj.z > 1 || Math.abs(proj.x) > 1.05 || Math.abs(proj.y) > 1.05) continue;
      if (used === this.pool.length) {
        const el = document.createElement('div');
        this.layer.append(el);
        this.pool.push({ el, html: '', cls: '' });
      }
      const slot = this.pool[used++];
      if (slot.html !== html) { slot.el.innerHTML = html; slot.html = html; }
      const cls = 'npc-tag ' + kind;
      if (slot.cls !== cls) { slot.el.className = cls; slot.cls = cls; }
      slot.el.style.display = 'block';
      slot.el.style.transform = 'translate(' + ((proj.x + 1) / 2 * W).toFixed(1) + 'px,' + ((1 - proj.y) / 2 * H).toFixed(1) + 'px) translate(-50%,-100%)';
    }
    for (let i = used; i < this.pool.length; i++) this.pool[i].el.style.display = 'none';
  }
}

const midi = (n) => 440 * 2 ** ((n - 69) / 12);

export class Groove {
  /** drums: false plays the chords alone, held on every beat (a choir), with no kit. */
  constructor(sound, bpm, { drums = true } = {}) {
    this.s = sound;
    this.drums = drums;
    this.beat = 60 / bpm;
    this.origin = performance.now() / 1000;
    this.until = 0;
    this.gain = null;
  }

  now() {
    return performance.now() / 1000 - this.origin;
  }

  out() {
    const s = this.s;
    if (!this.gain) {
      this.gain = s.ctx.createGain();
      this.gain.gain.value = 0;
      this.gain.connect(s.musicBus || s.sfx);
    }
    return this.gain;
  }

  voice(type, f0, f1, at, dur, vol, out) {
    const ctx = this.s.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, at + dur * 0.7);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  tick(at, dur, vol, out, f = 7000) {
    const ctx = this.s.ctx, src = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.s.white;
    hp.type = 'highpass';
    hp.frequency.value = f;
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(hp).connect(g).connect(out);
    src.start(at, Math.random(), dur + 0.02);
  }

  note(i, at, chords, out) {
    const step = i % 8, beat = step >> 1, bar = Math.floor(i / 8), ch = chords[bar % chords.length];
    if (!this.drums) {
      if (step === 0) this.voice('sine', midi(ch[0] - 12), midi(ch[0] - 12), at, this.beat * 3.8, 0.12, out);
      if (step % 2 === 0) for (const n of ch) this.voice('sine', midi(n), midi(n), at, this.beat * 0.95, 0.05, out);
      return;
    }
    if (step === 0 || step === 4) this.voice('sine', 130, 48, at, 0.28, 0.5, out);
    if (step % 2 === 0) {
      this.voice('square', 560, 560, at, 0.07, 0.035, out);
      this.voice('square', 845, 845, at, 0.07, 0.025, out);
    }
    this.tick(at, step % 2 ? 0.03 : 0.05, step % 2 ? 0.05 : 0.08, out);
    if (step === 7 || step === 6) this.voice('sine', step === 7 ? 330 : 240, 200, at, 0.14, 0.16, out);
    if ([0, 3, 6].includes(step)) this.voice('triangle', midi(ch[0] - 24 + (step === 6 ? 7 : 0)), midi(ch[0] - 24 + (step === 6 ? 7 : 0)), at, this.beat * 0.9, 0.3, out);
    if (step % 2 === 1 && beat !== 3) for (const n of ch) this.voice('triangle', midi(n), midi(n), at, 0.16, 0.05, out);
  }

  update(on, chords) {
    const s = this.s;
    if (!s?.live?.() || !s.white) return;
    const out = this.out(), ctx = s.ctx, t = this.now(), half = this.beat / 2;
    out.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, on ? 0.3 : 0.6);
    if (!on) {
      this.until = 0;
      return;
    }
    const from = Math.max(Math.ceil(t / half), this.until);
    for (let i = from; i * half < t + 0.25; i++) {
      this.note(i, ctx.currentTime + Math.max(0, i * half - t), chords, out);
      this.until = i + 1;
    }
  }
}
