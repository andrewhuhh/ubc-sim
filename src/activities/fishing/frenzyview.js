import * as THREE from 'three';
import { heightAt, WATER_LEVEL } from '../../world/terrain.js';
import { ZONES } from './fishzones.js';
import { FRENZY, frenzies, breaches } from './frenzy.js';

const SEE = 220;
const POOL = 16;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Draws the live frenzies' leaping schools and the single breaches near the player, from the shared schedule (frenzy.js). */
export class FrenzyView {
  constructor({ scene, models, player, now }) {
    this.models = models;
    this.player = player;
    this.now = now;
    this.live = [];
    this.leaps = [];
    this.seen = new Map();
    this.next = new Map();
    this.poll = 0;
    this.fish = Array.from({ length: POOL }, () => {
      const g = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BufferGeometry(), models.mat);
      g.rotation.order = 'YZX';
      g.add(mesh);
      g.visible = false;
      scene.add(g);
      return { g, mesh, busy: false };
    });
    this.rings = Array.from({ length: POOL * 2 }, () => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      m.userData.life = 0;
      scene.add(m);
      return m;
    });
  }

  /** Map and minimap markers for the live frenzies. */
  markers() {
    return this.live.map(({ x, z }) => ({ x, z }));
  }

  update(dt) {
    const t = this.now(), P = this.player.pos;
    if ((this.poll -= dt) <= 0) {
      this.poll = 0.5;
      this.live = frenzies(t);
      for (const b of breaches(P.x, P.z, SEE, t, t + 1000)) {
        if (this.seen.has(b.id)) continue;
        this.seen.set(b.id, b.t);
        this.leap(b.item, b.x, b.z, b.zone, (b.t - t) / 1000);
      }
      for (const [id, at] of this.seen) if (at < t - 5000) this.seen.delete(id);
      for (const id of this.next.keys()) if (!this.live.some((f) => f.id === id)) this.next.delete(id);
    }
    for (const f of this.live) {
      if (Math.hypot(f.x - P.x, f.z - P.z) > SEE) continue;
      let n = (this.next.get(f.id) ?? 0) - dt;
      if (n <= 0) {
        n = FRENZY.leap[f.tier] * (0.5 + Math.random());
        const count = 1 + (Math.random() < 0.45) + (Math.random() < 0.2);
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * f.r * 0.85;
          this.leap(f.item, f.x + Math.cos(a) * r, f.z + Math.sin(a) * r, f.zone, i * (0.15 + Math.random() * 0.3));
        }
      }
      this.next.set(f.id, n);
    }
    this.animate(dt);
  }

  leap(item, x, z, zone, delay) {
    const k = clamp((item.cm[0] + item.cm[1]) / 200, 0.18, 1.5);
    const y = ZONES[zone].fresh ? heightAt(x, z) + 0.09 : WATER_LEVEL;
    this.leaps.push({ item, x, z, y, k, delay, t: 0, dur: 0.7 + k * 0.45, h: 0.6 + k * 0.9, len: 0.8 + k * 1.6, yaw: Math.random() * Math.PI * 2, slot: null });
  }

  ring(x, y, z, size) {
    const m = this.rings.find((r) => r.userData.life <= 0);
    if (!m) return;
    m.position.set(x, y + 0.03, z);
    m.userData.life = 1;
    m.userData.size = size;
    m.visible = true;
  }

  animate(dt) {
    for (const L of this.leaps) {
      if (L.delay > 0) {
        L.delay -= dt;
        continue;
      }
      if (!L.slot) {
        L.slot = this.fish.find((f) => !f.busy);
        if (!L.slot) {
          L.done = true;
          continue;
        }
        const d = this.models.get(L.item);
        Object.assign(L.slot, { busy: true });
        L.slot.mesh.geometry = d.geo;
        L.slot.mesh.scale.setScalar(L.k);
        L.slot.mesh.position.copy(d.center).multiplyScalar(-L.k);
        L.slot.g.visible = true;
        this.ring(L.x, L.y, L.z, 0.8 + L.k);
      }
      L.t += dt;
      const u = Math.min(1, L.t / L.dur), fx = Math.sin(L.yaw), fz = Math.cos(L.yaw), s = (u - 0.5) * L.len;
      const g = L.slot.g;
      g.position.set(L.x + fx * s, L.y - 0.25 + (L.h + 0.25) * 4 * u * (1 - u), L.z + fz * s);
      g.rotation.set(0, L.yaw - Math.PI / 2, Math.atan2(L.h * 4 * (1 - 2 * u), L.len) + Math.sin(L.t * 14) * 0.08);
      if (u >= 1) {
        this.ring(g.position.x, L.y, g.position.z, 1 + L.k * 1.4);
        g.visible = false;
        L.slot.busy = false;
        L.done = true;
      }
    }
    this.leaps = this.leaps.filter((L) => !L.done);
    for (const m of this.rings) {
      if (m.userData.life <= 0) continue;
      m.userData.life -= dt * 0.9;
      m.scale.setScalar(0.1 + (1 - Math.max(0, m.userData.life)) * m.userData.size);
      m.material.opacity = Math.max(0, m.userData.life) * 0.7;
      if (m.userData.life <= 0) m.visible = false;
    }
  }
}
