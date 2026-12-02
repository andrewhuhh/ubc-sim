import * as THREE from 'three';
import { makeBodies } from '../../npc/npcbody.js';
import { paintMaterial } from '../../render/paint.js';
import { ground } from './clubkit.js';
import { bindings as K } from '../../core/bindings.js';
import { bystander, flinchPose } from '../../npc/bystander.js';
import { hitTargets } from '../../core/targets.js';
import { ambient } from '../../npc/chatter.js';

const SHIRTS = ['#0055b7', '#002145', '#f2a900', '#c8102e', '#2e7d4f', '#6b4fa0', '#e86a33', '#f1ece2', '#3d4f63', '#9fb8d6', '#d4587b', '#1f1f24'];
const PANTS = ['#26304a', '#3a3a40', '#6b5a45', '#1d2430', '#4a5a6a', '#8a7a62'];
const SKIN = ['#f1c9a5', '#e0ac85', '#c68863', '#9a6646', '#6e452c', '#f6d5b8'];
const HAIR = ['#1b1512', '#3b2619', '#6a4529', '#a87a4a', '#d9b77a', '#2a2a2e', '#7a2e1d'];
const TALK = 3.2, CHAT = 7, SAY_MS = 3600;
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

function seeded(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h ^= h >>> 12;
    return (h >>> 0) / 4294967296;
  };
}

export function makeLook(seed, shirt) {
  const r = seeded(seed);
  const pick = (list) => list[Math.floor(r() * list.length)];
  const c = (hex) => new THREE.Color(hex);
  return { shirt: c(shirt || pick(SHIRTS)), pants: c(pick(PANTS)), skin: c(pick(SKIN)), hair: c(pick(HAIR)), umbrella: c('#002145'), flags: (r() < 0.5 ? 1 : 0) + (r() < 0.6 ? 2 : 0), hasUmbrella: false };
}

export class Crew {
  constructor(ctx, defs) {
    this.ctx = ctx;
    this.bodies = makeBodies(paintMaterial, defs.length);
    this.materials = [this.bodies.people.material];
    ctx.scene.add(this.bodies.people);
    this.npcs = defs.map((d, i) => ({
      act: 'stand', heading: 0, lift: 0, amp: 0, arm: 0.05, sit: 0, kneel: 0, wave: 0, thr: 0, phase: i * 1.7, scale: 0.94 + ((i * 37) % 11) / 100, lines: [],
      ...d, x: d.at[0], z: d.at[1], y: 0, look: makeLook(d.name + i, d.shirt), line: 0, head: 0, bubble: '', until: 0,
    }));
    for (const n of this.npcs) {
      if (n.face) n.heading = Math.atan2(n.face[0] - n.x, n.face[1] - n.z);
      n.target = bystander((text) => this.say(n, text, 2600));
      n.target.name = n.name;
    }
    this.layer = document.createElement('div');
    this.layer.className = 'venue-tags';
    document.body.insertBefore(this.layer, document.getElementById('hud'));
    this.pool = [];
    this.near = null;
    this.chatAt = 0;
    this.time = 0;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.pose = [0, 0, 0, 0, 0, 0, 1];
    this.live = false;
    hitTargets.add({ targets: () => (this.live ? this.npcs.map((n) => n.target) : []) });
  }

  say(n, line, ms = SAY_MS) {
    n.bubble = line;
    n.until = performance.now() + ms;
  }

  talk() {
    const n = this.near;
    if (!n) return false;
    this.say(n, n.lines[n.line++ % n.lines.length], 4800);
    this.ctx.clubSound.tone('sine', 520, 640, 0.12, 0.03);
    return true;
  }

  get prompt() {
    return this.near ? K.hint('interact') + ' Talk to ' + this.near.name : '';
  }

  walk(n, dt) {
    const pts = n.path;
    n.seg ??= pts.map((a, i) => { const b = pts[(i + 1) % pts.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); });
    n.len ??= n.seg.reduce((a, b) => a + b, 0);
    n.s = ((n.s || 0) + n.speed * dt) % n.len;
    let s = n.s, i = 0;
    while (i < pts.length - 1 && s > n.seg[i]) s -= n.seg[i++];
    const a = pts[i], b = pts[(i + 1) % pts.length], k = Math.min(1, s / n.seg[i]);
    n.x = a[0] + (b[0] - a[0]) * k;
    n.z = a[1] + (b[1] - a[1]) * k;
    n.heading = Math.atan2(b[0] - a[0], b[1] - a[1]);
    n.amp = n.speed > 2.6 ? 0.9 : 0.55;
    n.arm = n.amp * 0.8;
    n.phase += dt * n.speed * 4.2;
  }

  step(n, dt) {
    const t = this.time;
    if (n.path && n.speed) return this.walk(n, dt);
    if (n.act === 'sit') { n.sit = 1; n.arm = 0.05 + 0.06 * Math.max(0, Math.sin(t * 0.7 + n.phase)); }
    else if (n.act === 'cheer') { n.wave = 0.5 + 0.5 * Math.max(0, Math.sin(t * 1.3 + n.phase)); n.amp = 0.15; n.phase += dt * 7; }
    else if (n.act === 'throw') n.thr = Math.max(0, Math.sin(t * 1.6 + n.phase)) * 2;
    else if (n.act === 'kneel') n.kneel = 1;
    else if (n.act === 'stretch') { n.kneel = 0.5 + 0.5 * Math.sin(t * 0.8 + n.phase); n.arm = 0.4; }
    else if (n.act === 'stand') n.arm = 0.05 + 0.08 * Math.max(0, Math.sin(t * 0.6 + n.phase));
  }

  update(dt, camera, show) {
    const P = this.ctx.player.pos;
    this.time += dt;
    this.live = true;
    this.bodies.begin(this.time);
    let best = TALK, near = null;
    for (const n of this.npcs) {
      this.step(n, dt);
      n.y = ground(n.x, n.z) + n.lift;
      const dx = P.x - n.x, dz = P.z - n.z, d = Math.hypot(dx, dz);
      const a = angleTo(n.heading, Math.atan2(dx, dz));
      n.head += ((d < 7 && Math.abs(a) < 1.9 ? Math.max(-1.1, Math.min(1.1, a)) : 0) - n.head) * (1 - Math.exp(-5 * dt));
      if (d < best && Math.abs(P.y - n.y) < 2.5 && n.lines.length) { best = d; near = n; }
      this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, n.heading);
      this.v.set(n.x, n.y - n.sit * 0.74 * n.scale - n.kneel * 0.42 * n.scale + Math.abs(Math.sin(n.phase)) * n.amp * 0.05, n.z);
      this.m.compose(this.v, this.q, this.s.setScalar(n.scale));
      const p = this.pose;
      p[0] = n.phase; p[1] = n.amp; p[2] = n.arm; p[3] = n.kneel > 0.01 ? -n.kneel : n.sit; p[4] = n.thr > 0.01 ? -n.thr : n.wave; p[5] = n.head;
      this.bodies.add(this.m, n.look, flinchPose(n.target, this.m, p, n.look, n.heading, n.scale, dt), false, n.target.paint);
    }
    this.bodies.end();
    this.near = show ? near : null;
    const now = performance.now();
    if (show && now > this.chatAt) {
      const pool = this.npcs.filter((n) => n.lines.length && Math.hypot(P.x - n.x, P.z - n.z) < CHAT && now > n.until);
      this.chatAt = now + 12000 + Math.random() * 8000;
      if (pool.length && ambient(SAY_MS, now)) {
        const n = pool[Math.floor(Math.random() * pool.length)];
        this.say(n, n.lines[n.line++ % n.lines.length]);
      }
    }
    this.render(camera, show, now);
  }

  render(camera, show, now) {
    const W = innerWidth, H = innerHeight, P = this.ctx.player.pos;
    let used = 0;
    const put = (n, html, cls, dy, opacity) => {
      this.v.set(n.x, n.y + (1.75 - n.sit * 0.7) * n.scale + dy, n.z).project(camera);
      if (this.v.z > 1 || Math.abs(this.v.x) > 1.05 || Math.abs(this.v.y) > 1.05) return;
      if (used === this.pool.length) {
        const el = document.createElement('div');
        this.layer.append(el);
        this.pool.push({ el, html: '', cls: '' });
      }
      const slot = this.pool[used++];
      if (slot.html !== html) slot.el.innerHTML = slot.html = html;
      if (slot.cls !== cls) slot.el.className = slot.cls = cls;
      slot.el.style.display = 'block';
      slot.el.style.opacity = String(opacity);
      slot.el.style.transform = 'translate(' + ((this.v.x + 1) / 2 * W).toFixed(1) + 'px,' + ((1 - this.v.y) / 2 * H).toFixed(1) + 'px) translate(-50%,-100%)';
    };
    if (show) {
      for (const n of this.npcs) {
        const d = Math.hypot(P.x - n.x, P.z - n.z);
        if (n.bubble && now < n.until && d < 30) put(n, esc(n.bubble), 'npc-tag say', 0.62, 1);
        else if (d < 12 && n.lines.length) put(n, esc(n.name), 'npc-tag name', 0.3, Math.max(0.3, 1 - d / 12));
      }
    }
    for (let i = used; i < this.pool.length; i++) this.pool[i].el.style.display = 'none';
  }

  hide() {
    this.near = null;
    this.live = false;
    this.bodies.begin(this.time);
    this.bodies.end();
    for (const s of this.pool) s.el.style.display = 'none';
  }
}

export function hourNow(ctx) {
  const set = ctx.hour?.();
  if (set != null) return set;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Vancouver', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return Number(p.hour) + Number(p.minute) / 60;
}

export function sunsetHour() {
  const m = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Vancouver', month: 'numeric' }).format(new Date())) - 1;
  return [16.6, 17.4, 19.1, 19.9, 20.6, 21.2, 21.2, 20.6, 19.6, 18.6, 16.7, 16.3][m];
}

export const fmtClock = (s) => Math.floor(s / 60) + ':' + (s % 60).toFixed(1).padStart(4, '0');
