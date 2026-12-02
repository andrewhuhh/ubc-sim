import * as THREE from 'three';
import { paintMaterial, readable } from '../../render/paint.js';
import { makeBodies } from '../../npc/npcbody.js';
import { GROUND } from '../../world/terrain.js';
import { at } from '../../landmarks/landmarks.js';
import { colliders, ARCH } from '../../world/colliders.js';
import { merge, canvasTex } from './clubkit.js';
import { bindings as K } from '../../core/bindings.js';
import { bystander, flinchPose } from '../../npc/bystander.js';
import { hitTargets } from '../../core/targets.js';
import { ambient, REST } from '../../npc/chatter.js';

const SHIRTS = ['#2b4a7a', '#7a2b33', '#2f6b4f', '#d6b14a', '#e8e4dc', '#3b3f46', '#8a5a9e', '#c9663a', '#4f86b8', '#1f2a44', '#b83b5e', '#002145', '#f2a900', '#6b8f71'];
const PANTS = ['#2d3340', '#24334f', '#3c4f6e', '#1d1f23', '#6f6a5c', '#8a7b62', '#4a4f58'];
const SKIN = ['#f1d0b5', '#e0b08f', '#c98e69', '#a8714f', '#7d4f35', '#5a3825'];
const HAIR = ['#1b1714', '#2e2119', '#4a3121', '#6b4a2b', '#a37b45', '#d8c08a', '#7a2f1d'];
const proj = new THREE.Vector3();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
export const pick = (a) => a[Math.floor(Math.random() * a.length)];

export function npcLook(seed, o = {}) {
  let a = (seed * 2654435761) >>> 0;
  const r = () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296);
  const c = (list, hex) => new THREE.Color(hex || list[Math.floor(r() * list.length)]);
  return { shirt: c(SHIRTS, o.shirt), pants: c(PANTS, o.pants), skin: c(SKIN), hair: c(HAIR), umbrella: new THREE.Color('#1f2a44'), flags: o.flags ?? (r() < 0.5 ? 1 : 0) + (r() < 0.7 ? 2 : 0), hasUmbrella: false };
}

export function vancouverHour() {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Vancouver', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date());
  return Number(p.find((x) => x.type === 'hour').value) + Number(p.find((x) => x.type === 'minute').value) / 60;
}

export const keyChip = (id, label) => '<span class="vk-key" data-touch="' + K.code(id) + '" data-label="' + esc(label) + '">' + K.hint(id) + '<i>' + esc(label) + '</i></span>';

export class Site {
  constructor(ctx, match, f) {
    const it = ctx.interiors.items.find(match);
    ctx.interiors.doorsFor(it);
    this.ctx = ctx;
    this.it = it;
    this.f = f;
    this.o = it.frame;
    this.ux = Math.cos(this.o.a);
    this.uz = Math.sin(this.o.a);
    this.y = it.floor + GROUND + (it.spec.levels?.[f] ?? 0);
    this.group = new THREE.Group();
    this.group.position.set(this.o.x, this.y, this.o.z);
    this.group.rotation.y = -this.o.a;
    this.group.visible = false;
    ctx.scene.add(this.group);
  }

  pt(s, t, y = 0) {
    const [x, z] = at(this.o, s, t);
    return new THREE.Vector3(x, this.y + y, z);
  }

  local(p) {
    const dx = p.x - this.o.x, dz = p.z - this.o.z;
    return [dx * this.ux + dz * this.uz, -dx * this.uz + dz * this.ux];
  }

  heading(ds, dt) {
    return Math.atan2(this.ux * ds - this.uz * dt, this.uz * ds + this.ux * dt);
  }

  get here() {
    const P = this.ctx.player.pos;
    return this.ctx.interiors.inside?.it === this.it && Math.abs(P.y - this.y) < 1.6;
  }

  within(r, s0, s1, t0, t1) {
    if (!this.here) return false;
    const [s, t] = this.local(this.ctx.player.pos);
    return s > s0 - r && s < s1 + r && t > t0 - r && t < t1 + r;
  }

  solid(s, t, ds, dt, h, rot = 0) {
    const p = this.pt(s, t);
    const c = Math.cos(rot), n = Math.sin(rot);
    colliders.obb(p.x, p.z, this.ux * c - this.uz * n, this.uz * c + this.ux * n, ds / 2, dt / 2, this.y - 0.1, this.y + h, ARCH);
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
    this.group.visible = this.ctx.interiors.inside?.it === this.it;
    return this.group.visible;
  }
}

export const box = (w, h, d, s, y, t, rot = 0) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0).rotateY(rot).translate(s, y, t);
export const cyl = (r0, r1, h, s, y, t, n = 10) => new THREE.CylinderGeometry(r0, r1, h, n).translate(s, y + h / 2, t);
export const propMaterial = () => paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, flatShading: true }));
export const signMaterial = (w, h, draw) => readable(paintMaterial(new THREE.MeshStandardMaterial({ map: canvasTex(w, h, draw), roughness: 0.8 })));

export class Cast {
  constructor(site, people) {
    this.site = site;
    this.people = [];
    people.forEach((p, i) => this.add({ ...p, look: p.look || npcLook(i * 31 + (p.seed || 0)), s0: p.s, t0: p.t }));
    this.bodies = makeBodies(paintMaterial, Math.max(1, people.length + 12));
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
    hitTargets.add({ targets: () => (site.group.visible ? this.people.map((c) => c.target) : []) });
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
      b.add(this.m, c.look, flinchPose(c.target, this.m, c.pose, c.look, c.yaw + g.rotation.y, c.scale, dt, g.matrixWorld), false, c.target.paint);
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
  constructor(sound, bpm) {
    this.s = sound;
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
