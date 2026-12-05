// Party pings: the ping action (middle click by default, a button on touch) marks the world point under the
// crosshair for your party. The region (server/party.js) checks the point is near you, holds pings to PARTY.pings and
// sends them to your party alone. Each ping shows a marker with the pinger's name and distance (pinned to the screen
// edge when out of view) and plays a short cue, and fades after PARTY.pings.fade.
import * as THREE from 'three';
import { PARTY } from '../net/protocol.js';
import { icon } from './kit/icons.js';

const LIFT = 0.4;
const EDGE = 40;
const OUT_MS = 600;
const fmtDist = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km');
const v = new THREE.Vector3();

export class PartyPings {
  /** ctx: { party, camera, player, trace(a, b) => { point } | null, layer, sound, toast, can: () => bool } */
  constructor(ctx) {
    this.ctx = ctx;
    this.marks = new Map();
    this.bucket = { at: performance.now(), left: PARTY.pings.burst };
    this.a = new THREE.Vector3();
    this.b = new THREE.Vector3();
    ctx.party.listen('ping', (code, p) => this.show(code, p, false));
    ctx.party.listen('change', () => { if (!ctx.party.id) this.clear(); });
  }

  /** Pings the point under the crosshair, if you're in a party and it is within reach. */
  ping() {
    const { party, camera, trace, can } = this.ctx;
    if (!party.id || !can()) return false;
    const now = performance.now(), b = this.bucket;
    b.left = Math.min(PARTY.pings.burst, b.left + (now - b.at) / PARTY.pings.ms);
    b.at = now;
    if (b.left < 1) return false;
    camera.getWorldPosition(this.a);
    camera.getWorldDirection(this.b);
    this.b.multiplyScalar(PARTY.pings.reach - 10).add(this.a);
    const hit = trace(this.a, this.b);
    if (!hit?.point) {
      this.ctx.toast('Too far to ping', 1000);
      return false;
    }
    const p = hit.point;
    if (!party.ping(p.x, p.y, p.z)) return false;
    b.left -= 1;
    this.show(party.me, [p.x, p.y, p.z], true);
    return true;
  }

  show(code, p, mine) {
    const { party, layer } = this.ctx;
    this.marks.get(code)?.el.remove();
    const el = document.createElement('div');
    el.className = 'ping-mark' + (mine ? ' mine' : '');
    el.innerHTML = '<i>' + icon('map-pin') + '</i><b></b><span></span>';
    el.children[1].textContent = mine ? 'You' : party.name(code) || 'Party';
    layer.append(el);
    this.marks.set(code, { el, x: p[0], y: p[1], z: p[2], at: performance.now() });
    this.cue(mine);
  }

  clear() {
    for (const m of this.marks.values()) m.el.remove();
    this.marks.clear();
  }

  /** Two short rising notes on the effects bus; your own ping is quieter. */
  cue(mine) {
    const { sound } = this.ctx, ac = sound.ctx;
    if (!ac || !sound.sfx) return;
    const t = ac.currentTime;
    for (const [f, at] of [[880, 0], [1320, 0.09]]) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t + at);
      g.gain.linearRampToValueAtTime(mine ? 0.06 : 0.14, t + at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + at + 0.22);
      o.connect(g).connect(sound.sfx);
      o.start(t + at);
      o.stop(t + at + 0.25);
    }
  }

  update() {
    if (!this.marks.size) return;
    const { camera, player } = this.ctx;
    const now = performance.now(), W = innerWidth, H = innerHeight, me = player.pos;
    const sx = camera.projectionMatrix.elements[0], sy = camera.projectionMatrix.elements[5];
    for (const [code, m] of this.marks) {
      const age = now - m.at;
      if (age > PARTY.pings.fade) {
        m.el.remove();
        this.marks.delete(code);
        continue;
      }
      v.set(m.x, m.y + LIFT, m.z).applyMatrix4(camera.matrixWorldInverse);
      const ahead = v.z < -0.1;
      let x = ahead ? ((v.x * sx) / -v.z + 1) * W / 2 : 0, y = ahead ? (1 - (v.y * sy) / -v.z) * H / 2 : 0;
      const inside = ahead && x > EDGE && x < W - EDGE && y > EDGE && y < H - EDGE;
      if (!inside) {
        const len = Math.hypot(v.x, v.y) || 1, dx = v.x / len, dy = -v.y / len;
        const t = Math.min((W / 2 - EDGE) / Math.max(1e-3, Math.abs(dx)), (H / 2 - EDGE) / Math.max(1e-3, Math.abs(dy)));
        x = W / 2 + dx * t;
        y = H / 2 + dy * t;
      }
      m.el.classList.toggle('edge', !inside);
      m.el.style.opacity = String(Math.min(1, (PARTY.pings.fade - age) / OUT_MS));
      m.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-100%)';
      m.el.lastChild.textContent = fmtDist(Math.hypot(m.x - me.x, m.y - me.y, m.z - me.z));
    }
  }
}
