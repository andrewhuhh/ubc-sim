import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { colliders, POST } from './colliders.js';
import { vehicleGeometry, riderParts } from './vehicles.js';
import { bake } from './furniture.js';
import { paintMaterial, readable } from '../render/paint.js';
import { addEmitter } from '../render/emitters.js';
import { FLEET, RIDERS } from './trafficdata.js';
import { QUALITY } from '../core/quality.js';
import { planTraffic, poseAt, stopsOf, running, adoptTraffic } from './trafficplan.js';
import { offThread } from '../core/offthread.js';
import { YIELD, fresh, tick } from './trafficyield.js';

const AT_STOP = 30;
const _e = new THREE.Euler(0, 0, 0, 'YXZ'), pose = {}, I = new THREE.Matrix4(), WHITE = new THREE.Color('#ffffff');
const lamps = (boxes) => bake(boxes.map((g) => [g, I, WHITE]));

function mix(a, b) {
  let h = Math.imul(a ^ 0x9e3779b1, 0x85ebca6b) ^ b;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Who rides in vehicle V, from its plan seed so every client sees the same: [seat, look] pairs. A car carries 1, 2
 * or 4 (a rideshare's riders sit in the back), a bus its driver and a few riders on its benches.
 */
function ridersOf(T, V) {
  const seed = V.opts.seed, S = T.seats, look = (k) => Math.floor(mix(seed, 10 + k) * 40);
  let seats;
  if (V.bus) {
    const benches = S.map((s, i) => (s.kind === 'bench' ? i : -1)).filter((i) => i > 0).sort((a, b) => mix(seed, a) - mix(seed, b));
    seats = [0, ...benches.slice(0, RIDERS.bus[0] + Math.floor(mix(seed, 1) * (RIDERS.bus[1] - RIDERS.bus[0] + 1)))];
  } else {
    let u = mix(seed, 1), n = 1;
    for (const [k, w] of RIDERS.cars) if ((u -= w) < 0) { n = k; break; }
    const front = [], rear = [];
    S.forEach((s, i) => { if (i && s.kind === 'car') (Math.abs(s.z - S[0].z) < 0.3 ? front : rear).push(i); });
    rear.sort((a, b) => Math.abs(S[b].x) - Math.abs(S[a].x) || S[a].x - S[b].x);
    seats = [0, ...(T.kind === 'rideshare' ? rear : [...front, ...rear]).slice(0, n - 1)];
  }
  return seats.map((i, k) => [i, look(k)]);
}

/** Both faces of a rideshare's roof sign as one geometry, lettering reading the right way round from the front and back. */
function topperGeometry([y, z, w, h]) {
  const g = new THREE.BufferGeometry(), x = w / 2 - 0.01, t = h / 2 - 0.01, f = z + 0.082, b = z - 0.082;
  g.setAttribute('position', new THREE.Float32BufferAttribute([-x, y - t, f, x, y - t, f, x, y + t, f, -x, y + t, f, x, y - t, b, -x, y - t, b, -x, y + t, b, x, y + t, b], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return g;
}

function rideTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 92;
  const g = c.getContext('2d');
  g.fillStyle = '#e8197f';
  g.fillRect(0, 0, 256, 92);
  g.fillStyle = '#ffffff';
  g.font = '800 44px system-ui, sans-serif';
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  let size = 44;
  while (g.measureText('RIDESHARE').width > 236 && size > 20) g.font = '800 ' + (size -= 2) + 'px system-ui, sans-serif';
  g.fillText('RIDESHARE', 128, 48);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function signTexture(text) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 80;
  const g = c.getContext('2d');
  g.fillStyle = '#111214';
  g.fillRect(0, 0, 512, 80);
  g.fillStyle = '#ffb21e';
  g.font = '700 46px system-ui, sans-serif';
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  let size = 46;
  while (g.measureText(text).width > 488 && size > 24) g.font = '700 ' + (size -= 2) + 'px system-ui, sans-serif';
  g.fillText(text, 256, 42);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Plan the timetable for data on the boot worker while the world builds; resolves once Traffic can be made without planning it here. */
export function primeTraffic(data) {
  const args = { roads: data.roads.map((r) => (r.t === 'road' ? r : 0)), ctl: data.ctl, stops: data.stops };
  return offThread('traffic', async () => planTraffic(data), args).then((plan) => adoptTraffic(data, plan));
}

/**
 * Buses and cars on a timetable (world/trafficplan.js): every client poses them from the server's clock, so they
 * agree with nothing sent. They are kinematic: solid colliders other things bump into, never pushed themselves.
 * Buses stop at the campus stops their line serves; `next` tells the bus stops which one pulls in next. While
 * `ctx.ghost()` names a racer (true, or the car they drive), traffic is ghosted for this client alone: drawn faded,
 * no colliders, no knocks and no yielding to that player or car. It keeps its timetable, and other clients see it
 * and hit it as usual.
 */
export class Traffic {
  constructor(ctx) {
    this.ctx = ctx;
    const { fleet, period } = planTraffic(ctx.data);
    this.period = period;
    this.fleet = fleet;
    this.states = fleet.map(fresh);
    this.tickN = null;
    const [mat, glassMat] = ctx.vehicles.materials;
    const head = readable(paintMaterial(new THREE.MeshStandardMaterial({ color: '#f6f2de', roughness: 0.3 })), 3);
    this.amber = paintMaterial(new THREE.MeshStandardMaterial({ color: '#ffa424', emissive: '#ff9a1a', emissiveIntensity: 2.2 }));
    this.mat = mat;
    this.ghostMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25, transparent: true, opacity: 0.28, depthWrite: false }), { snow: false });
    this.ghostMat.userData.plain = true;
    this.materials = [head, this.amber, this.ghostMat];
    const geos = new Map(), signs = new Map(), toppers = new Map();
    let ride = null;
    const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const lamp = new Map();
    this.items = fleet.map((V, i) => {
      const T = ctx.vehicles.kinds.find((k) => k.kind === V.kind), paint = V.bus ? 0 : (V.paint * 3 + 1) % T.paints.length, key = T.kind + paint, riders = ridersOf(T, V);
      const gkey = key + ':' + riders.join(';');
      if (!geos.has(gkey)) geos.set(gkey, vehicleGeometry(T, T.paints[paint], riderParts(T, riders)));
      const parks = V.legs.some((L) => L.park), ekey = key + ':';
      if (parks && !geos.has(ekey)) geos.set(ekey, vehicleGeometry(T, T.paints[paint], riderParts(T, [])));
      const g = geos.get(gkey), root = new THREE.Group(), hw = T.W / 2, ly = V.bus ? 0.78 : 0.62, f = T.z1, r = T.z0;
      root.add(new THREE.Mesh(g.geo, mat));
      const glass = g.glass ? Object.assign(new THREE.Mesh(g.glass, glassMat), { renderOrder: 2 }) : null;
      if (glass) root.add(glass);
      root.children[0].castShadow = root.children[0].receiveShadow = true;
      if (!lamp.has(key)) {
        const lx = hw - (V.bus ? 0.38 : 0.3);
        lamp.set(key, {
          head: lamps([box(0.32, 0.13, 0.06, lx, ly, f - 0.01), box(0.32, 0.13, 0.06, -lx, ly, f - 0.01)]),
          tail: lamps([box(0.28, 0.12, 0.06, lx, ly + 0.08, r + 0.01), box(0.28, 0.12, 0.06, -lx, ly + 0.08, r + 0.01)]),
          left: lamps([box(0.06, 0.1, 0.16, hw + 0.01, ly, f - 0.12), box(0.06, 0.1, 0.16, hw + 0.01, ly + 0.08, r + 0.12)]),
          right: lamps([box(0.06, 0.1, 0.16, -hw - 0.01, ly, f - 0.12), box(0.06, 0.1, 0.16, -hw - 0.01, ly + 0.08, r + 0.12)]),
        });
      }
      const L = lamp.get(key);
      const tail = paintMaterial(new THREE.MeshStandardMaterial({ color: '#a8221e', emissive: '#ff2a1a', emissiveIntensity: 0 }));
      this.materials.push(tail);
      const left = new THREE.Mesh(L.left, this.amber), right = new THREE.Mesh(L.right, this.amber);
      root.add(new THREE.Mesh(L.head, head), new THREE.Mesh(L.tail, tail), left, right);
      if (T.topper) {
        if (!ride) this.materials.push((ride = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: rideTexture(), roughness: 0.5 })), 1.4)));
        if (!toppers.has(T.kind)) toppers.set(T.kind, topperGeometry(T.topper));
        root.add(new THREE.Mesh(toppers.get(T.kind), ride));
      }
      let sign = null, side = null;
      if (V.bus) {
        for (const dir of ['out', 'in']) {
          const k = V.line + dir;
          if (!signs.has(k)) {
            const m = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: signTexture(V.line + '  ' + (dir === 'out' ? V.to : 'UBC')), roughness: 0.5 })), 1.4);
            signs.set(k, m);
            this.materials.push(m);
          }
        }
        sign = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.31), signs.get(V.line + 'out'));
        sign.position.set(0, T.H - 0.36, f + 0.04);
        side = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.23), sign.material);
        side.position.set(-hw - 0.02, T.H - 0.55, f - 2.3);
        side.rotation.y = -Math.PI / 2;
        root.add(sign, side);
      }
      root.visible = false;
      root.matrixAutoUpdate = true;
      ctx.scene.add(root);
      const beam = addEmitter({ x: 0, y: -1000, z: 0, color: '#fff1d6', power: V.bus ? 1.2 : 0.8, range: 16, floor: -1000, pool: V.bus ? 4.5 : 3.5, on: 0 });
      const it = { T, V, root, body: root.children[0], glass, faded: false, full: g.geo, empty: parks && geos.get(ekey).geo, left, right, tail, beam, sign, side, signs: V.bus && { out: signs.get(V.line + 'out'), in: signs.get(V.line + 'in') }, x: 0, z: 0, y: 0, a: 0, vx: 0, vz: 0, push: 1e9, on: false, kinematic: true, shapes: [], stops: V.bus ? stopsOf(V) : [] };
      for (const [, , hx, hz] of T.solids) {
        const s = colliders.obb(0, 0, 1, 0, hx, hz, -1000, -999, POST);
        s.d = { veh: it };
        s.f = 0;
        it.shapes.push(s);
      }
      return it;
    });
    this.night = 0;
  }

  /** Poses every vehicle within FLEET.range of `focus` at server time `ms` and moves its colliders. */
  /** Players' bodies and cars as { x, z, r }: the local player at `focus`, remote players on foot, and every driven or moved car. */
  players(focus) {
    const ghost = this.ctx.ghost?.(), out = ghost ? [] : [{ x: focus.x, z: focus.z, r: 0.4 }];
    this.ctx.riders?.((x, y, z, vx, vz, r) => out.push({ x, z, r }));
    for (const it of [...this.ctx.vehicles.items, ...this.ctx.vehicles.own.values()]) {
      if (it === ghost || it.T.spec.boat || (!it.driver && Math.abs(it.x - it.home.x) + Math.abs(it.z - it.home.z) < 0.5)) continue;
      const r = it.T.W / 2, k = Math.max(0, it.T.L / 2 - r), dx = Math.sin(it.a), dz = Math.cos(it.a);
      for (const a of [-k, 0, k]) out.push({ x: it.x + dx * a, z: it.z + dz * a, r });
    }
    return out;
  }

  /** A short two-tone horn from vehicle `it`, quieter with distance from `focus`. */
  honk(it, focus) {
    const sound = this.ctx.sound, d = Math.hypot(it.x - focus.x, it.z - focus.z);
    if (!sound?.live() || d > 80) return;
    const ac = sound.ctx, t = ac.currentTime, out = sound.out(sound.panTo(it.x, it.z), true), g = ac.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(sound.cap.horn * (1 - d / 80), t + 0.02);
    g.gain.setTargetAtTime(0, t + 0.35, 0.03);
    for (const hz of it.T.spec.horn) {
      const o = ac.createOscillator();
      o.type = 'square';
      o.frequency.value = hz;
      o.connect(g);
      o.start(t);
      o.stop(t + 0.6);
    }
    g.connect(out);
    setTimeout(() => out.disconnect(), 900);
  }

  /** Poses every vehicle within FLEET.range of `focus` at server time `ms` and moves its colliders, after stepping who yields (world/trafficyield.js). */
  update(ms, focus) {
    const ghost = !!this.ctx.ghost?.(), blink = ms % 760 < 380, R = FLEET.range, cars = Math.round(FLEET.cars * QUALITY.traffic), dt = YIELD.tick * 1000, n = Math.floor(ms / dt);
    if (this.tickN === null || n - this.tickN > 300) {
      for (const s of this.states) Object.assign(s, fresh());
      this.tickN = n;
    }
    if (n > this.tickN) {
      const players = this.players(focus);
      while (this.tickN < n) {
        const t = ++this.tickN * YIELD.tick;
        tick(this.fleet, this.states, t, players, (V) => running(V, t * 1000, this.ctx.busy));
      }
    }
    const since = ms / 1000 - n * YIELD.tick;
    this.items.forEach((it, i) => {
      const st = this.states[i], lag = Math.max(0, st.lag + (1 - st.rate) * since), p = poseAt(it.V, ms / 1000 + it.V.offset - lag, pose), near = !!p && (it.V.bus || it.V.paint < cars) && Math.abs(p.x - focus.x) < R && Math.abs(p.z - focus.z) < R;
      if (!near || it.out === undefined) it.out = running(it.V, ms, this.ctx.busy);
      const on = near && it.out, faded = on && ghost;
      if (on !== it.on || faded !== it.faded) {
        it.on = on;
        it.faded = faded;
        it.root.visible = on;
        it.body.material = faded ? this.ghostMat : this.mat;
        if (it.glass) it.glass.visible = !faded;
        for (const s of it.shapes) s.f = on && !faded ? POST : 0;
        if (!on) it.vx = it.vz = it.beam.on = 0;
      }
      if (!on) return;
      const T = it.T, a = Math.atan2(p.dx, p.dz), y = heightAt(p.x, p.z), h = T.L * 0.42, v = p.speed * st.rate;
      const pitch = Math.atan2(heightAt(p.x - p.dx * h, p.z - p.dz * h) - heightAt(p.x + p.dx * h, p.z + p.dz * h), h * 2);
      Object.assign(it, { x: p.x, z: p.z, y, a, vx: p.dx * v, vz: p.dz * v, push: v < 2 ? YIELD.nudge : 1e9 });
      it.root.position.set(p.x, y - 0.04, p.z);
      it.root.rotation.copy(_e.set(Math.max(-0.15, Math.min(0.15, pitch)), a, 0, 'YXZ'));
      const c = Math.cos(a), s = Math.sin(a);
      it.shapes.forEach((shape, i) => {
        const [ox, oz, , , top] = T.solids[i];
        colliders.move(shape, p.x + ox * c + oz * s, p.z - ox * s + oz * c, c, -s, y - 0.2, y + top);
      });
      const ahead = T.z1 + 5, lx = p.x + p.dx * ahead, lz = p.z + p.dz * ahead;
      Object.assign(it.beam, { x: lx, y: y + 1.2, z: lz, floor: heightAt(lx, lz), on: p.parked ? 0 : 1 });
      if (it.empty) it.body.geometry = p.parked ? it.empty : it.full;
      it.left.visible = p.signal < 0 && blink;
      it.right.visible = p.signal > 0 && blink;
      it.tail.emissiveIntensity = p.parked ? 0 : this.night * 0.7 + (p.braking || p.back || st.rate < 0.9 ? 1.6 : 0);
      if (it.sign && it.sign.material !== it.signs[p.sign]) it.sign.material = it.side.material = it.signs[p.sign];
      if (st.held > YIELD.horn && ms - (it.honked || 0) > 4000) {
        it.honked = ms;
        this.honk(it, focus);
      }
    });
  }

  /** Night level from the sky (0 by day, 1 at night), for the tail lights. Headlights light the road through render/emitters.js. */
  light(day) {
    this.night = Math.max(0, Math.min(1, 1 - day * 1.4));
  }

  /** Vehicles on the map near the player, for what bumps into them. */
  moving() {
    return this.ctx.ghost?.() ? [] : this.items.filter((it) => it.on);
  }

  /** Calls fn for each vehicle on the map within `r` metres of (x, z). */
  near(x, z, r, fn) {
    if (this.ctx.ghost?.()) return;
    for (const it of this.items) if (it.on && Math.abs(it.x - x) < r + it.T.L / 2 && Math.abs(it.z - z) < r + it.T.L / 2) fn(it);
  }

  /** The next bus at the stop at (x, z) at server time `ms`: its line, sign, and seconds until it pulls in (0 while it is there). */
  next(x, z, ms) {
    let best = null;
    for (const [i, it] of this.items.entries()) {
      const t = ms / 1000 - this.states[i].lag;
      for (const s of it.stops) {
        if (Math.abs(s.x - x) > AT_STOP || Math.abs(s.z - z) > AT_STOP) continue;
        const since = (((t - s.at) % this.period) + this.period) % this.period, wait = since < s.until - s.at ? 0 : this.period - since;
        if (!best || wait < best.wait) best = { line: it.V.line, to: s.sign === 'out' ? it.V.to : 'UBC', wait, left: wait ? 0 : s.until - s.at - since };
      }
    }
    return best;
  }
}

