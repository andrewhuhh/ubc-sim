import * as THREE from 'three';
import { heightAt, WATER_LEVEL } from './terrain.js';
import { GROUND } from './world.js';
import { paintMaterial } from './paint.js';
import { RANGES, LAYOUT, KINDS, ROUND } from './ranges.js';

const ACTIVE = 220, SHOW = 420, PAD = 4, SPLATS = 96, CARD_MS = 14000;
const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const fmt = (n) => Math.round(n).toLocaleString('en-CA');
const fmtTime = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);
const ground = (x, z) => heightAt(x, z) + GROUND;

function merge(parts) {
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

function beam(a, b, w, h) {
  const d = b.clone().sub(a);
  const g = new THREE.BoxGeometry(w, h, d.length());
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Z, d.normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

function post(x, y0, y1, z, r = 0.05) {
  return new THREE.CylinderGeometry(r, r * 1.15, y1 - y0, 6).translate(x, (y0 + y1) / 2, z);
}

function canvasTex(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const faceTexture = () => canvasTex(256, 256, (g) => {
  const rings = [['#fbf7ee', 128], ['#002145', 112], ['#fbf7ee', 96], ['#002145', 76], ['#fbf7ee', 60], ['#c8102e', 40], ['#f2a900', 22]];
  for (const [c, r] of rings) {
    g.beginPath();
    g.arc(128, 128, r, 0, Math.PI * 2);
    g.fillStyle = c;
    g.fill();
  }
  g.strokeStyle = 'rgba(0, 33, 69, 0.45)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(128, 0); g.lineTo(128, 256); g.moveTo(0, 128); g.lineTo(256, 128);
  g.stroke();
});

const signTexture = () => canvasTex(256, 160, (g, w, h) => {
  g.fillStyle = '#a97c4c';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#93693c';
  for (let y = 14; y < h; y += 22) g.fillRect(0, y, w, 3);
  g.strokeStyle = '#3b2a1a';
  g.lineWidth = 7;
  g.strokeRect(5, 5, w - 10, h - 10);
  for (const [c, r] of [['#f3ead8', 34], ['#3b2a1a', 25], ['#f3ead8', 16], ['#c8102e', 8]]) {
    g.beginPath();
    g.arc(58, 80, r, 0, Math.PI * 2);
    g.fillStyle = c;
    g.fill();
  }
  g.fillStyle = '#f3ead8';
  g.font = '800 30px system-ui, sans-serif';
  g.textBaseline = 'middle';
  g.fillText('TARGET', 104, 62);
  g.fillText('RANGE', 104, 98);
});

const splatTexture = () => canvasTex(128, 128, (g) => {
  g.fillStyle = '#ffffff';
  const blob = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  blob(64, 64, 34);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + Math.random() * 0.5, d = 30 + Math.random() * 16;
    blob(64 + Math.cos(a) * d * 0.8, 64 + Math.sin(a) * d * 0.8, 9 + Math.random() * 7);
    blob(64 + Math.cos(a) * (d + 14), 64 + Math.sin(a) * (d + 14), 2.5 + Math.random() * 4);
  }
});

export class Minigames {
  constructor(ctx) {
    this.ctx = ctx;
    this.time = 0;
    this.round = null;
    this.near = null;
    this.live = null;
    this.escAt = -1e9;
    this.cardUntil = 0;
    this.pops = [];
    this.best = this.load();
    this.propMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, flatShading: true }));
    this.boardMat = paintMaterial(new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.8 }));
    this.faceMat = paintMaterial(new THREE.MeshStandardMaterial({ map: faceTexture(), roughness: 0.8 }));
    this.backMat = paintMaterial(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, flatShading: true }));
    this.splatMat = new THREE.MeshBasicMaterial({ map: splatTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.materials = [this.propMat, this.boardMat, this.faceMat, this.backMat, this.splatMat];
    const cap = LAYOUT.length;
    this.faces = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 28), this.faceMat, cap);
    this.backs = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.04, 1.04, 0.07, 20).rotateX(Math.PI / 2).translate(0, 0, -0.045), this.backMat, cap);
    this.splats = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), this.splatMat, SPLATS);
    for (const m of [this.faces, this.backs, this.splats]) {
      m.count = 0;
      m.frustumCulled = false;
      m.setColorAt(0, new THREE.Color());
      ctx.scene.add(m);
    }
    this.faces.castShadow = this.backs.castShadow = true;
    this.splats.renderOrder = 3;
    this.splatList = [];
    this.m4 = new THREE.Matrix4();
    this.m5 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3();
    this.c = new THREE.Color();
    this.ranges = RANGES.map((r) => this.build(r));
    this.drawMapIcons();
    this.buildHud();
    this.bindInput();
    this.unsubscribe = ctx.paintball.addTargets(() => this.hittable());
    ctx.net?.on('rangescore', (d, id, peer) => this.remoteScore(d, id, peer));
    this.heard = new Map();
  }

  build(def) {
    const [ox, oz] = def.at;
    let h = def.heading;
    if (h === 'sea') {
      let wx = 0, wz = 0;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        if (heightAt(ox + Math.sin(a) * 40, oz + Math.cos(a) * 40) < WATER_LEVEL) { wx += Math.sin(a); wz += Math.cos(a); }
      }
      h = Math.atan2(wx, wz);
    } else h = (h * Math.PI) / 180;
    const F = new THREE.Vector3(Math.sin(h), 0, Math.cos(h)), R = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
    const origin = new THREE.Vector3(ox, ground(ox, oz), oz);
    const at = (x, d) => new THREE.Vector3(ox + F.x * d + R.x * x, 0, oz + F.z * d + R.z * x);
    const range = { ...def, h, F, R, origin, targets: [], mesh: null, board: null };
    const parts = [], boards = [];
    const wood = def.style === 'beach' ? '#8a7560' : '#6b4a2f', drift = '#b9a58a', steel = '#3a404c', white = '#f3ead8';
    const base = (p) => {
      const g = ground(p.x, p.z);
      return g < WATER_LEVEL + 0.05 ? { y: WATER_LEVEL, floor: heightAt(p.x, p.z), wet: true } : { y: g, floor: g, wet: false };
    };
    LAYOUT.forEach((slot, i) => {
      const k = KINDS[slot.kind];
      const d = slot.kind === 'long' ? slot.d * def.depth : slot.d;
      const p = at(slot.kind === 'rail' ? (slot.x0 + slot.x1) / 2 : slot.x, d);
      const b = base(p);
      const t = {
        id: 'range:' + def.id + ':' + i, kind: slot.kind, k, range, p, y: b.y, yaw: h + Math.PI,
        x: 0, x0: 0, x1: 0, dir: 1, speed: slot.speed || 0, amp: slot.amp || 0, phase: Math.random() * 6,
        up: 1, goal: 1, flip: 0, flipV: 0, hitAt: -1e9, upAt: 0, life: 0, scored: false,
        m: new THREE.Matrix4(), position: new THREE.Vector3(), n: new THREE.Vector3(), radius: k.r, height: k.r * 2, points: 0, splat: false,
      };
      t.trace = (a, bb, pad) => this.trace(t, a, bb, pad);
      t.hit = (info) => this.onHit(t, info);
      if (slot.kind === 'rail') {
        t.x0 = slot.x0 - (slot.x0 + slot.x1) / 2;
        t.x1 = slot.x1 - (slot.x0 + slot.x1) / 2;
        const a = at(slot.x0, d), c = at(slot.x1, d);
        const ya = base(a), yc = base(c);
        a.y = ya.y + k.pivot - 0.08;
        c.y = yc.y + k.pivot - 0.08;
        parts.push([beam(a, c, 0.12, 0.08), steel]);
        for (const [e, eb] of [[a, ya], [c, yc]]) parts.push([post(e.x, eb.floor, e.y, e.z, 0.06), wood]);
      } else if (k.off > 0) {
        if (b.wet) parts.push([post(p.x, b.floor, b.y + k.pivot, p.z, 0.12), wood]);
        else if (def.style === 'beach') parts.push([new THREE.CylinderGeometry(0.16, 0.18, 1.6, 7).rotateZ(Math.PI / 2).rotateY(h + 0.3).translate(p.x, b.y + 0.12, p.z), drift]);
        parts.push([new THREE.BoxGeometry(0.9, 0.12, 0.3).rotateY(h).translate(p.x, b.y + k.pivot - 0.06, p.z), steel]);
      } else {
        const top = b.y + k.pivot, half = k.r + 0.35;
        const l = p.clone().addScaledVector(R, -half), r = p.clone().addScaledVector(R, half);
        for (const e of [l, r]) {
          const eb = base(e);
          parts.push([post(e.x, eb.floor, top + 0.1, e.z, slot.kind === 'long' ? 0.08 : 0.06), slot.kind === 'long' ? steel : wood]);
        }
        l.y = r.y = top;
        parts.push([beam(l, r, 0.1, 0.1), slot.kind === 'long' ? steel : wood]);
        parts.push([new THREE.BoxGeometry(0.025, k.chain, 0.025).translate(p.x, top - k.chain / 2, p.z), '#23272e']);
      }
      range.targets.push(t);
    });
    const left = origin.clone().addScaledVector(R, -4.5), right = origin.clone().addScaledVector(R, 4.5);
    left.y = ground(left.x, left.z) + 0.01;
    right.y = ground(right.x, right.z) + 0.01;
    left.addScaledVector(F, 0.8);
    right.addScaledVector(F, 0.8);
    parts.push([beam(left, right, 0.3, 0.03), white]);
    const table = origin.clone().addScaledVector(R, 2.6).addScaledVector(F, -0.6);
    const ty = ground(table.x, table.z);
    parts.push([new THREE.BoxGeometry(1.5, 0.06, 0.6).rotateY(h).translate(table.x, ty + 0.85, table.z), wood]);
    for (const [sx, sz] of [[-0.65, -0.24], [0.65, -0.24], [-0.65, 0.24], [0.65, 0.24]]) {
      const lx = table.x + R.x * sx + F.x * sz, lz = table.z + R.z * sx + F.z * sz;
      parts.push([post(lx, ty, ty + 0.85, lz, 0.035), wood]);
    }
    parts.push([new THREE.BoxGeometry(0.5, 0.3, 0.34).rotateY(h + 0.2).translate(table.x, ty + 1.03, table.z), '#f2a900']);
    const sign = origin.clone().addScaledVector(R, -3).addScaledVector(F, -1.6);
    const sy = ground(sign.x, sign.z);
    for (const sx of [-0.55, 0.55]) parts.push([post(sign.x + R.x * sx, sy, sy + 1.9, sign.z + R.z * sx, 0.045), wood]);
    boards.push([new THREE.BoxGeometry(1.3, 0.8, 0.05).rotateY(h + Math.PI).translate(sign.x, sy + 1.45, sign.z), '#ffffff']);
    range.sign = sign;
    range.mesh = new THREE.Mesh(merge(parts), this.propMat);
    range.board = new THREE.Mesh(merge(boards), this.boardMat);
    for (const o of [range.mesh, range.board]) {
      o.castShadow = true;
      o.receiveShadow = true;
      this.ctx.scene.add(o);
    }
    return range;
  }

  drawMapIcons() {
    const img = this.ctx.mapImage;
    if (!img) return;
    const g = img.canvas.getContext('2d');
    for (const r of this.ranges) {
      const x = (r.origin.x - img.minx) * img.scale, y = (r.origin.z - img.minz) * img.scale;
      for (const [c, rad] of [['#ffffff', 7.5], ['#c8102e', 5.5], ['#ffffff', 3.5], ['#c8102e', 1.6]]) {
        g.beginPath();
        g.arc(x, y, rad, 0, Math.PI * 2);
        g.fillStyle = c;
        g.fill();
      }
      g.beginPath();
      g.arc(x, y, 7.5, 0, Math.PI * 2);
      g.lineWidth = 1.5;
      g.strokeStyle = '#002145';
      g.stroke();
    }
  }

  buildHud() {
    const hud = document.getElementById('hud');
    const el = (id, cls, html) => {
      const e = document.createElement('div');
      e.id = id;
      e.className = cls;
      e.hidden = true;
      e.innerHTML = html;
      hud.append(e);
      return e;
    };
    this.el = {
      hud: el('range-hud', 'ui-card', '<div class="rh-head"><span class="rh-name"></span><b class="rh-time">0:50</b></div><div class="ui-meter thin"><i></i></div><div class="rh-stats"><span>Score <b class="rh-score">0</b></span><span>Hits <b class="rh-hits">0</b></span><span>Accuracy <b class="rh-acc">-</b></span></div>'),
      count: el('range-count', 'ui-hudtext', ''),
      card: el('range-card', 'ui-card', ''),
      pops: el('range-pops', '', ''),
    };
    this.el.pops.hidden = false;
    const h = this.el.hud;
    Object.assign(this.el, { name: h.querySelector('.rh-name'), time: h.querySelector('.rh-time'), bar: h.querySelector('.ui-meter i'), score: h.querySelector('.rh-score'), hits: h.querySelector('.rh-hits'), acc: h.querySelector('.rh-acc') });
  }

  bindInput() {
    addEventListener('keydown', (e) => {
      if (isTyping(e) || this.ctx.state() !== 'play' || e.repeat) return;
      if (e.code === 'Escape' && this.round) {
        if (document.body.matches('.menu-open, .map-open')) return;
        e.stopImmediatePropagation();
        this.escAt = performance.now();
        this.stop('Round stopped');
      } else if (e.code === 'KeyE') {
        if (this.round) {
          e.stopImmediatePropagation();
          this.stop('Round stopped');
        } else if (this.canStart()) {
          e.stopImmediatePropagation();
          this.start(this.near);
        }
      }
    });
  }

  canStart() {
    const { player: P, interiors } = this.ctx;
    return !!this.near && !P.riding && !P.driving && !P.swimming && !interiors?.inside && !interiors?.prompt && !this.ctx.bikeNear?.();
  }

  get prompt() {
    if (this.round) return this.round.phase === 'count' ? '' : '<kbd>E</kbd> End round';
    if (!this.canStart()) return '';
    const best = this.best[this.near.id];
    return '<kbd>E</kbd> Start target practice' + (best ? ' · best ' + fmt(best) : '');
  }

  release() {
    if (this.round && document.hasFocus()) {
      this.stop('Round stopped');
      return true;
    }
    return performance.now() - this.escAt < 600;
  }

  hittable() {
    const out = [];
    if (!this.live) return out;
    for (const t of this.live.targets) if (t.up > 0.75 && !t.scored) out.push(t);
    return out;
  }

  trace(t, a, b, pad) {
    const n = t.n, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const den = dx * n.x + dy * n.y + dz * n.z;
    if (Math.abs(den) < 1e-9) return null;
    const s = ((t.position.x - a.x) * n.x + (t.position.y - a.y) * n.y + (t.position.z - a.z) * n.z) / den;
    if (s < 0 || s > 1) return null;
    const point = new THREE.Vector3(a.x + dx * s, a.y + dy * s, a.z + dz * s);
    if (point.distanceTo(t.position) > t.k.r + pad) return null;
    return { kind: 'target', target: t, point, normal: den > 0 ? n.clone().negate() : n.clone(), t: s };
  }

  onHit(t, info) {
    if (t.scored) return;
    const local = this.v.copy(info.point).applyMatrix4(this.m5.copy(t.m).invert());
    const r = Math.hypot(local.x, local.y);
    const k = Math.max(0.6, Math.min(1, r)) / Math.max(r, 1e-6);
    this.addSplat(t, local.x * (r > 0.95 ? k * 0.95 : 1), local.y * (r > 0.95 ? k * 0.95 : 1), info.color);
    t.flipV += 9 + Math.min(10, (info.damage || 34) / 10);
    t.scored = true;
    t.hitAt = this.time;
    const round = this.round;
    const scoring = round?.phase === 'live' && round.range === t.range && info.local;
    const bull = r < 0.3;
    this.hitSound(t, bull);
    if (!scoring) return;
    const base = t.k.points * (bull ? 1.5 : 1);
    const quick = t.k.quick ? Math.round(t.k.quick * clamp(1 - (this.time - t.upAt) / 2.5, 0, 1)) : 0;
    round.points += base;
    round.quick += quick;
    round.hits++;
    if (bull) round.bulls++;
    if (info.shot) round.shotHits.add(info.shot);
    this.popup(info.point, '+' + fmt(base + quick) + (bull ? ' Bullseye' : quick > 30 ? ' Quick' : ''), bull);
  }

  addSplat(t, x, y, color) {
    if (this.splatList.length >= SPLATS) this.splatList.shift();
    this.splatList.push({ t, x, y, s: rand(0.32, 0.5), rot: Math.random() * Math.PI * 2, color });
  }

  start(range) {
    const { paintball, fishing, toast } = this.ctx;
    if (fishing?.equipped) fishing.toggle(false);
    if (!paintball.active) paintball.toggle(true);
    paintball.restock();
    paintball.reloading = 0;
    this.el.card.hidden = true;
    this.splatList = this.splatList.filter((s) => s.t.range !== range);
    for (const t of range.targets) {
      t.goal = 0;
      t.scored = false;
      t.flip = t.flipV = 0;
    }
    this.round = { range, phase: 'count', t: 0, points: 0, quick: 0, hits: 0, bulls: 0, shots0: paintball.shots, shotHits: new Set(), nextPop: 0, long: null, beep: -1 };
    this.el.name.textContent = range.name;
    this.el.hud.hidden = false;
    toast('Target practice at ' + range.name + '. Hit as many targets as you can in ' + ROUND.time + ' seconds.', 3200);
  }

  stop(why) {
    const round = this.round;
    if (!round) return;
    this.round = null;
    this.el.hud.hidden = true;
    this.el.count.hidden = true;
    for (const t of round.range.targets) {
      t.goal = 1;
      t.scored = false;
    }
    if (why) this.ctx.toast(why, 1800);
  }

  finish() {
    const round = this.round, range = round.range;
    const shots = Math.max(0, this.ctx.paintball.shots - round.shots0);
    const acc = shots ? Math.min(1, round.shotHits.size / shots) : 0;
    const accBonus = Math.round(round.points * acc * 0.5);
    const total = Math.round(round.points + round.quick + accBonus);
    const prev = this.best[range.id] || 0;
    const record = total > prev && total > 0;
    if (record) {
      this.best[range.id] = total;
      this.save();
    }
    this.stop('');
    this.endSound(record);
    const row = (label, value) => '<li><span>' + label + '</span><b>' + value + '</b></li>';
    const card = this.el.card;
    card.innerHTML = '<div class="rc-head"><span class="ui-chip sm">Target practice</span><b>' + range.name + '</b></div>'
      + '<div class="rc-total"><b>' + fmt(total) + '</b><span>points</span></div>'
      + '<ul class="ui-list">' + row('Targets hit', round.hits + (round.bulls ? ' · ' + round.bulls + ' bullseye' + (round.bulls > 1 ? 's' : '') : ''))
      + row('Accuracy', shots ? Math.round(acc * 100) + '% of ' + shots + ' shot' + (shots > 1 ? 's' : '') : 'no shots')
      + row('Target points', fmt(round.points)) + row('Speed bonus', '+' + fmt(round.quick)) + row('Accuracy bonus', '+' + fmt(accBonus)) + '</ul>'
      + '<div class="rc-best' + (record ? ' new' : '') + '">' + (record ? (prev ? 'New best! Previous ' + fmt(prev) : 'First score on this range!') : 'Best ' + fmt(prev)) + '</div>'
      + '<div class="rc-foot"><kbd>E</kbd> play again</div>';
    for (const p of this.pops) p.el.remove();
    this.pops = [];
    card.hidden = false;
    card.classList.remove('pop');
    void card.offsetWidth;
    card.classList.add('pop');
    this.cardUntil = performance.now() + CARD_MS;
    if (total > 0) this.ctx.net?.send('rangescore', { r: range.id, s: total });
  }

  remoteScore(d, id, peer) {
    const range = RANGES.find((r) => r.id === d?.r);
    const s = Number(d?.s);
    if (!range || !peer || !Number.isFinite(s) || s <= 0 || s > 1e5) return;
    const now = performance.now();
    if (now - (this.heard.get(id) || 0) < 5000) return;
    this.heard.set(id, now);
    this.ctx.chat?.system(peer.name + ' scored ' + fmt(s) + ' at the ' + range.name + ' target range');
  }

  stepRound(dt) {
    const round = this.round, { player: P, paintball, interiors } = this.ctx;
    const range = round.range;
    const away = Math.hypot(P.pos.x - range.origin.x, P.pos.z - range.origin.z) > ROUND.area;
    if (away) return this.stop('You left the range, round over');
    if (P.riding || P.driving || interiors?.inside) return this.stop('Round over');
    if (!paintball.active) return this.stop('Round over');
    if (this.ctx.state() !== 'play') return;
    round.t += dt;
    if (round.phase === 'count') {
      const left = ROUND.countdown - round.t;
      const n = Math.ceil(left);
      if (n !== round.beep) {
        round.beep = n;
        this.el.count.hidden = false;
        this.el.count.textContent = n > 0 ? String(n) : 'Go!';
        this.el.count.classList.remove('pulse');
        void this.el.count.offsetWidth;
        this.el.count.classList.add('pulse');
        this.beep(n > 0 ? 660 : 990, n > 0 ? 0.12 : 0.35);
      }
      if (left <= 0) {
        round.phase = 'live';
        round.t = 0;
        for (const t of range.targets) if (t.kind === 'rail' || t.kind === 'sway') this.raise(t);
        this.nextLong(round);
        setTimeout(() => { if (this.round === round) this.el.count.hidden = true; }, 600);
      }
      return;
    }
    if (round.t >= ROUND.time) return this.finish();
    const pops = range.targets.filter((t) => t.kind === 'pop');
    const up = pops.filter((t) => t.goal === 1 && !t.scored).length;
    if (this.time >= round.nextPop && up < ROUND.pops) {
      const down = pops.filter((t) => t.goal === 0 && t.up < 0.05);
      if (down.length) {
        const t = down[Math.floor(Math.random() * down.length)];
        this.raise(t);
        t.life = rand(...ROUND.popLife);
      }
      round.nextPop = this.time + rand(...ROUND.popGap);
    }
    for (const t of range.targets) {
      if (t.kind === 'pop') {
        if (t.goal === 1 && !t.scored && this.time - t.upAt > t.life && t.up > 0.99) t.goal = 0;
        if (t.scored && this.time - t.hitAt > 0.35) t.goal = 0;
      } else if (t.kind === 'long') {
        if (t === round.long) {
          if (t.scored && this.time - t.hitAt > ROUND.reraise.long) this.nextLong(round);
          else if (!t.scored && t.up > 0.99 && this.time - t.upAt > ROUND.longLife) this.nextLong(round);
        }
      } else if (t.scored) {
        if (this.time - t.hitAt > 0.35) t.goal = 0;
        if (this.time - t.hitAt > ROUND.reraise[t.kind]) this.raise(t);
      }
    }
  }

  raise(t) {
    t.goal = 1;
    t.scored = false;
    t.upAt = this.time + 0.3;
    this.riseSound(t);
  }

  nextLong(round) {
    const longs = round.range.targets.filter((t) => t.kind === 'long');
    if (round.long) round.long.goal = 0;
    const pick = longs.filter((t) => t !== round.long);
    round.long = pick[Math.floor(Math.random() * pick.length)];
    this.raise(round.long);
  }

  pose(t, dt) {
    const k = t.k;
    t.up += (t.goal - t.up) * (1 - Math.exp(-(t.goal ? 9 : 6) * dt));
    t.flipV += (-55 * t.flip - 7 * t.flipV) * dt;
    t.flip = clamp(t.flip + t.flipV * dt, -0.6, 1.5);
    let sway = 0;
    if (t.kind === 'rail') {
      t.x += t.dir * t.speed * dt * (this.round?.phase === 'live' || !this.round ? 1 : 0);
      if (t.x > t.x1) { t.x = t.x1; t.dir = -1; }
      if (t.x < t.x0) { t.x = t.x0; t.dir = 1; }
    } else if (t.kind === 'sway') sway = Math.sin(this.time * 1.7 + t.phase) * t.amp;
    else if (t.kind === 'long') sway = Math.sin(this.time * 1.1 + t.phase) * 0.04;
    const R = t.range.R;
    const bx = t.p.x + R.x * t.x, bz = t.p.z + R.z * t.x;
    const by = t.kind === 'rail' ? Math.max(ground(bx, bz), WATER_LEVEL) : t.y;
    const angle = (k.off > 0 ? -1 : 1) * ((1 - t.up) * Math.PI * 0.5 + t.flip);
    const m = t.m.makeTranslation(bx, by + k.pivot, bz);
    m.multiply(this.m4.makeRotationY(t.yaw));
    if (sway) m.multiply(this.m4.makeRotationZ(sway));
    m.multiply(this.m4.makeRotationX(angle));
    m.multiply(this.m4.makeTranslation(0, k.off > 0 ? k.r : -(k.r + k.chain), 0));
    m.multiply(this.m4.makeScale(k.r, k.r, k.r));
    t.position.setFromMatrixPosition(m);
    t.n.setFromMatrixColumn(m, 2).normalize();
  }

  update(dt) {
    this.time += dt;
    const P = this.ctx.player.pos;
    let live = null, ld = Infinity;
    for (const r of this.ranges) {
      const d = Math.hypot(P.x - r.origin.x, P.z - r.origin.z);
      r.mesh.visible = r.board.visible = d < SHOW;
      if (d < ACTIVE && d < ld) { live = r; ld = d; }
    }
    if (this.round) live = this.round.range;
    if (live !== this.live) {
      if (this.live) for (const t of this.live.targets) { t.goal = 1; t.up = 1; t.scored = false; t.flip = t.flipV = 0; }
      this.live = live;
    }
    const near = live && !this.round && Math.hypot(P.x - live.origin.x, P.z - live.origin.z) < PAD && this.ctx.state() === 'play' ? live : null;
    this.near = near;
    if (this.round) this.stepRound(dt);
    if (!this.el.card.hidden && (performance.now() > this.cardUntil || !live || Math.hypot(P.x - live.origin.x, P.z - live.origin.z) > ROUND.area + 6)) this.el.card.hidden = true;
    this.render(dt);
    this.updateHud();
    this.updatePops(dt);
  }

  render(dt) {
    const live = this.live;
    if (!live) {
      this.faces.count = this.backs.count = this.splats.count = 0;
      return;
    }
    if (!this.round) {
      for (const t of live.targets) if (t.scored && this.time - t.hitAt > 0.35) { t.goal = 0; if (this.time - t.hitAt > 2.5) { t.goal = 1; t.scored = false; } }
    }
    let n = 0;
    for (const t of live.targets) {
      this.pose(t, dt);
      this.faces.setMatrixAt(n, t.m);
      this.backs.setMatrixAt(n, t.m);
      this.c.set(t.kind === 'long' ? '#ffe2a0' : '#ffffff');
      this.faces.setColorAt(n, this.c);
      this.c.set(t.kind === 'long' ? '#6b7482' : t.range.style === 'beach' ? '#b9a58a' : '#a9845a');
      this.backs.setColorAt(n, this.c);
      n++;
    }
    this.faces.count = this.backs.count = n;
    for (const m of [this.faces, this.backs]) {
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
    let s = 0;
    for (const sp of this.splatList) {
      if (sp.t.range !== live) continue;
      this.m4.copy(sp.t.m).multiply(this.m5.makeTranslation(sp.x, sp.y, 0.012));
      this.m4.multiply(this.m5.makeRotationZ(sp.rot)).multiply(this.m5.makeScale(sp.s, sp.s, 1));
      this.splats.setMatrixAt(s, this.m4);
      this.splats.setColorAt(s, this.c.set(sp.color));
      s++;
    }
    this.splats.count = s;
    this.splats.instanceMatrix.needsUpdate = true;
    if (this.splats.instanceColor) this.splats.instanceColor.needsUpdate = true;
  }

  updateHud() {
    const round = this.round;
    if (!round) return;
    const left = round.phase === 'live' ? Math.max(0, ROUND.time - round.t) : ROUND.time;
    const shots = Math.max(0, this.ctx.paintball.shots - round.shots0);
    const key = [Math.ceil(left), round.points + round.quick, round.hits, shots, round.shotHits.size].join('|');
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.el.time.textContent = fmtTime(Math.ceil(left));
    this.el.time.classList.toggle('low', round.phase === 'live' && left <= 10);
    this.el.bar.style.width = ((left / ROUND.time) * 100).toFixed(1) + '%';
    this.el.score.textContent = fmt(round.points + round.quick);
    this.el.hits.textContent = round.hits;
    this.el.acc.textContent = shots ? Math.round(Math.min(1, round.shotHits.size / shots) * 100) + '%' : '-';
  }

  popup(point, text, gold) {
    const el = document.createElement('div');
    el.className = 'range-pop ui-hudtext' + (gold ? ' gold' : '');
    el.textContent = text;
    this.el.pops.append(el);
    this.pops.push({ el, p: point.clone(), age: 0 });
    if (this.pops.length > 8) this.pops.shift().el.remove();
  }

  updatePops(dt) {
    if (!this.pops.length) return;
    const cam = this.ctx.camera, W = innerWidth, H = innerHeight;
    this.pops = this.pops.filter((p) => {
      p.age += dt;
      if (p.age > 1.1) { p.el.remove(); return false; }
      this.v.copy(p.p).project(cam);
      if (this.v.z > 1) { p.el.style.opacity = '0'; return true; }
      const x = (this.v.x + 1) / 2 * W, y = (1 - this.v.y) / 2 * H - p.age * 46;
      p.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%, -100%)';
      p.el.style.opacity = String(clamp(1.4 - p.age * 1.3, 0, 1));
      return true;
    });
  }

  load() {
    try {
      const v = JSON.parse(localStorage.getItem('ubcsim.ranges'));
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, s]) => Number.isFinite(s)));
    } catch {}
    return {};
  }

  save() {
    try { localStorage.setItem('ubcsim.ranges', JSON.stringify(this.best)); } catch {}
  }

  audio() {
    const s = this.ctx.sound;
    return s?.live?.() && s.sfx ? s.ctx : null;
  }

  bus(at) {
    const s = this.ctx.sound;
    return at && s.panTo ? s.out(s.panTo(at.x, at.z)) : s.sfx;
  }

  tone(type, f0, f1, dur, vol, delay = 0, at = null) {
    const ctx = this.audio();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.bus(at));
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dur, type, f0, f1, vol, q = 0.8, delay = 0, at = null) {
    const ctx = this.audio(), buf = this.ctx.sound.white;
    if (!ctx || !buf) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buf;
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

  hitSound(t, bull) {
    const at = t.position, d = at.distanceTo(this.ctx.camera.position), v = clamp(1.3 - d / 90, 0.25, 1);
    if (t.kind === 'long') {
      [[612, 0.9], [1453, 0.55], [2291, 0.35], [3170, 0.22]].forEach(([f, l], i) => this.tone('sine', f, f * 0.995, l, (0.09 / (i + 1)) * v, 0.02, at));
      this.noise(0.05, 'highpass', 3000, 2000, 0.06 * v, 0.7, 0.015, at);
    } else {
      this.noise(0.07, 'bandpass', 950, 600, 0.16 * v, 2.5, 0.01, at);
      this.tone('sine', 430, 250, 0.1, 0.12 * v, 0.01, at);
      this.tone('triangle', 180, 120, 0.12, 0.06 * v, 0.03, at);
    }
    if (bull) {
      this.tone('triangle', 1568, 1568, 0.25, 0.07, 0.05);
      this.tone('sine', 2093, 2093, 0.3, 0.05, 0.1);
    }
  }

  riseSound(t) {
    if (!this.round || this.round.phase !== 'live') return;
    this.noise(0.16, 'bandpass', 300, 900, 0.03, 1.5, 0, t.position);
    this.noise(0.03, 'bandpass', 2200, 1800, 0.04, 3, 0.18, t.position);
  }

  beep(f, dur) {
    this.tone('sine', f, f, dur, 0.12);
    this.tone('triangle', f * 2, f * 2, dur * 0.6, 0.025);
  }

  endSound(record) {
    this.tone('sawtooth', 330, 330, 0.28, 0.035);
    this.tone('sawtooth', 247, 247, 0.4, 0.035, 0.24);
    if (!record) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone('triangle', f, f, 0.45, 0.09, 0.75 + i * 0.09));
  }
}
