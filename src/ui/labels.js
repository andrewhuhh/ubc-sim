import * as THREE from 'three';
import { heightAt, GROUND } from '../world/terrain.js';

const SLOTS = 14;
const MINOR = new Set(['flagpole', 'plaque', 'research', 'board']);
const SITE_LABELS = new Set(['college', 'residence', 'construction', 'research', 'school', 'campus', 'reserve', 'commercial', 'industrial', 'civic', 'worship', 'health', 'historic']);

export class Labels {
  constructor({ container, world, data, camera, cam, player }) {
    this.camera = camera;
    this.cam = cam;
    this.player = player;
    this.els = Array.from({ length: SLOTS }, () => {
      const el = document.createElement('div');
      el.className = 'label';
      container.appendChild(el);
      return el;
    });
    this.picks = [];
    this.lastPick = 0;
    this.proj = new THREE.Vector3();
    this.placed = [];
    this.buildings = world.labels.map((l) => ({ ...l, range: 150, kind: 'building' }));
    this.pois = data.pois.filter((p) => p.n).map((p) => ({ name: p.n, x: p.x, y: heightAt(p.x, p.z) + GROUND + 4, z: p.z, range: MINOR.has(p.t) ? 25 : 80, kind: 'poi', minor: MINOR.has(p.t) }));
    this.sites = (data.sites || []).filter((s) => SITE_LABELS.has(s.t) && s.r < 600).map((s) => ({ name: s.n, x: s.x, y: heightAt(s.x, s.z) + GROUND + 7, z: s.z, range: Math.min(260, Math.max(90, s.r * 1.4)), kind: 'site' }));
    this.dist = new Float64Array(this.buildings.length + this.pois.length);
    this.nearLabels = [];
    this.nearPois = [];
  }

  pick() {
    const { buildings, pois, dist, nearLabels, nearPois, picks } = this;
    const P = this.player;
    nearLabels.length = nearPois.length = picks.length = 0;
    const range = this.cam.view === 2 ? 280 : 150, n = buildings.length;
    for (let i = 0; i < n; i++) {
      const l = buildings[i];
      l.range = range;
      dist[i] = Math.hypot(l.x - P.pos.x, l.z - P.pos.z);
      if (dist[i] < range) nearLabels.push(i);
    }
    for (let i = 0; i < pois.length; i++) {
      const p = pois[i];
      dist[n + i] = Math.hypot(p.x - P.pos.x, p.z - P.pos.z);
      if (dist[n + i] < p.range) nearPois.push(i);
    }
    nearLabels.sort((a, b) => dist[a] - dist[b]);
    nearPois.sort((a, b) => pois[a].minor - pois[b].minor || dist[n + a] - dist[n + b]);
    if (nearPois.length > 4) nearPois.length = 4;
    for (let i = 0; i < nearLabels.length && i < this.els.length - nearPois.length; i++) picks.push(buildings[nearLabels[i]]);
    for (const i of nearPois) picks.push(pois[i]);
    let site = null, best = Infinity;
    for (const s of this.sites) {
      const d = Math.hypot(s.x - P.pos.x, s.z - P.pos.z);
      if (d < s.range && d < best && !picks.some((p) => p.name === s.name)) { best = d; site = s; }
    }
    if (site && picks.length < this.els.length) picks.push(site);
  }

  update(now, hidden) {
    if (now - this.lastPick > 250) {
      this.lastPick = now;
      this.pick();
    }
    const P = this.player, proj = this.proj;
    const W = innerWidth, H = innerHeight, placed = this.placed;
    placed.length = 0;
    for (let i = 0; i < this.els.length; i++) {
      const el = this.els[i], l = this.picks[i];
      const fade = l ? Math.min(1, (l.range - Math.hypot(l.x - P.pos.x, l.z - P.pos.z)) / (l.range * 0.35)) : 0;
      let show = !(fade <= 0.01 || hidden);
      if (show) {
        proj.set(l.x, l.y, l.z).project(this.camera);
        show = !(proj.z > 1 || Math.abs(proj.x) > 1.1 || Math.abs(proj.y) > 1.1);
      }
      const x = show ? Math.round((proj.x + 1) / 2 * W) : 0, y = show ? Math.round((1 - proj.y) / 2 * H) : 0;
      if (show && l.minor && el.name === l.name && placed.some((r) => Math.abs(r.x - x) * 2 < r.w + el.w && Math.abs(r.y - r.h / 2 - y + el.h / 2) * 2 < r.h + el.h)) show = false;
      if (el.shown !== show) {
        el.shown = show;
        el.style.display = show ? 'block' : 'none';
      }
      if (!show) continue;
      if (el.name !== l.name) {
        el.name = l.name;
        el.textContent = l.name;
        el.w = 0;
      }
      if (el.kind !== l.kind) {
        el.kind = l.kind;
        el.className = 'label ' + l.kind;
        el.w = 0;
      }
      if (!el.w) {
        el.w = el.offsetWidth;
        el.h = el.offsetHeight;
      }
      if (!l.minor) placed.push({ x, y, w: el.w, h: el.h });
      const o = Math.round(fade * 50) / 50;
      if (x !== el.px || y !== el.py) {
        el.px = x;
        el.py = y;
        el.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-100%)';
      }
      if (o !== el.po) {
        el.po = o;
        el.style.opacity = o;
      }
    }
  }
}
