import * as THREE from 'three';
import { paintMaterial, readable } from '../../render/paint.js';
import { CLUB_WEAPONS } from './gearmodels.js';
import { colliders, ARCH, TOP, RAY } from '../../world/colliders.js';
import { heightAt, GROUND } from '../../world/terrain.js';
import { ARCHERY as A, ARCHERY_DOOR } from './clubdata.js';
import { frame, merge, post, beam, block, canvasTex, signTexture, clamp, loadBest, saveBest } from '../kit/clubkit.js';
import { Cast, castLook } from '../../npc/cast.js';
import { addEmitter } from '../../render/emitters.js';
import { mapIcon } from '../../ui/maptiles.js';
import { bindings as K } from '../../core/bindings.js';
import { now, clock } from '../../core/realtime.js';

const POOL = 72, FACE_Y = 1.3, BOSS = 1.2, V_FULL = CLUB_WEAPONS.bow.speedMax, WALL = 0.3, NPC_SPEED = 1.6, KEEPALIVE = 3000;
const RING = ['#fbf7ee', '#fbf7ee', '#1b1d22', '#1b1d22', '#2a6fdb', '#2a6fdb', '#d8282f', '#d8282f', '#f6c400', '#f6c400'];
const ORDER = [2, 3, 1, 4, 0, 5];
const SLOTS = ORDER.flatMap((b) => [[b, 0], [b, 1]]);
const NPCS = [
  ['Hana', 0.035, ['Three gold last end. Do not ask about the fourth.', 'Wednesday night is the best night of the week.']],
  ['Marcus', 0.06, ['I am working on my anchor. My anchor is working against me.', 'New string. Same me.']],
  ['Priya', 0.045, ['Barebow is a lifestyle.', 'This tab is older than my degree.']],
  ['Owen', 0.085, ['Second week. Mostly I collect arrows from the curtain.', 'Is it bad if I aim off on purpose?']],
  ['Sofia', 0.04, ['Breathe out, then shoot. Coach says it every end.', 'Indoor eighteens keep you honest.']],
  ['Jae', 0.07, ['Borrowed bow, borrowed arm guard, borrowed confidence.', 'I let go early. Again.']],
  ['Lena', 0.05, ['Outdoor season starts in April. I miss the wind. Kind of.', 'One whistle, shoot. Three, walk.']],
];
const label = (a) => (a.x ? 'X' : a.n ? String(a.n) : 'M');
const sortEnd = (end) => [...end].sort((a, b) => b.n - a.n || b.x - a.x);
const endSum = (end) => end.reduce((s, a) => s + a.n, 0);
const bossX = (b) => (b - (A.bosses - 1) / 2) * A.gap;
const spotX = (b, s) => bossX(b) + (s ? A.spot : -A.spot);
const isNpc = (id) => id[0] === '~';
const hash = (...k) => {
  let h = 2166136261;
  for (const v of k) h = Math.imul(h ^ Math.imul(v | 0, 2654435761), 16777619) >>> 0;
  return (h % 100000) / 100000;
};
const npcShot = (j, k) => 4 + j * 1.1 + k * (7 + (j % 3) * 1.5);
const NPC_DONE = npcShot(A.npcs - 1, A.arrows - 1) + 2;
const fresh = () => ({ v: 0, ph: 'idle', until: 0, end: 0, at: 0, seed: 0, roster: [], done: [], pulled: [], q: [] });

const faceTexture = () => canvasTex(512, 512, (g) => {
  for (let i = 0; i < 10; i++) {
    g.beginPath();
    g.arc(256, 256, ((10 - i) / 10) * 255, 0, Math.PI * 2);
    g.fillStyle = RING[i];
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = i === 2 || i === 3 ? '#fbf7ee' : '#1b1d22';
    g.stroke();
  }
  g.beginPath();
  g.arc(256, 256, 12.8, 0, Math.PI * 2);
  g.stroke();
});

const numberTexture = () => canvasTex(512, 96, (g) => {
  g.fillStyle = '#fbf7ee';
  g.fillRect(0, 0, 512, 96);
  g.fillStyle = '#1b1d22';
  g.font = 'bold 64px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < 6; i++) g.fillText(String(i + 1), (i + 0.5) * (512 / 6), 50);
});

export class Archery {
  constructor(ctx, ui) {
    this.ctx = ctx;
    this.ui = ui;
    this.f = frame(A.at, A.heading);
    this.best = loadBest('ubcsim.archers', (v) => { this.best = v; });
    this.st = fresh();
    this.loaned = false;
    this.loan = null;
    this.card = null;
    this.shots = 0;
    this.arrows = [];
    this.npcArrows = new Map();
    this.phaseKey = '';
    this.sent = 0;
    this.propMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }));
    this.faceMat = paintMaterial(new THREE.MeshStandardMaterial({ map: faceTexture(), roughness: 0.85 }));
    this.numMat = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: numberTexture(), roughness: 0.85 })));
    this.signMat = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: signTexture('#002145', '#fbf7ee', '#f2a900', [['UBC', 30, '#f2a900'], ['ARCHERS', 34], ['Drop-in · Gym F', 22], ['18 m', 20, '#c9d3df']], (g, x, y) => {
      for (const [c, r] of [['#fbf7ee', 40], ['#1b1d22', 33], ['#2a6fdb', 25], ['#d8282f', 17], ['#f6c400', 9]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = c; g.fill(); }
    }), roughness: 0.8 })));
    this.cast = new Cast(ctx, A.npcs + 2);
    this.faceMat.userData.instanced = true;
    this.numMat.userData.plain = this.signMat.userData.plain = true;
    this.materials = [this.propMat, this.faceMat, this.numMat, this.signMat, ...this.cast.materials];
    this.built = this.build();
    if (!this.built) return;
    this.crew();
    const net = ctx.net;
    net?.on('archq', (d, id, peer) => this.queue(id, !!d?.on, peer?.name));
    net?.on('archstate', (d) => this.adopt(d));
    net?.on('archend', (d, id) => this.mark('done', id, d?.e));
    net?.on('archpull', (d, id) => this.mark('pulled', id, d?.e));
    net?.on('archshot', (d) => this.remoteShot(d));
    net?.on('leave', (peer) => peer?.id && this.queue(peer.id, false));
  }

  get self() {
    return this.ctx.net?.selfId || 'me';
  }

  pt(x, d, y = this.floor) {
    return this.f.pt(x, d, y);
  }

  build() {
    const rec = this.ctx.physics?.list.find((b) => b.src.n === A.building);
    if (!rec) return false;
    rec.open = true;
    const { f } = this;
    const { scene } = this.ctx;
    const poly = rec.src.p, H = rec.src.H || 13, hall = A.hall, lob = A.lobby;
    let base = Infinity, top = -Infinity;
    for (let i = 0; i < poly.length; i += 2) base = Math.min(base, heightAt(poly[i], poly[i + 1]));
    for (let x = -hall.half; x <= lob.x; x += 1) for (let d = hall.back; d <= hall.front; d += 1) {
      if (x > hall.half && d > lob.d1) continue;
      const p = f.pt(x, d, 0);
      top = Math.max(top, heightAt(p.x, p.z));
    }
    this.floor = top + GROUND + 0.04;
    const fl = this.floor;
    const parts = [];
    const wallC = '#c4bdb0', trim = '#8d877c', glass = '#3d4c5c', paint = '#ebe5d8', dado = '#4f6275', wood = '#c89a5f', navy = '#1f2a44', straw = '#d9b766', timber = '#7a5230';
    let area = 0;
    for (let i = 0; i < poly.length; i += 2) area += poly[i] * poly[(i + 3) % poly.length] - poly[(i + 2) % poly.length] * poly[i + 1];
    const door = f.pt(lob.x, A.door.d, 0);
    const wallBox = (ax, az, bx, bz, y0, y1, color, out = 0, flags = ARCH, t = WALL) => {
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.05) return;
      const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;
      const cx = (ax + bx) / 2 + nx * out, cz = (az + bz) / 2 + nz * out;
      parts.push([new THREE.BoxGeometry(L, y1 - y0, t).rotateY(Math.atan2(-uz, ux)).translate(cx, (y0 + y1) / 2, cz), color]);
      if (flags) colliders.obb(cx, cz, ux, uz, L / 2, t / 2, y0, y1, flags);
    };
    const inward = area > 0 ? 1 : -1;
    for (let i = 0; i < poly.length; i += 2) {
      const ax = poly[i], az = poly[i + 1], bx = poly[(i + 2) % poly.length], bz = poly[(i + 3) % poly.length];
      const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
      const s = (door.x - ax) * ux + (door.z - az) * uz, off = Math.abs((door.x - ax) * -uz + (door.z - az) * ux);
      const hasDoor = off < 0.6 && s > 0 && s < L, out = inward * WALL / 2;
      const y0 = base - 0.3, y1 = base + H;
      if (hasDoor) {
        const w = A.door.w / 2, dh = fl + A.door.h;
        wallBox(ax, az, ax + ux * (s - w), az + uz * (s - w), y0, y1, wallC, out);
        wallBox(ax + ux * (s + w), az + uz * (s + w), bx, bz, y0, y1, wallC, out);
        wallBox(ax + ux * (s - w), az + uz * (s - w), ax + ux * (s + w), az + uz * (s + w), dh, y1, wallC, out);
        for (const e of [-w, w]) parts.push([post(ax + ux * (s + e), fl - 0.2, dh, az + uz * (s + e), 0.07, 4), navy]);
        wallBox(ax + ux * (s - w - 0.6), az + uz * (s - w - 0.6), ax + ux * (s + w + 0.6), az + uz * (s + w + 0.6), dh + 0.05, dh + 0.25, navy, -inward * 0.5, 0, 1.0);
      } else wallBox(ax, az, bx, bz, y0, y1, wallC, out);
      wallBox(ax, az, bx, bz, y1 - 0.7, y1 + 0.3, trim, out - inward * 0.06, 0, WALL + 0.12);
      if (L > 5 && !hasDoor) wallBox(ax + ux, az + uz, bx - ux, bz - uz, base + H * 0.62, base + H * 0.8, glass, out - inward * 0.03, 0, WALL + 0.06);
      wallBox(ax, az, bx, bz, y0, base + 0.6, trim, out - inward * 0.04, 0, WALL + 0.08);
    }
    const shape = new THREE.Shape();
    for (let i = 0; i < poly.length; i += 2) {
      if (i) shape.lineTo(poly[i], -poly[i + 1]);
      else shape.moveTo(poly[i], -poly[i + 1]);
    }
    parts.push([new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, base + H, 0), '#6a6e74']);

    const seg = (x0, d0, x1, d1, h, color = paint, flags = ARCH, y0 = fl - 0.2) => {
      const a = f.pt(x0, d0, 0), b = f.pt(x1, d1, 0);
      wallBox(a.x, a.z, b.x, b.z, y0, fl + h, color, 0, flags, 0.2);
    };
    const room = [[-hall.half, hall.back, lob.x - WALL, hall.back], [lob.x - WALL, lob.d1, hall.half, lob.d1], [hall.half, lob.d1, hall.half, hall.front], [hall.half, hall.front, -hall.half, hall.front], [-hall.half, hall.front, -hall.half, hall.back]];
    for (const [x0, d0, x1, d1] of room) {
      seg(x0, d0, x1, d1, d0 === lob.d1 && d1 === lob.d1 ? lob.h : hall.h);
      seg(x0, d0, x1, d1, 1.1, dado, 0);
    }
    seg(hall.half, hall.back, hall.half, lob.d1, hall.h, paint, ARCH, fl + lob.h);
    const slab = (x0, x1, d0, d1, y0, y1, color, flags) => {
      const c = f.pt((x0 + x1) / 2, (d0 + d1) / 2, 0);
      parts.push([block(f, (x0 + x1) / 2, (d0 + d1) / 2, x1 - x0, y1 - y0, d1 - d0, y0), color]);
      colliders.obb(c.x, c.z, f.R.x, f.R.z, (x1 - x0) / 2, (d1 - d0) / 2, y0, y1, flags);
    };
    slab(-hall.half, hall.half, hall.back, hall.front, fl - 0.5, fl, wood, TOP | RAY);
    slab(hall.half, lob.x, lob.d0, lob.d1, fl - 0.5, fl, '#9c8f7e', TOP | RAY);
    slab(-hall.half, hall.half, hall.back, hall.front, fl + hall.h, fl + hall.h + 0.2, '#d6d3cc', TOP | RAY);
    slab(hall.half, lob.x, lob.d0, lob.d1, fl + lob.h, fl + lob.h + 0.2, '#d6d3cc', TOP | RAY);
    const tape = (x0, d0, x1, d1, w, color) => parts.push([beam(this.pt(x0, d0, fl + 0.012), this.pt(x1, d1, fl + 0.012), w, 0.012), color]);
    tape(-hall.half + 0.2, 0, hall.half - 0.2, 0, 0.06, '#fbf7ee');
    tape(-hall.half + 0.2, A.wait, hall.half - 0.2, A.wait, 0.05, '#f2a900');
    for (const [b, s] of SLOTS) tape(spotX(b, s), -0.25, spotX(b, s), 0.25, 0.04, '#fbf7ee');
    for (let x = -6; x <= 6; x += 6) for (const d of [2, 11, 20]) parts.push([block(f, x, d, 1.6, 0.08, 0.4, fl + hall.h - 0.08), '#fff6dc']);
    parts.push([block(f, 0, hall.front - 0.35, hall.half * 2 - 0.2, 3.6, 0.06, fl), '#27324a']);
    this.butts = [];
    for (let i = 0; i < A.bosses; i++) {
      const x = bossX(i), c = this.pt(x, A.range, fl + FACE_Y);
      parts.push([block(f, x, A.range + 0.17, BOSS, BOSS, 0.35, c.y - BOSS / 2), straw]);
      for (const s of [-1, 1]) {
        const foot = this.pt(x + s * 0.5, A.range + 0.9), topp = this.pt(x + s * 0.5, A.range + 0.25, c.y + 0.55), front = this.pt(x + s * 0.5, A.range - 0.25);
        parts.push([beam(foot, topp, 0.06, 0.06), timber], [beam(front, this.pt(x + s * 0.5, A.range, c.y - 0.55), 0.06, 0.06), timber]);
      }
      colliders.obb(c.x, c.z, f.R.x, f.R.z, BOSS / 2, 0.3, fl, c.y + BOSS / 2, ARCH);
      const num = new THREE.PlaneGeometry(0.32, 0.24);
      const uv = num.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / 6);
      const plate = new THREE.Mesh(num, this.numMat);
      plate.position.copy(this.pt(x, A.range - 0.01, c.y + BOSS / 2 + 0.2));
      plate.rotation.y = f.h + Math.PI;
      scene.add(plate);
      this.butts.push({ i, c, face: A.face / 2 });
    }
    this.faces = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 40), this.faceMat, A.bosses);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), f.h + Math.PI);
    for (const b of this.butts) this.faces.setMatrixAt(b.i, m.compose(b.c.clone().addScaledVector(f.F, -0.012), q, new THREE.Vector3(b.face, b.face, 1)));
    scene.add(this.faces);
    this.table = this.pt(11.8, -0.3);
    parts.push([block(f, 11.8, -0.3, 1.8, 0.06, 0.7, fl + 0.72), '#e6e1d6']);
    for (const sx of [-0.8, 0.8]) for (const sd of [-0.28, 0.28]) {
      const p = this.pt(11.8 + sx, -0.3 + sd);
      parts.push([post(p.x, fl, fl + 0.72, p.z, 0.025, 4), '#3a404c']);
    }
    parts.push([block(f, 11.5, -0.3, 0.3, 0.01, 0.4, fl + 0.78), '#fbf7ee'], [block(f, 12.3, -0.3, 0.5, 0.05, 0.3, fl + 0.78), '#2b2f36']);
    for (let i = 0; i < 6; i++) {
      const p = this.pt(10.2 + i * 0.45, lob.d0 + 0.35);
      parts.push([new THREE.BoxGeometry(0.03, 1.45, 0.05).translate(0, 0.725, 0).rotateX(0.12).rotateY(f.h).translate(p.x, fl, p.z), navy]);
    }
    parts.push([block(f, 11.3, lob.d0 + 0.25, 3, 0.08, 0.3, fl + 1.1), timber]);
    for (const x of [-8.4, 8.4]) parts.push([block(f, x, 2.5, 0.4, 0.45, 2.4, fl), timber]);
    const signAt = f.pt(lob.x + 2.2, A.door.d + 1.6);
    for (const s of [-0.5, 0.5]) {
      const p = signAt.clone().addScaledVector(f.F, s);
      parts.push([beam(p.clone().addScaledVector(f.R, 0.35), p.clone().setY(signAt.y + 1.1), 0.04, 0.04), timber]);
    }
    this.sign = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.75, 0.05), this.signMat);
    this.sign.position.set(signAt.x, signAt.y + 0.75, signAt.z);
    this.sign.rotation.y = f.h - Math.PI / 2;
    scene.add(this.sign);
    this.mesh = new THREE.Mesh(merge(parts), this.propMat);
    scene.add(this.mesh);
    for (const d of [2, 11, 20]) {
      const p = this.pt(0, d, fl + hall.h - 0.3);
      addEmitter({ x: p.x, y: p.y, z: p.z, power: 1.2, range: 14, floor: fl, pool: 6, rank: 1.1 });
    }
    const outside = f.pt(lob.x + 1.2, A.door.d, fl + A.door.h + 0.4);
    addEmitter({ x: outside.x, y: outside.y, z: outside.z, power: 0.9, range: 9, floor: fl, pool: 3, rank: 1.2 });
    const k = 0.7, arrow = [
      [new THREE.CylinderGeometry(0.006, 0.006, k, 5).rotateX(Math.PI / 2).translate(0, 0, -k / 2), '#d9cbb0'],
      [new THREE.ConeGeometry(0.011, 0.045, 5).rotateX(Math.PI / 2), '#6b7482'],
      [new THREE.BoxGeometry(0.004, 0.03, 0.07).translate(0, 0.018, -k + 0.05), '#ff2d6f'],
      [new THREE.BoxGeometry(0.004, 0.03, 0.07).translate(0, 0.018, -k + 0.05).rotateZ(2.1), '#2ec4b6'],
      [new THREE.BoxGeometry(0.004, 0.03, 0.07).translate(0, 0.018, -k + 0.05).rotateZ(-2.1), '#2ec4b6'],
    ];
    this.arrowMesh = new THREE.InstancedMesh(merge(arrow), this.propMat, POOL);
    this.arrowMesh.frustumCulled = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < POOL; i++) this.arrowMesh.setMatrixAt(i, zero);
    scene.add(this.arrowMesh);
    mapIcon(this.ctx.mapTiles, ARCHERY_DOOR[0], ARCHERY_DOOR[1], (g, x, y) => {
      for (const [c, r] of [['#2a6fdb', 6], ['#d8282f', 4], ['#f6c400', 2]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = c; g.fill(); }
    });
    return true;
  }

  inRoom(p) {
    const [x, d] = this.f.local(p), { hall, lobby: lob } = A;
    return p.y > this.floor - 1 && p.y < this.floor + hall.h && ((Math.abs(x) <= hall.half && d >= hall.back && d <= hall.front) || (x >= hall.half && x <= lob.x && d >= lob.d0 && d <= lob.d1));
  }

  crew() {
    const { f, cast } = this;
    const shirts = ['#002145', '#f2a900', '#3b3f46', '#8a5a9e', '#2a6fdb', '#4f86b8', '#d8282f'];
    this.npcs = NPCS.map(([name, sigma, lines], j) => {
      const n = cast.add({ name, x: 0, z: 0, heading: f.h, look: castLook(40 + j, shirts[j], '#2d3340'), lines });
      n.sigma = sigma;
      return n;
    });
    const ro = this.pt(0, A.wait - 0.6), desk = this.pt(11.8, 0.15);
    this.ro = cast.add({ name: 'Coach Dana', x: ro.x, z: ro.z, heading: f.h, look: castLook(60, '#f2a900', '#1f2a44'), lines: ['Two whistles, come to the line. One, shoot. Three, go get your arrows.', 'Nobody crosses the line until you hear three.', 'Eighteen metres, forty centimetre faces.'] });
    this.desk = cast.add({ name: 'Mei', x: desk.x, z: desk.z, heading: f.h + Math.PI, look: castLook(61, '#002145', '#3a404c'), lines: ['Sign in here and grab a bow off the rack.', 'Drop-in is Wednesday nights. Bring a friend.', 'Bows are on the club. Arrows too, if you bring them back.'] });
    for (const n of [this.ro, this.desk]) n.y = this.floor;
  }

  rosterOrDefault() {
    if (this.st.roster.length) return this.st.roster;
    return NPCS.map((_, j) => ({ id: '~' + j, b: SLOTS[j + 1][0], s: SLOTS[j + 1][1] }));
  }

  get me() {
    return this.st.ph !== 'idle' && this.st.ph !== 'lobby' ? this.st.roster.find((r) => r.id === this.self) : null;
  }

  get queued() {
    return this.st.q.some((e) => e[0] === this.self);
  }

  present(id) {
    return id === this.self || !!this.ctx.net?.peers?.has?.(id);
  }

  get host() {
    const ids = [...this.st.q.map((e) => e[0]), ...this.st.roster.filter((r) => !isNpc(r.id)).map((r) => r.id)].filter((id) => this.present(id));
    return ids.length > 0 && ids.sort()[0] === this.self;
  }

  queue(id, on, name = '') {
    const st = this.st;
    st.q = st.q.filter((e) => e[0] !== id);
    if (on) st.q.push([id, String(name || 'Archer').slice(0, 24), now()]);
    else {
      if (!st.done.includes(id)) st.done.push(id);
      if (!st.pulled.includes(id)) st.pulled.push(id);
    }
  }

  mark(list, id, e) {
    if (e !== this.st.end || this.st[list].includes(id)) return;
    this.st[list].push(id);
  }

  adopt(d) {
    if (!d || typeof d !== 'object' || !(d.v > this.st.v) || !['idle', 'lobby', 'call', 'shoot', 'collect', 'done'].includes(d.ph)) return;
    const list = (a, ok) => (Array.isArray(a) ? a.filter(ok).slice(0, 40) : []);
    this.st = {
      v: +d.v, ph: d.ph, until: +d.until || 0, end: clamp(d.end | 0, 0, A.ends - 1), at: +d.at || 0, seed: d.seed | 0,
      roster: list(d.roster, (r) => r && typeof r.id === 'string' && r.b >= 0 && r.b < A.bosses).map((r) => ({ id: r.id, name: String(r.name || ''), b: r.b | 0, s: r.s ? 1 : 0 })),
      done: list(d.done, (x) => typeof x === 'string'),
      pulled: list(d.pulled, (x) => typeof x === 'string'),
      q: list(d.q, (e) => Array.isArray(e) && typeof e[0] === 'string'),
    };
  }

  set(changes) {
    Object.assign(this.st, changes, { v: Math.max(now(), this.st.v + 1) });
    this.broadcast();
  }

  broadcast() {
    this.sent = performance.now();
    this.ctx.net?.send('archstate', this.st);
  }

  run() {
    const st = this.st, t = now(), el = (t - st.at) / 1000;
    const players = st.roster.filter((r) => !isNpc(r.id) && this.present(r.id)).map((r) => r.id);
    if (st.ph === 'idle') {
      if (st.q.length) this.set({ ph: 'lobby', until: t + A.lobbyTime * 1000 });
    } else if (st.ph === 'lobby') {
      if (!st.q.length) this.set({ ph: 'idle' });
      else if (t >= st.until) {
        const q = [...st.q].sort((a, b) => a[2] - b[2]);
        const roster = q.slice(0, A.max).map((e, i) => ({ id: e[0], name: e[1], b: SLOTS[i][0], s: SLOTS[i][1] }));
        for (let j = 0; j < A.npcs && roster.length < A.max; j++) roster.push({ id: '~' + j, name: NPCS[j][0], b: SLOTS[roster.length][0], s: SLOTS[roster.length][1] });
        this.set({ ph: 'call', end: 0, at: t, seed: (Math.random() * 1e9) | 0, roster, done: [], pulled: [], q: q.slice(A.max) });
      }
    } else if (st.ph === 'call') {
      if (el >= A.call) this.set({ ph: 'shoot', at: t, done: [] });
    } else if (st.ph === 'shoot') {
      if (el >= A.shoot || (el >= NPC_DONE && players.every((id) => st.done.includes(id)))) this.set({ ph: 'collect', at: t, pulled: [] });
    } else if (st.ph === 'collect') {
      if (el >= A.collect || (el >= A.npcCollect && players.every((id) => st.pulled.includes(id)))) {
        if (st.end + 1 < A.ends) this.set({ ph: 'call', end: st.end + 1, at: t, done: [], pulled: [] });
        else this.set({ ph: 'done', at: t });
      }
    } else if (st.ph === 'done' && el >= A.done) {
      this.set(st.q.length ? { ph: 'lobby', until: t + A.lobbyTime * 1000, roster: [] } : { ph: 'idle', roster: [] });
    }
    if (st.ph !== 'idle' && performance.now() - this.sent > KEEPALIVE) this.broadcast();
  }

  whistle(n) {
    if (!this.inRoom(this.ctx.player.pos)) return;
    const at = new THREE.Vector3(this.ro.x, this.floor + 1.6, this.ro.z);
    for (let i = 0; i < n; i++) {
      this.ctx.clubSound.tone('sine', 3150, 2980, 0.34, 0.26, i * 0.45, at);
      this.ctx.clubSound.tone('square', 1575, 1490, 0.3, 0.03, i * 0.45, at);
    }
  }

  onPhase() {
    const st = this.st, key = st.ph + ':' + st.end + ':' + st.seed;
    if (key === this.phaseKey) return;
    this.phaseKey = key;
    const me = this.me;
    if (st.ph === 'call') {
      this.whistle(2);
      this.arrows = this.arrows.filter((a) => a.flying);
      this.npcArrows.clear();
      this.shots = 0;
      if (st.end === 0) this.cast.say(this.ro, 'Archers to the line.', 3000);
      if (me && this.card?.seed !== st.seed) this.card = { seed: st.seed, ends: [] };
      if (me) this.card.ends[st.end] = [];
    } else if (st.ph === 'shoot') this.whistle(1);
    else if (st.ph === 'collect') {
      this.whistle(3);
      this.cast.say(this.ro, st.end + 1 < A.ends ? 'Go get your arrows.' : 'Last end. Arrows, then scores.', 2600);
    } else if (st.ph === 'done') {
      this.arrows = this.arrows.filter((a) => a.flying);
      this.npcArrows.clear();
      this.cast.say(this.ro, 'That is the round. Thanks, everyone.', 3200);
      if (this.card?.seed === st.seed) this.finish();
    }
  }

  get atTable() {
    const P = this.ctx.player.pos;
    return Math.hypot(P.x - this.table.x, P.z - this.table.z) < 2.2 && this.inRoom(P);
  }

  get atLine() {
    const [x, d] = this.f.local(this.ctx.player.pos);
    return Math.abs(x) <= A.hall.half && d >= -1.2 && d <= 0.6;
  }

  get atBoss() {
    const me = this.me;
    if (!me) return false;
    const [x, d] = this.f.local(this.ctx.player.pos);
    return d > A.range - 2.6 && Math.abs(x - bossX(me.b)) < 1.6;
  }

  get pulled() {
    return this.st.pulled.includes(this.self);
  }

  get prompt() {
    if (!this.built) return '';
    const { player: P } = this.ctx;
    if (P.riding || P.driving || P.swimming || !this.atTable) return '';
    if (this.queued) return K.hint('interact') + ' Sign out';
    if (this.me) return '';
    return K.hint('interact') + ' Sign in' + (this.st.ph === 'idle' || this.st.ph === 'lobby' ? '' : ' for the next round');
  }

  /** The Leave activity action (ui/leave.js): hands the bow back and signs out. */
  get leaving() {
    return this.loaned ? { name: 'archery', go: () => this.giveBack('Bow back on the rack') } : null;
  }

  press() {
    if (!this.prompt) return false;
    this.signIn(!this.queued);
    return true;
  }

  signIn(on) {
    if (on && !this.loaned) this.borrow();
    this.queue(this.self, on, this.ctx.net?.name);
    this.ctx.net?.send('archq', { on: on ? 1 : 0 });
    if (on) this.cast.say(this.desk, this.st.ph === 'idle' || this.st.ph === 'lobby' ? 'You are on the next round. Bows are on the rack.' : 'You are up after this round.', 3000);
  }

  borrow() {
    const { clubGear, fishing } = this.ctx;
    if (fishing?.equipped) fishing.toggle(false);
    this.loaned = true;
    this.loan = { weapons: [CLUB_WEAPONS.bow], empty: 'Wait for the whistle', fire: (s) => this.fire(s), leave: () => this.giveBack('Bow back on the rack') };
    clubGear.lend(this.loan);
    clubGear.mag = 0;
  }

  giveBack(text) {
    if (!this.loaned) return;
    this.loaned = false;
    if (this.queued || this.me) {
      this.queue(this.self, false);
      this.ctx.net?.send('archq', { on: 0 });
    }
    this.ctx.clubGear.endLoan();
    this.ctx.toast(text, 2200);
  }

  pull() {
    this.arrows = this.arrows.filter((a) => a.kind !== 'local' || a.flying);
    this.mark('pulled', this.self, this.st.end);
    this.ctx.net?.send('archpull', { e: this.st.end });
  }

  finish() {
    const ends = this.card.ends.filter(Boolean);
    this.card = null;
    if (!ends.length) return;
    const total = ends.reduce((s, e) => s + endSum(e), 0), all = ends.flat();
    const xs = all.filter((a) => a.x).length, tens = all.filter((a) => a.n === 10).length;
    const prev = this.best.total || 0, record = total > prev;
    if (record) {
      this.best = { total, xs };
      saveBest('ubcsim.archers', this.best);
    }
    const rows = ends.map((e, i) => '<tr><th>' + (i + 1) + '</th>' + sortEnd(e).map((a) => '<td class="' + (a.n >= 9 ? 'gold' : '') + '">' + label(a) + '</td>').join('') + '<td><b>' + endSum(e) + '</b></td></tr>').join('');
    this.ui.showCard('<div class="cc-head"><span class="ui-chip sm">' + A.room + '</span><b>' + A.name + '</b></div>'
      + '<div class="cc-total"><b>' + total + '</b><span>of ' + A.ends * A.arrows * 10 + ' · ' + tens + ' tens, ' + xs + ' X</span></div>'
      + '<table class="cc-score">' + rows + '</table>'
      + '<div class="cc-best' + (record ? ' new' : '') + '">' + (record ? (prev ? 'New best! Previous ' + prev : 'First round with the club!') : 'Best ' + prev) + '</div>', 20000);
    this.ctx.sound?.chime?.([523, 659, 784]);
    if (total > 0) this.ctx.net?.send('clubscore', { c: 'archery', s: total });
  }

  aimDistance(eye, dir) {
    const far = eye.clone().addScaledVector(dir, 60);
    let best = null;
    for (const b of this.butts) {
      const h = this.traceButt(b, eye, far);
      if (h && (!best || h.s < best)) best = h.s;
    }
    const w = this.ctx.clubGear.world.trace(eye, far);
    if (w && (best == null || w.t < best)) best = w.t;
    return clamp((best ?? 0.5) * 60, 3, 40);
  }

  fire({ eye, dir, muzzle, charge }) {
    const me = this.me;
    if (!me || this.st.ph !== 'shoot' || this.shots >= A.arrows) return;
    const v = CLUB_WEAPONS.bow.speed + (V_FULL - CLUB_WEAPONS.bow.speed) * clamp(charge, 0, 1);
    const D = this.aimDistance(eye, dir);
    const vel = eye.clone().addScaledVector(dir, D).sub(muzzle).normalize();
    vel.y += (0.5 * A.gravity * D) / (v * v);
    vel.normalize().multiplyScalar(v);
    const scored = this.atLine;
    if (!scored) this.ctx.toast('Shoot from the line', 1400);
    this.shots++;
    this.arrows.push({ kind: 'local', pos: muzzle.clone(), vel, flying: true, age: 0, scored, end: this.st.end, q: new THREE.Quaternion() });
    this.ctx.net?.send('archshot', { o: muzzle.toArray().map((n) => +n.toFixed(2)), v: vel.toArray().map((n) => +n.toFixed(2)) });
    if (!scored) this.tally({ n: 0, x: false }, null);
    this.trim();
  }

  remoteShot(d) {
    if (!Array.isArray(d?.o) || !Array.isArray(d?.v) || d.o.length !== 3 || d.v.length !== 3 || ![...d.o, ...d.v].every(Number.isFinite)) return;
    const pos = new THREE.Vector3().fromArray(d.o), vel = new THREE.Vector3().fromArray(d.v);
    if (!this.inRoom(pos) || vel.length() > V_FULL * 1.1) return;
    this.arrows.push({ kind: 'remote', pos, vel, flying: true, age: 0, scored: false, q: new THREE.Quaternion() });
    this.trim();
  }

  trim() {
    while (this.arrows.length + this.npcArrows.size > POOL) this.arrows.shift();
  }

  traceButt(b, a, e) {
    const n = this.f.F, c = b.c;
    const den = (e.x - a.x) * n.x + (e.z - a.z) * n.z;
    if (den <= 1e-9) return null;
    const s = ((c.x - a.x) * n.x + (c.z - a.z) * n.z) / den;
    if (s < 0 || s > 1) return null;
    const px = a.x + (e.x - a.x) * s, py = a.y + (e.y - a.y) * s, pz = a.z + (e.z - a.z) * s;
    const u = (px - c.x) * this.f.R.x + (pz - c.z) * this.f.R.z, w = py - c.y;
    if (Math.abs(u) > BOSS / 2 || Math.abs(w) > BOSS / 2) return null;
    return { s, point: new THREE.Vector3(px, py, pz), u, w, b };
  }

  tally(score, point) {
    const st = this.st, end = this.card?.ends[st.end];
    if (!end) return;
    end.push(score);
    if (point) this.ui.popup(point, label(score), score.n >= 9);
    if (end.length >= A.arrows) {
      this.mark('done', this.self, st.end);
      this.ctx.net?.send('archend', { e: st.end });
    }
  }

  land(arrow, hit) {
    arrow.flying = false;
    arrow.pos.copy(hit.point).addScaledVector(arrow.vel.clone().normalize(), 0.1);
    if (hit.b) {
      this.ctx.clubSound.noise(0.08, 'lowpass', 900, 300, 0.22, 0.7, 0, hit.point);
      this.ctx.clubSound.tone('sine', 160, 90, 0.1, 0.12, 0, hit.point);
    }
    const me = this.me;
    if (arrow.kind !== 'local' || !arrow.scored || !me || arrow.end !== this.st.end) return;
    let score = { n: 0, x: false };
    if (hit.b && hit.b.i === me.b) {
      const R = hit.b.face, d = Math.hypot(hit.u, hit.w);
      if (d <= R) score = { n: clamp(10 - Math.floor(d / (R / 10)), 1, 10), x: d <= R / 20 };
    }
    this.tally(score, hit.point);
  }

  step(dt) {
    const world = this.ctx.clubGear.world;
    for (const a of this.arrows) {
      if (!a.flying) continue;
      a.age += dt;
      const prev = a.pos.clone();
      a.vel.y -= A.gravity * dt;
      a.pos.addScaledVector(a.vel, dt);
      let hit = null;
      for (const b of this.butts) {
        const h = this.traceButt(b, prev, a.pos);
        if (h && (!hit || h.s < hit.s)) hit = h;
      }
      const w = world.trace(prev, a.pos);
      if (w && (!hit || w.t < hit.s)) hit = { s: w.t, point: w.point, b: null };
      if (hit) this.land(a, hit);
      else if (a.age > 4) {
        a.flying = false;
        a.gone = true;
        if (a.kind === 'local' && a.scored) this.tally({ n: 0, x: false }, null);
      }
    }
    this.arrows = this.arrows.filter((a) => !a.gone);
  }

  npcPlan(r, j) {
    const st = this.st, el = (now() - st.at) / 1000, x = spotX(r.b, r.s);
    const wait = [x, A.wait - 0.5], line = [x, -0.15], boss = [bossX(r.b) + (r.s ? 0.35 : -0.35), A.range - 0.9];
    const walk = (a, b, t0) => {
      const k = clamp((el - t0) / (Math.hypot(b[0] - a[0], b[1] - a[1]) / NPC_SPEED), 0, 1);
      return { p: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], moving: k > 0 && k < 1, back: b[1] < a[1], arrived: k >= 1 };
    };
    if (st.ph === 'call') return walk(wait, line, 0);
    if (st.ph === 'shoot') {
      const last = npcShot(j, A.arrows - 1) + 1;
      if (el >= last) return walk(line, wait, last);
      return { p: line, aim: Array.from({ length: A.arrows }, (_, k) => npcShot(j, k)).some((t) => el > t - 1.6 && el <= t) };
    }
    if (st.ph === 'collect') {
      const out = walk(wait, boss, 0), len = Math.hypot(boss[0] - wait[0], boss[1] - wait[1]) / NPC_SPEED;
      if (!out.arrived) return out;
      if (el < len + 3) return { p: boss };
      return { ...walk(boss, wait, len + 3), pulled: true };
    }
    return { p: wait };
  }

  npcShots(r, j) {
    const st = this.st, el = (now() - st.at) / 1000, n = this.npcs[j], b = this.butts[r.b];
    for (let k = 0; k < A.arrows; k++) {
      const t = npcShot(j, k), key = st.end + ':' + j + ':' + k;
      if ((st.ph === 'shoot' && el < t) || st.ph === 'call' || this.npcArrows.has(key)) continue;
      const u1 = Math.max(1e-6, hash(st.seed, st.end, j, k, 1)), u2 = hash(st.seed, st.end, j, k, 2);
      const rad = Math.min(n.sigma * Math.sqrt(-2 * Math.log(u1)), BOSS * 0.45), ang = u2 * Math.PI * 2;
      const to = b.c.clone().addScaledVector(this.f.R, Math.cos(ang) * rad).addScaledVector(this.f.F, 0.1);
      to.y += Math.sin(ang) * rad;
      const from = this.pt(spotX(r.b, r.s), 0, this.floor + 1.45);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), to.clone().sub(from).normalize());
      this.npcArrows.set(key, { kind: 'npc', j, from, to, t, pos: to.clone(), q, flying: false, landed: st.ph !== 'shoot' || el - t > 0.4 });
    }
  }

  crewUpdate(dt, on) {
    const st = this.st, active = ['call', 'shoot', 'collect'].includes(st.ph), el = (now() - st.at) / 1000;
    const used = new Set();
    for (const r of this.rosterOrDefault()) {
      if (!isNpc(r.id)) continue;
      const j = +r.id.slice(1), n = this.npcs[j];
      if (!n) continue;
      used.add(j);
      const plan = active ? this.npcPlan(r, j) : { p: [spotX(r.b, r.s), A.wait - 0.5] };
      const p = this.pt(plan.p[0], plan.p[1]);
      this.cast.place(n, p.x, p.z, plan.back ? this.f.h + Math.PI : this.f.h);
      n.y = this.floor;
      n.act = plan.moving ? 'walk' : plan.aim ? 'aim' : 'stand';
      n.shown = true;
      if (active) this.npcShots(r, j);
      if (plan.pulled) for (const [key, a] of this.npcArrows) if (a.j === j) this.npcArrows.delete(key);
    }
    for (let j = 0; j < this.npcs.length; j++) if (!used.has(j)) this.npcs[j].shown = false;
    for (const a of this.npcArrows.values()) {
      if (a.landed) continue;
      const k = (el - a.t) / 0.32;
      a.flying = k < 1;
      a.pos.lerpVectors(a.from, a.to, clamp(k, 0, 1));
      a.pos.y += Math.sin(clamp(k, 0, 1) * Math.PI) * 0.2;
      if (!a.flying) {
        a.landed = true;
        this.ctx.clubSound.noise(0.08, 'lowpass', 900, 300, 0.16, 0.7, 0, a.to);
      }
    }
    for (const n of [this.ro, this.desk]) n.y = this.floor;
    this.cast.update(dt, on);
  }

  render() {
    const m = new THREE.Matrix4(), s = new THREE.Vector3(1, 1, 1), Zv = new THREE.Vector3(0, 0, 1), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const list = [...this.arrows, ...this.npcArrows.values()];
    for (let i = 0; i < POOL; i++) {
      const a = list[i];
      if (!a) { this.arrowMesh.setMatrixAt(i, zero); continue; }
      if (a.flying && a.vel) a.q.setFromUnitVectors(Zv, a.vel.clone().normalize());
      this.arrowMesh.setMatrixAt(i, m.compose(a.pos, a.q, s));
    }
    this.arrowMesh.instanceMatrix.needsUpdate = true;
  }

  hud() {
    if (!this.built) return '';
    const st = this.st, me = this.me;
    if (me && this.card) {
      const rows = this.card.ends.map((e, i) => '<tr' + (i === st.end ? ' class="on"' : '') + '><th>' + (i + 1) + '</th>' + Array.from({ length: A.arrows }, (_, k) => '<td>' + (e?.[k] ? label(e[k]) : '') + '</td>').join('') + '<td><b>' + endSum(e || []) + '</b></td></tr>').join('');
      const total = this.card.ends.reduce((s, e) => s + endSum(e || []), 0);
      return '<div class="ch-head"><span>' + A.name + '</span><b>End ' + (st.end + 1) + ' / ' + A.ends + '</b></div>'
        + '<div class="ch-sub">Boss ' + (me.b + 1) + (me.s ? 'B' : 'A') + '</div>'
        + '<table class="cc-score">' + rows + '<tr class="sum"><th>Total</th><td colspan="' + A.arrows + '"></td><td><b>' + total + '</b></td></tr></table>';
    }
    if (!this.queued) return '';
    const sub = st.ph === 'lobby' ? 'Next round ' + clock(Math.max(0, st.until - now())) + ' · ' + st.q.length + ' signed in' : 'Next round after this one';
    return '<div class="ch-head"><span>' + A.name + '</span><b>' + A.room + '</b></div><div class="ch-sub">' + sub + '</div>';
  }

  update(dt) {
    if (!this.built) return;
    const P = this.ctx.player.pos, d = Math.hypot(P.x - this.f.o.x, P.z - this.f.o.z);
    if (this.loaned && !this.inRoom(P)) this.giveBack('You left the range, so the bow went back on the rack');
    if (this.host) this.run();
    this.onPhase();
    if (this.loaned) {
      const can = this.st.ph === 'shoot' && !!this.me;
      this.loan.empty = can ? 'That was your last arrow this end' : 'Wait for the whistle';
      this.ctx.clubGear.mag = can ? A.arrows - this.shots : 0;
    }
    if (this.st.ph === 'collect' && this.me && !this.pulled && this.atBoss) this.pull();
    this.step(dt);
    const close = d < 90;
    this.crewUpdate(dt, close);
    this.cast.hud(close && this.ctx.state() === 'play');
    if (close) this.render();
  }
}
