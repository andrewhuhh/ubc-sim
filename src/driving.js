import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { colliders, SOLID, BIKE_STEP } from './colliders.js';
import { bindings as K } from './bindings.js';

const SPEC = {
  car: { top: 22, acc: 6, brake: 12, rev: 6, revAcc: 4, steer: 0.6, v0: 8, grip: 9, camDist: 7, camH: 2.1, engine: [42, 7.5], horn: [392, 494], label: 'Drive' },
  bus: { top: 14, acc: 2.8, brake: 6.5, rev: 4, revAcc: 2, steer: 0.5, v0: 6, grip: 7, camDist: 15, camH: 4.6, engine: [30, 5], horn: [262, 330], label: 'Drive bus' },
};
const MAX_MOVE = 0.25;
const REACH = 1.7;
const GRAVITY = 22;
const tmp = new THREE.Vector3();

export class Driving {
  constructor(ctx) {
    this.ctx = ctx;
    this.it = null;
    this.S = null;
    this.vx = this.vz = this.vy = 0;
    this.steer = 0;
    this.speed = 0;
    this.spin = 0;
    this.cand = null;
    this.candD = Infinity;
    this.checkedAt = 0;
    this.net = [0, 0, 0, 0, 0];
    this.remote = new Map();
    this.engine = null;
    this.hornNode = null;
    for (const T of ctx.vehicles.kinds) {
      const r = T.W / 2, n = Math.max(2, Math.ceil((T.z1 - T.z0 - 2 * r) / r) + 1);
      T.circles = Array.from({ length: n }, (_, i) => T.z0 + r + ((T.z1 - T.z0 - 2 * r) * i) / (n - 1));
      T.door = [T.W / 2 + 0.55, T.seat[1]];
      T.wheels ??= T.axles;
    }
  }

  spec(it) {
    return it.T.kind === 'bus' ? SPEC.bus : SPEC.car;
  }

  local(it, lx, lz, out) {
    const c = Math.cos(it.a), s = Math.sin(it.a);
    return out.set(it.x + lx * c + lz * s, it.y, it.z - lx * s + lz * c);
  }

  scan() {
    const { player: P, vehicles } = this.ctx;
    this.cand = null;
    this.candD = Infinity;
    if (P.driving || P.riding || P.swimming || P.seat || !P.grounded || this.ctx.busy()) return;
    let best = null, bd = REACH;
    vehicles.near(P.pos.x, P.pos.z, (it) => {
      if (it.driver || Math.abs(it.y - P.pos.y) > 1.6) return;
      const p = this.local(it, it.T.door[0], it.T.door[1], tmp), dd = Math.hypot(p.x - P.pos.x, p.z - P.pos.z);
      if (dd < bd) { bd = dd; best = it; }
    });
    this.cand = best;
    this.candD = bd;
  }

  get dist() {
    const now = performance.now();
    if (now - this.checkedAt > 120) {
      this.checkedAt = now;
      this.scan();
    }
    return this.cand ? this.candD : Infinity;
  }

  get prompt() {
    if (this.it) return K.hint('interact') + ' Get out';
    return this.dist < Infinity ? K.hint('interact') + ' ' + this.spec(this.cand).label : '';
  }

  press() {
    if (this.it) return this.exit();
    this.checkedAt = 0;
    if (this.dist === Infinity) return false;
    this.enter(this.cand);
    return true;
  }

  enter(it) {
    const { player: P, avatar, paintball, onEnter } = this.ctx;
    this.it = it;
    this.S = this.spec(it);
    it.driver = 'self';
    this.vx = this.vz = this.vy = 0;
    this.steer = this.speed = 0;
    P.driving = this;
    P.vel.set(0, 0, 0);
    if (paintball.active) paintball.toggle(false);
    onEnter?.();
    this.net[0] = it.slot;
    this.net[1] = this.ctx.vehicles.kinds.indexOf(it.T);
    this.net[2] = it.paint;
    this.sync(0);
    this.ctx.sound.land?.(0.3, 'indoor');
    avatar.root.rotation.set(0, it.a, 0);
  }

  exit() {
    const { player: P, physics, vehicles, open } = this.ctx;
    const it = this.it;
    if (!it) return false;
    this.horn(false);
    vehicles.solid(it, true);
    vehicles.pose(it);
    const T = it.T, spots = [[T.door[0], T.door[1]], [-T.door[0], T.door[1]], [0, T.z1 + 0.8], [0, T.z0 - 0.8], [T.door[0] + 1, T.door[1]]];
    let pick = null;
    for (const [lx, lz] of spots) {
      const p = this.local(it, lx, lz, new THREE.Vector3());
      p.y = physics.groundAt(p.x, p.z, it.y + 0.6, heightAt(p.x, p.z));
      if (!open(p.x, p.z)) continue;
      tmp.copy(p);
      physics.resolve(tmp, 0.4, 1.7);
      if (Math.abs(tmp.x - p.x) + Math.abs(tmp.z - p.z) < 1e-4) { pick = p; break; }
      pick ??= tmp.clone();
    }
    if (!pick) {
      pick = this.local(it, T.door[0], T.door[1], new THREE.Vector3());
      physics.resolve(pick, 0.4, 1.7);
      pick.y = physics.groundAt(pick.x, pick.z, it.y + 0.6, heightAt(pick.x, pick.z));
    }
    P.pos.copy(pick);
    P.vel.set(0, 0, 0);
    P.heading = it.a;
    P.grounded = true;
    P.air = 0;
    P.driving = null;
    it.driver = null;
    this.it = this.S = null;
    this.speed = 0;
    this.checkedAt = 0;
    this.engineOff();
    return true;
  }

  step(dt, fwd, side, hand) {
    const it = this.it;
    if (!it) return false;
    const { vehicles } = this.ctx;
    vehicles.solid(it, false);
    const n = Math.min(12, Math.max(1, Math.ceil((Math.hypot(this.vx, this.vz) * dt) / MAX_MOVE)));
    for (let i = 0; i < n; i++) this.integrate(dt / n, fwd, side, hand);
    this.ground(dt);
    vehicles.solid(it, true);
    vehicles.pose(it);
    this.sync(dt);
    return true;
  }

  integrate(dt, fwd, side, hand) {
    const it = this.it, S = this.S, T = it.T, { physics } = this.ctx;
    const fx = Math.sin(it.a), fz = Math.cos(it.a), lx = Math.cos(it.a), lz = -Math.sin(it.a);
    let vl = this.vx * fx + this.vz * fz, vs = this.vx * lx + this.vz * lz;
    const grounded = this.vy === 0;
    if (grounded) {
      if (fwd > 0) vl = vl < -0.3 ? Math.min(0, vl + S.brake * fwd * dt) : Math.min(Math.max(vl, S.top * fwd), vl + S.acc * fwd * Math.max(0.25, 1 - vl / S.top) * dt);
      else if (fwd < 0) vl = vl > 0.3 ? Math.max(0, vl + S.brake * fwd * dt) : Math.max(Math.min(vl, S.rev * fwd), vl + S.revAcc * fwd * dt);
      else vl -= Math.sign(vl) * Math.min(Math.abs(vl), (0.8 + 0.012 * vl * vl) * dt);
      if (hand) vl -= Math.sign(vl) * Math.min(Math.abs(vl), 5 * dt);
      vl += 9.8 * Math.sin(it.pitch) * 0.7 * dt;
      vs *= Math.exp(-(hand ? 1.4 : S.grip) * dt);
    }
    const goal = (side * S.steer) / (1 + (vl / S.v0) ** 2);
    this.steer += (goal - this.steer) * (1 - Math.exp(-10 * dt));
    const wb = T.axles[0] - T.axles[1], w = grounded ? (-vl * Math.tan(this.steer) / wb) * (hand ? 1.4 : 1) : 0;
    this.vx = fx * vl + lx * vs;
    this.vz = fz * vl + lz * vs;
    const ra = T.axles[1], px = it.x, pz = it.z;
    const rx = it.x + fx * ra + this.vx * dt, rz = it.z + fz * ra + this.vz * dt;
    it.a += w * dt;
    it.x = rx - Math.sin(it.a) * ra;
    it.z = rz - Math.cos(it.a) * ra;
    this.collide(physics, T);
    if (!this.allowed(px, pz)) {
      it.x = px;
      it.z = pz;
      this.vx = this.vz = 0;
    }
  }

  collide(physics, T) {
    const it = this.it, r = T.W / 2;
    this.hit = null;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      const fx = Math.sin(it.a), fz = Math.cos(it.a);
      for (const oz of T.circles) {
        const cx = it.x + fx * oz, cz = it.z + fz * oz;
        tmp.set(cx, it.y + 0.05, cz);
        if (!this.walls(physics, tmp, r, T.H)) continue;
        moved = this.push(tmp.x - cx, tmp.z - cz) || moved;
      }
      moved = this.props(T) || moved;
      if (!moved) break;
    }
  }

  walls(physics, pos, r, height) {
    let hit = false;
    physics.query(pos.x - r, pos.z - r, pos.x + r, pos.z + r, (b) => {
      if (b.open || pos.y >= b.H - 0.6 || pos.y + height <= b.m) return;
      const [cx, cz, d2] = physics.closest(b, pos.x, pos.z);
      const inside = physics.contains(b, pos.x, pos.z);
      if (!inside && d2 >= r * r) return;
      const d = Math.sqrt(d2);
      if (d < 1e-6) return;
      const nx = inside ? (cx - pos.x) / d : (pos.x - cx) / d, nz = inside ? (cz - pos.z) / d : (pos.z - cz) / d;
      pos.x = cx + nx * r;
      pos.z = cz + nz * r;
      this.hit = b;
      hit = true;
    });
    for (const e of physics.extra) if (e.resolve(pos, r, height)) hit = true;
    return hit;
  }

  props(T) {
    const it = this.it, C = colliders, ux = Math.cos(it.a), uz = -Math.sin(it.a), fx = -uz, fz = ux;
    const hx = T.W / 2, hz = (T.z1 - T.z0) / 2, mz = (T.z1 + T.z0) / 2, cx = it.x + fx * mz, cz = it.z + fz * mz;
    const ex = Math.abs(ux) * hx + Math.abs(fx) * hz, ez = Math.abs(uz) * hx + Math.abs(fz) * hz;
    const n = C.gather(cx - ex, cz - ez, cx + ex, cz + ez, SOLID), buf = C.buf, lo = it.y + BIKE_STEP + 0.05, hi = it.y + T.H;
    let moved = false;
    for (let i = 0; i < n; i++) {
      const s = buf[i];
      if (s.y1 <= lo || s.y0 >= hi) continue;
      const dx = s.x - cx, dz = s.z - cz;
      let px = 0, pz = 0;
      if (s.k === 1) {
        const lx = dx * ux + dz * uz, lz = dx * fx + dz * fz, qx = Math.max(-hx, Math.min(hx, lx)), qz = Math.max(-hz, Math.min(hz, lz));
        const ox = lx - qx, oz = lz - qz, d2 = ox * ox + oz * oz;
        let nx, nz, depth;
        if (d2 > 1e-9) {
          if (d2 >= s.r * s.r) continue;
          const d = Math.sqrt(d2);
          nx = -ox / d; nz = -oz / d; depth = s.r - d;
        } else if (hx - Math.abs(lx) < hz - Math.abs(lz)) {
          nx = lx > 0 ? -1 : 1; nz = 0; depth = hx - Math.abs(lx) + s.r;
        } else {
          nx = 0; nz = lz > 0 ? -1 : 1; depth = hz - Math.abs(lz) + s.r;
        }
        px = (ux * nx + fx * nz) * depth;
        pz = (uz * nx + fz * nz) * depth;
      } else {
        const vx = s.ux, vz = s.uz, wx = -s.uz, wz = s.ux;
        let best = Infinity, bx = 0, bz = 0;
        for (let k = 0; k < 4; k++) {
          const ax = k === 0 ? ux : k === 1 ? fx : k === 2 ? vx : wx, az = k === 0 ? uz : k === 1 ? fz : k === 2 ? vz : wz;
          const ra = hx * Math.abs(ux * ax + uz * az) + hz * Math.abs(fx * ax + fz * az);
          const rb = s.hx * Math.abs(vx * ax + vz * az) + s.hz * Math.abs(wx * ax + wz * az);
          const dist = dx * ax + dz * az, o = ra + rb - Math.abs(dist);
          if (o <= 0) { best = -1; break; }
          if (o < best) { best = o; bx = dist > 0 ? -ax : ax; bz = dist > 0 ? -az : az; }
        }
        if (best <= 0) continue;
        px = bx * best;
        pz = bz * best;
      }
      if (this.push(px * 1.001, pz * 1.001)) {
        this.hit = s;
        moved = true;
      }
    }
    return moved;
  }

  push(dx, dz) {
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) return false;
    const it = this.it;
    it.x += dx;
    it.z += dz;
    const nx = dx / d, nz = dz / d, vn = this.vx * nx + this.vz * nz;
    if (vn < 0) {
      this.vx -= 1.2 * vn * nx;
      this.vz -= 1.2 * vn * nz;
      if (-vn > 3) this.bump(-vn);
    }
    return true;
  }

  allowed(px, pz) {
    const it = this.it, T = it.T, { bounds, wet, people } = this.ctx;
    const [minX, minZ, maxX, maxZ] = bounds;
    if (it.x < minX + 5 || it.x > maxX - 5 || it.z < minZ + 5 || it.z > maxZ - 5) return false;
    const fx = Math.sin(it.a), fz = Math.cos(it.a);
    for (const oz of [T.z1 - 0.3, 0, T.z0 + 0.3]) if (wet(it.x + fx * oz, it.z + fz * oz)) return this.warn(), false;
    const c = Math.cos(it.a), s = Math.sin(it.a), hx = T.W / 2 + 0.35, hz = (T.z1 - T.z0) / 2 + 0.35, mz = (T.z1 + T.z0) / 2;
    const inside = (x, z, ox, oz) => {
      const dx = x - ox, dz = z - oz, lx = dx * c - dz * s, lz = dx * s + dz * c - mz;
      return Math.abs(lx) < hx && Math.abs(lz) < hz ? lx * lx + lz * lz : -1;
    };
    let hit = false;
    people((x, y, z) => {
      if (hit || Math.abs(y - it.y) > 2.5) return;
      const now = inside(x, z, it.x, it.z);
      if (now < 0) return;
      const before = inside(x, z, px, pz);
      hit = before < 0 || now < before;
    });
    return !hit;
  }

  warn() {
    const now = performance.now();
    if (now - (this.warnAt || 0) < 2500) return;
    this.warnAt = now;
    this.ctx.toast(this.it.T.kind === 'bus' ? 'Buses do not float.' : 'That is water. The car stays dry.', 1500);
  }

  ground(dt) {
    const it = this.it, T = it.T, { physics } = this.ctx;
    const c = Math.cos(it.a), s = Math.sin(it.a), hx = T.track / 2;
    let front = 0, rear = 0, left = 0, right = 0;
    for (let k = 0; k < 4; k++) {
      const lx = k & 1 ? -hx : hx, lz = k < 2 ? T.wheels[0] : T.wheels[1];
      const x = it.x + lx * c + lz * s, z = it.z - lx * s + lz * c;
      const h = physics.groundAt(x, z, it.y - 0.15, heightAt(x, z));
      if (k < 2) front += h / 2; else rear += h / 2;
      if (k & 1) right += h / 2; else left += h / 2;
    }
    const target = (front + rear) / 2, wb = T.wheels[0] - T.wheels[1];
    const speed = Math.hypot(this.vx, this.vz);
    if (it.y <= target + 0.05 + speed * dt * 0.6) {
      it.y = target;
      this.vy = 0;
    } else {
      this.vy -= GRAVITY * dt;
      it.y = Math.max(target, it.y + this.vy * dt);
      if (it.y === target) this.vy = 0;
    }
    const k = 1 - Math.exp(-10 * dt);
    if (this.vy === 0) {
      it.pitch += (Math.atan2(rear - front, wb) - it.pitch) * k;
      it.roll += (Math.atan2(left - right, T.track) - it.roll) * k;
    }
    this.speed = this.vx * Math.sin(it.a) + this.vz * Math.cos(it.a);
  }

  sync(dt) {
    const it = this.it, T = it.T, { player: P, avatar } = this.ctx;
    const p = this.local(it, T.seat[0], T.seat[1], tmp);
    P.pos.set(p.x, it.y + T.seat[2], p.z);
    P.vel.set(this.vx, this.vy, this.vz);
    P.heading = it.a;
    P.grounded = true;
    P.air = 0;
    P.climbing = P.swimming = false;
    avatar.animate(dt, 'sit', 0, { vy: 0 });
    avatar.root.position.copy(P.pos);
    avatar.root.rotation.set(0, it.a, 0);
    this.net[3] = Math.round(it.pitch * 100) / 100;
    this.net[4] = Math.round(it.roll * 100) / 100;
  }

  bump(v) {
    const { sound } = this.ctx;
    if (!sound.live() || performance.now() - (this.bumpAt || 0) < 250) return;
    this.bumpAt = performance.now();
    sound.thump(sound.ctx.currentTime, this.it.T.kind === 'bus' ? 55 : 80, Math.min(0.5, 0.08 + v * 0.03), 0.25, sound.out(0));
  }

  audio(dt, throttle) {
    const { sound } = this.ctx;
    if (!this.it || !sound.live()) return this.engineOff();
    const ac = sound.ctx, t = ac.currentTime, [base, k] = this.S.engine;
    if (!this.engine) {
      const out = sound.out(0), g = ac.createGain(), f = ac.createBiquadFilter(), a = ac.createOscillator(), b = ac.createOscillator();
      a.type = 'sawtooth';
      b.type = 'square';
      f.type = 'lowpass';
      f.Q.value = 2;
      g.gain.value = 0;
      a.connect(f);
      b.connect(f);
      f.connect(g).connect(out);
      a.start();
      b.start();
      this.engine = { a, b, f, g, out };
    }
    const e = this.engine, v = Math.abs(this.speed), gear = this.S === SPEC.bus ? v : v % 7.5 + v * 0.35;
    const freq = base + gear * k;
    e.a.frequency.setTargetAtTime(freq, t, 0.08);
    e.b.frequency.setTargetAtTime(freq * 0.501, t, 0.08);
    e.f.frequency.setTargetAtTime(220 + freq * 5 + throttle * 600, t, 0.1);
    e.g.gain.setTargetAtTime(0.035 + throttle * 0.035 + Math.min(0.03, v * 0.002), t, 0.1);
  }

  engineOff() {
    const e = this.engine;
    if (!e) return;
    this.engine = null;
    const t = e.a.context.currentTime;
    e.g.gain.setTargetAtTime(0, t, 0.08);
    e.a.stop(t + 0.5);
    e.b.stop(t + 0.5);
    setTimeout(() => e.out.disconnect(), 700);
  }

  horn(on) {
    const { sound } = this.ctx;
    if (this.hornNode) {
      const h = this.hornNode, t = h.g.context.currentTime;
      this.hornNode = null;
      h.g.gain.setTargetAtTime(0, t, 0.03);
      for (const o of h.o) o.stop(t + 0.2);
      setTimeout(() => h.out.disconnect(), 400);
    }
    if (!on || !this.it || !sound.live()) return;
    const ac = sound.ctx, t = ac.currentTime, out = sound.out(0), g = ac.createGain(), f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    f.Q.value = 0.8;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.02);
    const o = this.S.horn.map((hz) => {
      const osc = ac.createOscillator();
      osc.type = 'square';
      osc.frequency.value = hz;
      osc.connect(f);
      osc.start(t);
      osc.stop(t + 3);
      return osc;
    });
    f.connect(g).connect(out);
    this.hornNode = { o, g, out };
  }

  syncRemote(peers) {
    const { vehicles } = this.ctx;
    for (const [id, it] of this.remote) {
      const s = peers.get(id)?.state;
      if (s?.mode === 'drive' && s.drive?.[0] === it.slot) continue;
      it.driver = null;
      this.remote.delete(id);
    }
    for (const [id, peer] of peers) {
      const s = peer.state, d = s?.drive;
      if (s?.mode !== 'drive' || !d) continue;
      const it = vehicles.items[d[0]];
      if (!it || vehicles.kinds[d[1]] !== it.T || it.paint !== d[2] || it.driver === 'self') continue;
      if (!it.driver) {
        it.driver = id;
        this.remote.set(id, it);
      }
      const c = Math.cos(s.heading), sn = Math.sin(s.heading), [sx, sz, sy] = it.T.seat;
      it.a = s.heading;
      it.x = s.x - sx * c - sz * sn;
      it.z = s.z + sx * sn - sz * c;
      it.y = s.y - sy;
      it.pitch = Number(d[3]) || 0;
      it.roll = Number(d[4]) || 0;
      vehicles.pose(it);
    }
  }
}
