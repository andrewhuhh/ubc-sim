import * as THREE from 'three';
import { GROUND, WATER_LEVEL } from './world.js';
import { heightAt, normalAt } from './terrain.js';
import { treeShape } from './trees.js';
import { colliders } from './colliders.js';

export const GRAVITY = 12;
const STEP = 0.3;
const TREE_CELL = 20;

function treeShapes(trees) {
  const grid = new Map();
  for (const t of trees) {
    const shape = treeShape(t, heightAt(t[0], t[1]) + GROUND);
    shape.top = shape.cone ? shape.y1 : shape.cy + shape.ry;
    const R = shape.cone ? shape.r : shape.rx;
    for (let ix = Math.floor((t[0] - R) / TREE_CELL); ix <= Math.floor((t[0] + R) / TREE_CELL); ix++) {
      for (let iz = Math.floor((t[1] - R) / TREE_CELL); iz <= Math.floor((t[1] + R) / TREE_CELL); iz++) {
        const key = ix * 100000 + iz;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(shape);
      }
    }
  }
  return grid;
}

export class WorldTrace {
  constructor({ physics, trees }) {
    this.physics = physics;
    this.trees = treeShapes(trees);
    this.p = new THREE.Vector3();
    this.q = new THREE.Vector3();
  }

  tree(p) {
    const list = this.trees.get(Math.floor(p.x / TREE_CELL) * 100000 + Math.floor(p.z / TREE_CELL));
    if (!list) return null;
    for (const s of list) {
      if (p.y > s.top) continue;
      const dx = p.x - s.x, dz = p.z - s.z, d2 = dx * dx + dz * dz;
      if (s.cone) {
        if (p.y < s.y0) { if (d2 < s.trunk * s.trunk) return s; continue; }
        const rr = s.r * (s.y1 - p.y) / (s.y1 - s.y0);
        if (d2 < rr * rr) return s;
      } else {
        const dy = (p.y - s.cy) / s.ry;
        if (d2 / (s.rx * s.rx) + dy * dy < 1) return s;
        if (p.y < s.cy && d2 < s.trunk * s.trunk) return s;
      }
    }
    return null;
  }

  building(p) {
    let hit = null;
    this.physics.query(p.x, p.z, p.x, p.z, (b) => {
      if (!hit && !b.open && p.y <= b.top && p.y >= b.m && this.physics.contains(b, p.x, p.z)) hit = b;
    });
    return hit;
  }

  probe(p) {
    const g = heightAt(p.x, p.z) + GROUND + 0.02;
    if (p.y <= Math.max(g, WATER_LEVEL)) return g > WATER_LEVEL ? { kind: 'ground', y: g } : { kind: 'water', y: WATER_LEVEL };
    const b = this.building(p);
    if (b) return { kind: 'building', b };
    if (this.physics.interiors?.blocked(p.x, p.y, p.z)) return { kind: 'solid' };
    const t = this.tree(p);
    if (t) return { kind: 'tree', t };
    return null;
  }

  wallNormal(b, x, z, out) {
    let best = Infinity;
    for (const r of b.rings) {
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        const ax = r[j], az = r[j + 1], dx = r[i] - ax, dz = r[i + 1] - az;
        const l2 = dx * dx + dz * dz || 1e-9;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const d2 = (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2;
        if (d2 < best) { best = d2; out.set(-dz, 0, dx); }
      }
    }
    return out.normalize();
  }

  trace(a, b) {
    const len = a.distanceTo(b);
    const n = Math.max(1, Math.ceil(len / STEP));
    const { p, q } = this;
    const near = colliders.ray(a, b), h = colliders.hit;
    const prop = () => ({ kind: 'prop', shape: h.shape, point: new THREE.Vector3().lerpVectors(a, b, near), normal: new THREE.Vector3(h.nx, h.ny, h.nz), t: near });
    let prev = 0, found = null;
    for (let i = 1; i <= n; i++) {
      if (prev >= near) return prop();
      p.lerpVectors(a, b, i / n);
      found = this.probe(p);
      if (found) {
        let lo = prev, hi = i / n;
        for (let k = 0; k < 7; k++) {
          const mid = (lo + hi) / 2;
          p.lerpVectors(a, b, mid);
          if (this.probe(p)) hi = mid; else lo = mid;
        }
        if (near < hi) return prop();
        p.lerpVectors(a, b, hi);
        q.lerpVectors(a, b, lo);
        found = this.probe(p) || found;
        return this.surface(found, p.clone(), q, hi, b.clone().sub(a));
      }
      prev = i / n;
    }
    return near < 1 ? prop() : null;
  }

  surface(hit, point, before, t, dir) {
    const normal = new THREE.Vector3(0, 1, 0);
    if (hit.kind === 'ground') normalAt(point.x, point.z, normal);
    if (hit.kind === 'ground' || hit.kind === 'water') point.y = hit.y;
    else if (hit.kind === 'building') {
      const b = hit.b;
      if (before.y >= b.top - 0.02) point.y = b.top;
      else if (before.y <= b.m + 0.02) normal.set(0, -1, 0);
      else {
        this.wallNormal(b, point.x, point.z, normal);
        if (normal.x * (before.x - point.x) + normal.z * (before.z - point.z) < 0) normal.negate();
        if (normal.dot(dir) > 0) normal.negate();
      }
    } else if (hit.kind === 'solid') {
      if (Math.abs(dir.y) > 0.7) normal.set(0, -Math.sign(dir.y), 0);
      else normal.copy(dir).negate().setY(0).normalize();
    } else {
      const s = hit.t;
      if (s.cone) normal.set(point.x - s.x, s.r / (s.y1 - s.y0) * Math.hypot(point.x - s.x, point.z - s.z), point.z - s.z);
      else normal.set((point.x - s.x) / (s.rx * s.rx), (point.y - s.cy) / (s.ry * s.ry), (point.z - s.z) / (s.rx * s.rx));
      if (normal.lengthSq() < 1e-6) normal.copy(dir).negate();
      normal.normalize();
    }
    return { kind: hit.kind, point, normal, t };
  }
}

export function traceTarget(a, b, target, pad = 0) {
  const c = target.position;
  if (c.y < -1000) return null;
  const dx = b.x - a.x, dz = b.z - a.z, fx = a.x - c.x, fz = a.z - c.z;
  const r = target.radius + pad;
  const A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), C = fx * fx + fz * fz - r * r;
  let t;
  if (C <= 0) t = 0;
  else {
    if (A < 1e-9) return null;
    const disc = B * B - 4 * A * C;
    if (disc < 0) return null;
    t = (-B - Math.sqrt(disc)) / (2 * A);
    if (t < 0 || t > 1) return null;
  }
  const y = a.y + (b.y - a.y) * t;
  if (y < c.y - pad || y > c.y + target.height + pad) return null;
  const point = new THREE.Vector3(a.x + dx * t, y, a.z + dz * t);
  const normal = new THREE.Vector3(point.x - c.x, 0, point.z - c.z);
  if (normal.lengthSq() < 1e-6) normal.set(-dx, 0, -dz);
  return { kind: 'target', target, point, normal: normal.normalize(), t };
}

export class Balls {
  constructor(scene, paint, cap = 128) {
    this.cap = cap;
    this.list = [];
    const mat = paint(new THREE.MeshStandardMaterial({ roughness: 0.25, emissive: '#ffffff', emissiveIntensity: 0.12 }));
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.06, 1), mat, cap);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new THREE.Color());
    this.trail = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1, 1, 6, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false }),
      cap,
    );
    this.trail.count = 0;
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 3;
    this.trail.setColorAt(0, new THREE.Color());
    scene.add(this.mesh, this.trail);
    this.m4 = new THREE.Matrix4();
    this.qt = new THREE.Quaternion();
    this.s = new THREE.Vector3();
    this.d = new THREE.Vector3();
    this.c = new THREE.Color();
    this.a = new THREE.Vector3();
  }

  spawn(ball) {
    if (this.list.length >= this.cap) this.list.shift();
    ball.age = 0;
    ball.from ??= ball.pos.clone();
    ball.start ??= ball.pos.clone();
    this.list.push(ball);
    return ball;
  }

  remove(fn) {
    this.list = this.list.filter((b) => !fn(b));
  }

  step(dt, trace, onHit) {
    const { a } = this;
    this.list = this.list.filter((ball) => {
      ball.age += dt;
      if (ball.age > 6) return false;
      a.copy(ball.from || ball.pos);
      ball.from = null;
      ball.vel.y -= GRAVITY * (ball.g ?? 1) * dt;
      ball.vel.multiplyScalar(Math.exp(-(ball.drag ?? 0.06) * dt));
      ball.pos.addScaledVector(ball.vel, dt);
      const hit = trace(ball, a, ball.pos);
      if (!hit) return true;
      onHit(ball, hit);
      return false;
    });
    const Zf = new THREE.Vector3(0, 0, 1);
    this.list.forEach((ball, i) => {
      const sp = ball.vel.length();
      this.qt.setFromUnitVectors(Zf, this.d.copy(ball.vel).divideScalar(sp || 1));
      const size = ball.size ?? 1;
      this.s.set(size, size, size * (1 + Math.min(2.2, sp * 0.02)));
      this.m4.compose(ball.pos, this.qt, this.s);
      this.mesh.setMatrixAt(i, this.m4);
      this.mesh.setColorAt(i, this.c.set(ball.color));
      const len = Math.min(ball.pos.distanceTo(ball.start), sp * 0.04, 7);
      this.qt.setFromUnitVectors(Zf, this.d.negate());
      this.s.set(0.032 * size, 0.032 * size, Math.max(0.001, len));
      this.m4.compose(ball.pos, this.qt, this.s);
      this.trail.setMatrixAt(i, this.m4);
      this.trail.setColorAt(i, this.c);
    });
    this.mesh.count = this.trail.count = this.list.length;
    this.mesh.instanceMatrix.needsUpdate = this.trail.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = this.trail.instanceColor.needsUpdate = true;
  }
}
