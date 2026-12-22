import * as THREE from 'three';
import { INGREDIENT, PICKS_MAX } from './bigwaydata.js';

/**
 * A bowl at Big Way Hot Pot: a steel bowl holding a piece or five of each tongful, then broth. One mesh whose buffer is
 * made once at its largest and rewritten as it fills, so filling, cooking and eating make nothing new. The bowl stands
 * on y = 0.
 */
const PIECES = 5, SIDES = 18, HIGH = 0.095, RIM = 0.17, FOOT = 0.085;
const CUBE = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), CORNERS = CUBE.attributes.position.count;
const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _c = new THREE.Color();
const rnd = (k) => { const x = Math.sin(k * 91.7 + 4.3) * 43758.5453; return x - Math.floor(x); };
/** The bowl's inner radius at height y. */
const inner = (y) => FOOT + (RIM - FOOT) * Math.min(1, y / HIGH) - 0.008;

class Writer {
  constructor(max) {
    this.geo = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color']) this.geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.08, 0), 0.4);
    this.n = 0;
  }

  vertex(x, y, z, nx, ny, nz) {
    const { position: P, normal: N, color: K } = this.geo.attributes;
    P.setXYZ(this.n, x, y, z);
    N.setXYZ(this.n, nx, ny, nz);
    K.setXYZ(this.n++, _c.r, _c.g, _c.b);
  }

  box(x, y, z, [w, h, d], rx, ry, color) {
    _c.set(color);
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, 0)), _s.set(w * 2, h * 2, d * 2));
    const P = CUBE.attributes.position, N = CUBE.attributes.normal;
    for (let i = 0; i < CORNERS; i++) {
      _p.fromBufferAttribute(P, i).applyMatrix4(_m);
      _n.fromBufferAttribute(N, i).applyQuaternion(_q);
      this.vertex(_p.x, _p.y, _p.z, _n.x, _n.y, _n.z);
    }
  }

  /** A ring of quads from (r0, y0) to (r1, y1), its normals out (1) or in (-1); r0 of 0 is a disc. */
  ring(r0, y0, r1, y1, side, color) {
    _c.set(color);
    const dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy) || 1, nr = (dy / l) * side, ny = (-dr / l) * side;
    for (let i = 0; i < SIDES; i++) {
      const a = (i / SIDES) * Math.PI * 2, b = ((i + 1) / SIDES) * Math.PI * 2, at = (r, y, t) => [Math.cos(t) * r, y, Math.sin(t) * r, Math.cos(t) * nr, ny, Math.sin(t) * nr];
      const A = at(r0, y0, a), B = at(r1, y1, a), C = at(r1, y1, b), D = at(r0, y0, b);
      for (const v of side > 0 ? [A, B, C, A, C, D] : [A, C, B, A, D, C]) this.vertex(...v);
    }
  }

  done() {
    for (const k of ['position', 'normal', 'color']) this.geo.attributes[k].needsUpdate = true;
    this.geo.setDrawRange(0, this.n);
  }
}

export class Bowl {
  constructor(material) {
    this.out = new Writer(SIDES * 6 * 6 + (PICKS_MAX * PIECES + 14) * CORNERS);
    this.mesh = new THREE.Mesh(this.out.geo, material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    this.fill([]);
  }

  /** Draws the bowl with its tongfuls, under `broth` once it is cooked, with `left` (1 to 0) of the meal still in it. */
  fill(picks, broth = null, left = 1) {
    const o = this.out, all = picks.length * PIECES, keep = Math.ceil(all * left), top = 0.02 + 0.05 * left;
    o.n = 0;
    o.ring(FOOT, 0, RIM, HIGH, 1, '#c3c8cc');
    o.ring(FOOT - 0.008, 0.006, RIM - 0.008, HIGH, -1, '#a7adb2');
    o.ring(RIM - 0.008, HIGH, RIM + 0.006, HIGH, -1, '#dfe3e6');
    o.ring(0, 0.006, FOOT - 0.008, 0.006, -1, '#9aa1a6');
    if (broth) o.ring(0, top, inner(top), top, -1, broth.soup);
    let v = 0;
    picks.forEach((id, i) => {
      const it = INGREDIENT[id];
      for (let k = 0; k < PIECES; k++) {
        const j = i * PIECES + k;
        if (j >= keep) break;
        const u = v + it.v * rnd(j), mound = Math.max(0, 0.02 + u * 0.115 - 0.08);
        const y = broth ? top - 0.006 + 0.022 * rnd(j + 0.7) : 0.018 + u * 0.115;
        const r = (inner(y) - 0.03) * Math.sqrt(rnd(j + 0.3)) * (1 - Math.min(0.55, mound * 9)), a = j * 2.4 + rnd(j + 0.1);
        o.box(Math.cos(a) * r, y, Math.sin(a) * r, it.size, (rnd(j + 0.5) - 0.5) * 0.7, rnd(j + 0.9) * 6.3, it.colors[j % it.colors.length]);
      }
      v += it.v;
    });
    if (broth) for (let k = 0; k < 14 * Math.min(1, left * 2); k++) {
      const a = k * 2.4 + 1, r = (inner(top) - 0.015) * Math.sqrt(rnd(k + 0.2));
      o.box(Math.cos(a) * r, top + 0.001, Math.sin(a) * r, [0.006 + 0.007 * rnd(k), 0.0015, 0.006 + 0.007 * rnd(k)], 0, a, k % 5 ? broth.oil : '#5f9a45');
    }
    o.done();
  }
}

/** The tongs' load on its way between a pan, the bowl and the player's mouth. */
export class Bite {
  constructor(material) {
    this.out = new Writer((PIECES + 2) * CORNERS);
    this.mesh = new THREE.Mesh(this.out.geo, material);
    this.mesh.visible = false;
  }

  /** Loads it with n pieces of an ingredient, held by tongs or chopsticks. */
  load(id, n, grip) {
    const o = this.out, it = INGREDIENT[id];
    o.n = 0;
    for (let k = 0; k < n; k++) o.box((rnd(k) - 0.5) * 0.05, rnd(k + 0.4) * 0.03, (rnd(k + 0.8) - 0.5) * 0.05, it.size, 0.4 * (rnd(k + 0.2) - 0.5), k * 1.7, it.colors[k % it.colors.length]);
    for (const x of [-1, 1]) o.box(x * 0.016, 0.09, 0.09, grip === 'tongs' ? [0.008, 0.002, 0.12] : [0.0035, 0.0035, 0.12], 0.75, 0, grip === 'tongs' ? '#c9ced2' : '#8a4b2c');
    o.done();
  }
}
