import * as THREE from 'three';
import { dismissable, autoclose } from '../../ui/ui.js';
import { heightAt, GROUND } from '../../world/terrain.js';
import { colliders, ARCH } from '../../world/colliders.js';
import { saves } from '../../net/saves.js';

const Z = new THREE.Vector3(0, 0, 1);
export const ground = (x, z) => heightAt(x, z) + GROUND;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);

export function frame(at, headingDeg) {
  const h = (headingDeg * Math.PI) / 180;
  const F = new THREE.Vector3(Math.sin(h), 0, Math.cos(h)), R = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
  const o = new THREE.Vector3(at[0], ground(at[0], at[1]), at[1]);
  const pt = (x, d, y = null) => {
    const v = new THREE.Vector3(o.x + R.x * x + F.x * d, 0, o.z + R.z * x + F.z * d);
    v.y = y == null ? ground(v.x, v.z) : y;
    return v;
  };
  const local = (p) => [(p.x - o.x) * R.x + (p.z - o.z) * R.z, (p.x - o.x) * F.x + (p.z - o.z) * F.z];
  return { h, F, R, o, pt, local };
}

export function merge(parts) {
  const pos = [], nor = [], uv = [], col = [];
  const c = new THREE.Color();
  for (const [geo, hex] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    c.set(hex || '#ffffff');
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    if (g.attributes.uv) uv.push(...g.attributes.uv.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (uv.length === (pos.length / 3) * 2) out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

export function beam(a, b, w, h) {
  const d = b.clone().sub(a);
  const g = new THREE.BoxGeometry(w, h, d.length());
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Z, d.normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

export function post(x, y0, y1, z, r = 0.05, n = 6) {
  return new THREE.CylinderGeometry(r, r * 1.15, y1 - y0, n).translate(x, (y0 + y1) / 2, z);
}

export function block(f, x, d, w, h, depth, y0, extraYaw = 0) {
  const p = f.pt(x, d);
  return new THREE.BoxGeometry(w, h, depth).translate(0, h / 2, 0).rotateY(f.h + extraYaw).translate(p.x, y0 ?? p.y, p.z);
}

export function prism(f, x, d, len, bottom, top, h, alongF) {
  const g = new THREE.BoxGeometry(bottom, h, len, 1, 1, 1).translate(0, h / 2, 0);
  const a = g.attributes.position;
  for (let i = 0; i < a.count; i++) if (a.getY(i) > h / 2) a.setX(i, Math.sign(a.getX(i)) * top / 2);
  g.computeVertexNormals();
  const p = f.pt(x, d);
  return g.rotateY(f.h + (alongF ? 0 : Math.PI / 2)).translate(p.x, p.y - 0.4, p.z);
}

export function solid(f, x, d, w, depth, y0, y1, flags = ARCH) {
  const p = f.pt(x, d);
  return colliders.obb(p.x, p.z, f.R.x, f.R.z, w / 2, depth / 2, y0, y1, flags);
}

export function canvasTex(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function signTexture(bg, ink, accent, lines, icon) {
  return canvasTex(320, 200, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = accent;
    g.lineWidth = 8;
    g.strokeRect(6, 6, w - 12, h - 12);
    icon?.(g, 64, 100);
    g.textBaseline = 'middle';
    g.fillStyle = ink;
    lines.forEach(([text, size, color], i) => {
      g.font = '800 ' + size + 'px system-ui, sans-serif';
      g.fillStyle = color || ink;
      g.fillText(text, icon ? 120 : 24, 52 + i * 38);
    });
  });
}

export function mapIcon(img, x, z, draw) {
  if (!img) return;
  const g = img.canvas.getContext('2d');
  const sx = (x - img.minx) * img.scale, sy = (z - img.minz) * img.scale;
  g.save();
  g.beginPath();
  g.arc(sx, sy, 8, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  g.lineWidth = 1.5;
  g.strokeStyle = '#002145';
  g.stroke();
  draw(g, sx, sy);
  g.restore();
}

export class ClubSound {
  constructor(sound) {
    this.s = sound;
  }

  bus(at) {
    const s = this.s;
    return at && s.panTo ? s.out(s.panTo(at.x, at.z)) : s.sfx;
  }

  tone(type, f0, f1, dur, vol, delay = 0, at = null) {
    const s = this.s;
    if (!s?.live?.() || !s.sfx) return;
    const ctx = s.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.bus(at));
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dur, type, f0, f1, vol, q = 0.8, delay = 0, at = null) {
    const s = this.s;
    if (!s?.live?.() || !s.sfx || !s.white) return;
    const ctx = s.ctx, t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = s.white;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.bus(at));
    src.start(t, Math.random() * 1.5, dur + 0.05);
  }

  beep(f = 2200, dur = 0.35) {
    this.tone('square', f, f, dur, 0.06);
  }
}

export class ClubUI {
  constructor() {
    const hud = document.getElementById('hud');
    const el = (id, cls) => {
      const e = document.createElement('div');
      e.id = id;
      e.className = cls;
      e.hidden = true;
      hud.append(e);
      return e;
    };
    this.hud = el('club-hud', 'ui-card');
    this.count = el('club-count', 'ui-hudtext');
    this.card = dismissable(el('club-card', 'ui-card'));
    this.layer = el('club-pops', '');
    this.layer.hidden = false;
    this.pops = [];
    this.v = new THREE.Vector3();
    this.hudHtml = '';
    this.cardUntil = 0;
    this.countUntil = 0;
  }

  setHud(html) {
    this.hud.hidden = !html;
    if (html && html !== this.hudHtml) this.hud.innerHTML = html;
    this.hudHtml = html;
  }

  flash(text, ms = 900) {
    this.count.textContent = text;
    this.count.hidden = false;
    this.count.classList.remove('pulse');
    void this.count.offsetWidth;
    this.count.classList.add('pulse');
    this.countUntil = performance.now() + ms;
  }

  showCard(html, ms = 15000) {
    this.card.innerHTML = html;
    this.card.hidden = false;
    this.card.classList.remove('pop');
    void this.card.offsetWidth;
    this.card.classList.add('pop');
    this.cardUntil = performance.now() + ms;
    autoclose(this.card, this.cardUntil - performance.now());
  }

  hideCard() {
    this.card.hidden = true;
  }

  popup(point, text, gold) {
    const el = document.createElement('div');
    el.className = 'club-pop ui-hudtext' + (gold ? ' gold' : '');
    el.textContent = text;
    this.layer.append(el);
    this.pops.push({ el, p: point.clone(), age: 0 });
    if (this.pops.length > 8) this.pops.shift().el.remove();
  }

  update(dt, camera) {
    const now = performance.now();
    if (!this.count.hidden && now > this.countUntil) this.count.hidden = true;
    if (!this.card.hidden && now > this.cardUntil) this.card.hidden = true;
    if (!this.pops.length) return;
    const W = innerWidth, H = innerHeight;
    this.pops = this.pops.filter((p) => {
      p.age += dt;
      if (p.age > 1.4) { p.el.remove(); return false; }
      this.v.copy(p.p).project(camera);
      if (this.v.z > 1) { p.el.style.opacity = '0'; return true; }
      const x = ((this.v.x + 1) / 2) * W, y = ((1 - this.v.y) / 2) * H - p.age * 40;
      p.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%, -100%)';
      p.el.style.opacity = String(clamp(1.6 - p.age * 1.2, 0, 1));
      return true;
    });
  }
}

const bestOf = (v) => (v && typeof v === 'object' ? v : {});

/** A saved best-score record; reload(v) runs when the account's copy replaces it. */
export function loadBest(key, reload) {
  const k = key.replace(/^ubcsim\./, '');
  if (reload) saves.onReplace(k, (v) => reload(bestOf(v)));
  return bestOf(saves.get(k));
}

export function saveBest(key, v) {
  saves.set(key.replace(/^ubcsim\./, ''), v);
}
