import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { colliders, POST } from './colliders.js';
import { vehicleGeometry } from './vehicles.js';
import { bake } from './furniture.js';
import { paintMaterial, readable } from '../render/paint.js';
import { FLEET } from './trafficdata.js';
import { planTraffic, poseNow, stopsOf } from './trafficplan.js';

const AT_STOP = 30;
const _e = new THREE.Euler(0, 0, 0, 'YXZ'), pose = {}, I = new THREE.Matrix4(), WHITE = new THREE.Color('#ffffff');
const lamps = (boxes) => bake(boxes.map((g) => [g, I, WHITE]));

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

function poolTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d'), grad = g.createRadialGradient(32, 120, 4, 32, 70, 70);
  grad.addColorStop(0, 'rgba(255,240,200,0.9)');
  grad.addColorStop(0.5, 'rgba(255,236,190,0.35)');
  grad.addColorStop(1, 'rgba(255,236,190,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 128);
  return new THREE.CanvasTexture(c);
}

/**
 * Buses and cars on a timetable (world/trafficplan.js): every client poses them from the server's clock, so they
 * agree with nothing sent. They are kinematic: solid colliders other things bump into, never pushed themselves.
 * Buses stop at the campus stops their line serves; `next` tells the bus stops which one pulls in next.
 */
export class Traffic {
  constructor(ctx) {
    this.ctx = ctx;
    const { fleet, period } = planTraffic(ctx.data);
    this.period = period;
    const [mat, glassMat] = ctx.vehicles.materials;
    const head = readable(paintMaterial(new THREE.MeshStandardMaterial({ color: '#f6f2de', roughness: 0.3 })), 3);
    this.amber = paintMaterial(new THREE.MeshStandardMaterial({ color: '#ffa424', emissive: '#ff9a1a', emissiveIntensity: 2.2 }));
    this.pool = new THREE.MeshBasicMaterial({ map: poolTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2 });
    this.materials = [head, this.amber];
    const geos = new Map(), signs = new Map();
    const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const lamp = new Map();
    this.items = fleet.map((V, i) => {
      const T = ctx.vehicles.kinds.find((k) => k.kind === V.kind), paint = V.bus ? 0 : (V.paint * 3 + 1) % T.paints.length, key = T.kind + paint;
      if (!geos.has(key)) geos.set(key, vehicleGeometry(T, T.paints[paint]));
      const g = geos.get(key), root = new THREE.Group(), hw = T.W / 2, ly = V.bus ? 0.78 : 0.62, f = T.z1, r = T.z0;
      root.add(new THREE.Mesh(g.geo, mat));
      if (g.glass) root.add(Object.assign(new THREE.Mesh(g.glass, glassMat), { renderOrder: 2 }));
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
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 11).rotateX(-Math.PI / 2).translate(0, 0.12, f + 5.2), this.pool);
      pool.renderOrder = 3;
      root.add(pool);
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
      const it = { T, V, root, left, right, tail, pool, sign, side, signs: V.bus && { out: signs.get(V.line + 'out'), in: signs.get(V.line + 'in') }, x: 0, z: 0, y: 0, a: 0, vx: 0, vz: 0, on: false, kinematic: true, shapes: [], stops: V.bus ? stopsOf(V) : [] };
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
  update(ms, focus) {
    const blink = ms % 760 < 380, R = FLEET.range;
    for (const it of this.items) {
      const p = poseNow(it.V, ms, pose), on = !!p && Math.abs(p.x - focus.x) < R && Math.abs(p.z - focus.z) < R;
      if (on !== it.on) {
        it.on = on;
        it.root.visible = on;
        for (const s of it.shapes) s.f = on ? POST : 0;
        if (!on) it.vx = it.vz = 0;
      }
      if (!on) continue;
      const T = it.T, a = Math.atan2(p.dx, p.dz), y = heightAt(p.x, p.z), h = T.L * 0.42;
      const pitch = Math.atan2(heightAt(p.x - p.dx * h, p.z - p.dz * h) - heightAt(p.x + p.dx * h, p.z + p.dz * h), h * 2);
      Object.assign(it, { x: p.x, z: p.z, y, a, vx: p.dx * p.speed, vz: p.dz * p.speed });
      it.root.position.set(p.x, y - 0.04, p.z);
      it.root.rotation.copy(_e.set(Math.max(-0.15, Math.min(0.15, pitch)), a, 0, 'YXZ'));
      const c = Math.cos(a), s = Math.sin(a);
      it.shapes.forEach((shape, i) => {
        const [ox, oz, , , top] = T.solids[i];
        colliders.move(shape, p.x + ox * c + oz * s, p.z - ox * s + oz * c, c, -s, y - 0.2, y + top);
      });
      it.left.visible = p.signal < 0 && blink;
      it.right.visible = p.signal > 0 && blink;
      it.tail.emissiveIntensity = this.night * 0.7 + (p.braking ? 1.6 : 0);
      if (it.sign && it.sign.material !== it.signs[p.sign]) it.sign.material = it.side.material = it.signs[p.sign];
    }
  }

  /** Night level from the sky (0 by day, 1 at night): the headlight pools on the road. */
  light(day) {
    this.night = Math.max(0, Math.min(1, 1 - day * 1.4));
    this.pool.opacity = this.night * 0.55;
    this.pool.visible = this.night > 0.02;
  }

  /** Vehicles on the map near the player, for what bumps into them. */
  moving() {
    return this.items.filter((it) => it.on);
  }

  /** Calls fn for each vehicle on the map within `r` metres of (x, z). */
  near(x, z, r, fn) {
    for (const it of this.items) if (it.on && Math.abs(it.x - x) < r + it.T.L / 2 && Math.abs(it.z - z) < r + it.T.L / 2) fn(it);
  }

  /** The next bus at the stop at (x, z) at server time `ms`: its line, sign, and seconds until it pulls in (0 while it is there). */
  next(x, z, ms) {
    const t = ms / 1000;
    let best = null;
    for (const it of this.items) {
      for (const s of it.stops) {
        if (Math.abs(s.x - x) > AT_STOP || Math.abs(s.z - z) > AT_STOP) continue;
        const since = (((t - s.at) % this.period) + this.period) % this.period, wait = since < s.until - s.at ? 0 : this.period - since;
        if (!best || wait < best.wait) best = { line: it.V.line, to: s.sign === 'out' ? it.V.to : 'UBC', wait, left: wait ? 0 : s.until - s.at - since };
      }
    }
    return best;
  }
}

