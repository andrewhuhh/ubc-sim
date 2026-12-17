import * as THREE from 'three';
import { FLOAT, HELI, SHAPE } from './craftdata.js';
import { paintMaterial } from '../render/paint.js';

// The hidden aircraft's models (world/craftdata.js): the floatplane and the helicopter, built once at boot in
// craft-local metres (+z to the nose, +x right, y up from the origin SHAPE names). Each craft is a handful of merged,
// vertex-coloured meshes on two programs the game already compiles: the paint program (as world/charters.js) and the
// transparent vertex-colour basic program (aircraft.js's wake), for glass and the blurred rotor discs. Moving parts
// (prop, rotors, control surfaces, yokes, sticks, levers, pedals, water rudders) are ranges of those merged meshes:
// each has a named node whose position and rotation setControls (or a caller) sets, and Rig.bake rewrites only that
// range, so a craft's exterior is two draw calls, its cockpit one and its cabin one, with nothing built after boot.

/** Rotor and prop speed at spin 1 (rad/s), and the spin above which the blurred disc shows and the blades hide. */
export const SPIN = { prop: 230, rotor: 40, tail: 190, disc: 0.35, blades: 0.7 };
/** How far each control moves its parts at full deflection (rad, m). */
export const THROW = {
  aileron: 0.35, elevator: 0.4, rudder: 0.45, waterRudder: 0.5, yokeRoll: 0.75, yokeTravel: 0.07,
  pedal: 0.06, throttle: 0.35, cyclicPitch: 0.22, cyclicRoll: 0.2, collective: 0.32,
};

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1);
const M = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

/** Coloured triangles merged into one non-indexed, vertex-coloured geometry; n() is the vertex count so far. */
function kit() {
  const pos = [], col = [], c = new THREE.Color();
  const api = {
    n: () => pos.length / 3,
    tri(a, b, d, color) {
      c.set(color);
      for (const p of [a, b, d]) {
        pos.push(p[0], p[1], p[2]);
        col.push(c.r, c.g, c.b);
      }
      return api;
    },
    quad(a, b, d, e, color) {
      return api.tri(a, b, d, color).tri(a, d, e, color);
    },
    add(geo, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
      const g = (geo.index ? geo.toNonIndexed() : geo).applyMatrix4(M(x, y, z, sx, sy, sz, rx, ry, rz)), p = g.attributes.position.array;
      c.set(color);
      for (let i = 0; i < p.length; i += 3) {
        pos.push(p[i], p[i + 1], p[i + 2]);
        col.push(c.r, c.g, c.b);
      }
      return api;
    },
    geo() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      g.computeBoundingBox();
      return g;
    },
  };
  return api;
}

const cube = () => new THREE.BoxGeometry(1, 1, 1);
/** A box between two corners, turned (rx, ry, rz) about its centre. */
const box = (k, color, x0, y0, z0, x1, y1, z1, rx = 0, ry = 0, rz = 0) => k.add(cube(), color, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), rx, ry, rz);
/** Both sides: f(s) for s = -1 and 1. */
const both = (f) => { f(-1); f(1); };

/** A round bar of thickness t from a to b. */
function rod(k, a, b, t, color, n = 6) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
  const g = new THREE.CylinderGeometry(t / 2, t / 2, len, n).applyMatrix4(new THREE.Matrix4().compose(A.add(d.clone().multiplyScalar(0.5)), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), _s));
  k.add(g, color);
}

/** A polyline of rods through points. */
const bar = (k, pts, t, color, n = 6) => { for (let i = 1; i < pts.length; i++) rod(k, pts[i - 1], pts[i], t, color, n); };

/** A flat disc (thin cylinder) of radius r at c facing along axis 'x', 'y' or 'z'. */
function disc(k, color, c, r, h, axis = 'z', n = 12) {
  const g = new THREE.CylinderGeometry(r, r, h, n);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  else if (axis === 'x') g.rotateZ(Math.PI / 2);
  k.add(g, color, ...c);
}

/** A side profile (convex polygon of [z, y]) extruded across x0..x1. */
function prism(k, color, pts, x0, x1) {
  const n = pts.length, P = (x, [z, y]) => [x, y, z];
  for (let i = 1; i < n - 1; i++) {
    k.tri(P(x0, pts[0]), P(x0, pts[i]), P(x0, pts[i + 1]), color);
    k.tri(P(x1, pts[0]), P(x1, pts[i + 1]), P(x1, pts[i]), color);
  }
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    k.quad(P(x0, a), P(x0, b), P(x1, b), P(x1, a), color);
  }
}

/** A plan shape (convex polygon of [x, z]) extruded over y0..y1: wings, stabilisers, blades. */
function slab(k, color, pts, y0, y1) {
  const n = pts.length, P = (y, [x, z]) => [x, y, z];
  for (let i = 1; i < n - 1; i++) {
    k.tri(P(y0, pts[0]), P(y0, pts[i]), P(y0, pts[i + 1]), color);
    k.tri(P(y1, pts[0]), P(y1, pts[i + 1]), P(y1, pts[i]), color);
  }
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    k.quad(P(y0, a), P(y0, b), P(y1, b), P(y1, a), color);
  }
}

/**
 * A ten-sided ring for a section [z, hw, y0, yb, y1, ct, cb]: half width hw, bottom y0, belt line yb, top y1, top and
 * bottom chamfers ct and cb. Faces between point j and j+1: 0 lower right side, 1 upper right (the window band),
 * 2 upper right chamfer, 3 top, 4 upper left chamfer, 5 upper left, 6 lower left, 7 lower left chamfer, 8 bottom,
 * 9 lower right chamfer.
 */
function ring([z, hw, y0, yb, y1, ct, cb], cx = 0) {
  const lo = y0 + cb, hi = y1 - ct, b = Math.min(hi, Math.max(lo, yb));
  return [[hw, lo], [hw, b], [hw, hi], [hw - ct, y1], [-hw + ct, y1], [-hw, hi], [-hw, b], [-hw, lo], [-hw + cb, y0], [hw - cb, y0]].map(([x, y]) => [cx + x, y, z]);
}

/**
 * A body lofted through sections (nose first); paint(seg, face) gives each face's colour, or null to leave it out (glass
 * goes in another kit). cap(end) colours the ends. Faces wind inward unless out (front-face-only glass winds outward).
 */
function loft(k, secs, paint, cap = () => null, cx = 0, out = false) {
  const R = secs.map((s) => ring(s, cx));
  for (let i = 0; i < R.length - 1; i++) {
    for (let j = 0; j < 10; j++) {
      const color = paint(i, j);
      if (color && out) k.quad(R[i][j], R[i + 1][j], R[i + 1][(j + 1) % 10], R[i][(j + 1) % 10], color);
      else if (color) k.quad(R[i][j], R[i][(j + 1) % 10], R[i + 1][(j + 1) % 10], R[i + 1][j], color);
    }
  }
  for (const [end, r] of [[0, R[0]], [1, R[R.length - 1]]]) {
    const color = cap(end);
    if (!color) continue;
    const c = r.reduce((a, p) => [a[0] + p[0] / 10, a[1] + p[1] / 10, a[2] + p[2] / 10], [0, 0, 0]);
    for (let j = 0; j < 10; j++) k.tri(c, r[j], r[(j + 1) % 10], color);
  }
}

/**
 * One merged mesh whose named parts move: part(name, pivot, build) records the vertices build adds as a range drawn
 * about a node at pivot; bake() rewrites the ranges whose node moved. A node hidden (visible false) collapses its range.
 * Static geometry goes first, so the moving ranges upload as one span.
 */
class Rig {
  constructor() {
    this.k = kit();
    this.parts = [];
  }

  part(name, pivot, build) {
    const s = this.k.n();
    build(this.k);
    const node = new THREE.Object3D();
    node.name = name;
    node.position.set(...pivot);
    node.userData.base = node.position.clone();
    this.parts.push({ node, s, e: this.k.n(), key: new Float32Array(17).fill(NaN) });
    return node;
  }

  build(material) {
    const g = this.k.geo(), p = g.attributes.position;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.matrixAutoUpdate = false;
    if (this.parts.length) p.setUsage(THREE.DynamicDrawUsage);
    for (const P of this.parts) {
      P.rest = new Float32Array((P.e - P.s) * 3);
      const b = P.node.userData.base;
      for (let i = P.s, o = 0; i < P.e; i++, o += 3) {
        P.rest[o] = p.getX(i) - b.x;
        P.rest[o + 1] = p.getY(i) - b.y;
        P.rest[o + 2] = p.getZ(i) - b.z;
      }
      this.mesh.add(P.node);
    }
    this.bake();
    return this.mesh;
  }

  bake() {
    const p = this.mesh.geometry.attributes.position, a = p.array;
    let lo = Infinity, hi = -Infinity;
    for (const P of this.parts) {
      const n = P.node;
      n.updateMatrix();
      const e = n.matrix.elements, key = P.key, vis = n.visible ? 1 : 0;
      let same = key[16] === vis;
      for (let i = 0; i < 16 && same; i++) same = key[i] === e[i];
      if (same) continue;
      key.set(e);
      key[16] = vis;
      for (let i = P.s, o = 0; i < P.e; i++, o += 3) {
        const x = P.rest[o] * vis, y = P.rest[o + 1] * vis, z = P.rest[o + 2] * vis;
        a[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
        a[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        a[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      lo = Math.min(lo, P.s);
      hi = Math.max(hi, P.e);
    }
    if (hi < lo) return false;
    p.clearUpdateRanges();
    p.addUpdateRange(lo * 3, (hi - lo) * 3);
    p.needsUpdate = true;
    return true;
  }
}

/**
 * The two materials every craft shares: the paint program (as world/charters.js) and the glass, the vertex-colour
 * transparent basic program aircraft.js's wake compiles for its front faces (one pass: glass faces outward, so from
 * inside it is clear). Tint glass.color with the sky's light at night.
 */
export function craftMaterials() {
  const paint = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true, side: THREE.DoubleSide }));
  const glass = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, opacity: 0.34 });
  return { paint, glass, list: [paint, glass] };
}

// Palettes: original liveries, no brand's.
const FP = { body: '#efe9da', rust: '#c0562c', teal: '#22495a', float: '#c4c9cc', deck: '#8f969b', strut: '#d4d7d8', dark: '#2b2f33', prop: '#2a2b2c', tip: '#e8c13a', spinner: '#c0562c', glass: '#5d7686', disc: '#9aa1a6' };
const HC = { body: '#2f5244', belly: '#e8dfc6', stripe: '#d0672a', dark: '#24282c', skid: '#a7adb1', blade: '#33373b', tip: '#e9e4d6', glass: '#5a7584', disc: '#8c9398' };
const IN = { floor: '#34373a', trim: '#8a8174', liner: '#d6d0c2', panel: '#575d65', glare: '#34373b', gauge: '#181b1f', bezel: '#b9bec2', needle: '#f4f1e8', screen: '#3f8f5c', seat: '#6e5040', cushion: '#8a6446', belt: '#2b3d52', buckle: '#c9ccce', grip: '#2a2c2f', knob: '#1a1a1a', red: '#b2322a', blue: '#2a4f9a', frame: '#5a5f66', handle: '#2a2c2f', strap: '#3b3f44' };

/** A round gauge facing the seat (−z), with its bezel and needle at angle a. */
function gauge(k, x, y, z, r, a = 0.6) {
  disc(k, IN.bezel, [x, y, z], r * 1.15, 0.012, 'z', 10);
  disc(k, IN.gauge, [x, y, z - 0.008], r, 0.006, 'z', 10);
  k.add(cube(), IN.needle, x + Math.sin(a) * r * 0.4, y + Math.cos(a) * r * 0.4, z - 0.013, 0.008, r * 0.8, 0.004, 0, 0, -a);
}

/** A seat with its cushion, back, headrest and lap and shoulder belts: hip point (x, y, z) facing +z, w wide. */
function seat(k, x, y, z, w = 0.46, rake = 0.14, tall = 0.66) {
  const top = y - 0.03, front = z + 0.36, back = z - 0.17;
  box(k, IN.cushion, x - w / 2, top - 0.13, back, x + w / 2, top, front);
  box(k, IN.seat, x - w / 2 + 0.03, top - 0.3, back + 0.05, x + w / 2 - 0.03, top - 0.13, front - 0.06);
  const by = top + tall / 2 - 0.02, bz = back - 0.06 - Math.sin(rake) * tall / 2;
  box(k, IN.cushion, x - w / 2, by - tall / 2, bz - 0.06, x + w / 2, by + tall / 2, bz + 0.06, -rake);
  box(k, IN.seat, x - w * 0.32, by + tall / 2 - 0.02, bz - 0.06 - Math.sin(rake) * 0.12, x + w * 0.32, by + tall / 2 + 0.15, bz + 0.04 - Math.sin(rake) * 0.12, -rake);
  box(k, IN.seat, x - w / 2 - 0.015, top - 0.13, back, x - w / 2 + 0.005, top + 0.08, front - 0.1);
  box(k, IN.seat, x + w / 2 - 0.005, top - 0.13, back, x + w / 2 + 0.015, top + 0.08, front - 0.1);
  for (const s of [-1, 1]) {
    box(k, IN.belt, x + s * (w / 2 - 0.05), top - 0.005, back + 0.02, x + s * (w / 2 - 0.01), top + 0.012, back + 0.3);
    box(k, IN.buckle, x + s * 0.05, top + 0.004, back + 0.26, x + s * 0.12, top + 0.02, back + 0.32);
    k.add(cube(), IN.belt, x + s * 0.11, by + 0.02, bz + 0.07, 0.05, tall * 0.85, 0.012, -rake, 0, s * 0.18);
  }
}

/** A grab handle on a wall or ceiling: a bar between two stand-offs. */
function handle(k, a, b, out) {
  const m = [(a[0] + b[0]) / 2 + out[0], (a[1] + b[1]) / 2 + out[1], (a[2] + b[2]) / 2 + out[2]];
  rod(k, a, [a[0] + out[0], a[1] + out[1], a[2] + out[2]], 0.025, IN.handle);
  rod(k, b, [b[0] + out[0], b[1] + out[1], b[2] + out[2]], 0.025, IN.handle);
  rod(k, [a[0] + out[0], a[1] + out[1], a[2] + out[2]], [b[0] + out[0], b[1] + out[1], b[2] + out[2]], 0.03, IN.handle);
  return m;
}

/** A pedal pair's pedal: hinged at its foot, plate tilted back toward the seat. */
function pedal(k, x, y, z) {
  rod(k, [x, y, z], [x, y + 0.17, z - 0.04], 0.025, IN.frame);
  k.add(cube(), IN.grip, x, y + 0.13, z - 0.04, 0.085, 0.13, 0.02, -0.35);
}

// ---------------------------------------------------------------------------------------------------------------- //
// Floatplane: a high-wing bush plane on two floats. SHAPE[0]: waterline at y 0, floats' bottoms at -0.25.

const FS = SHAPE[FLOAT];
/** Fuselage sections [z, hw, y0, yb, y1, ct, cb]: cowl, cabin, tail cone. */
const FUSE = [
  [4.1, 0.34, 2.33, 2.6, 2.86, 0.12, 0.12],
  [3.82, 0.44, 2.3, 2.62, 2.9, 0.16, 0.16],
  [3.4, 0.6, 1.96, 2.62, 2.98, 0.2, 0.22],
  [3.0, 0.66, 1.82, 2.62, 3.0, 0.12, 0.2],
  [2.3, 0.68, 1.77, 2.62, 3.25, 0.11, 0.2],
  [1.15, 0.68, 1.77, 2.62, 3.25, 0.11, 0.2],
  [-0.4, 0.68, 1.77, 2.62, 3.25, 0.11, 0.2],
  [-1.2, 0.54, 1.88, 2.62, 2.9, 0.1, 0.18],
  [-3.0, 0.36, 2.15, 2.6, 2.86, 0.08, 0.12],
  [-5.15, 0.1, 2.5, 2.65, 2.8, 0.03, 0.04],
];
/** Floats: sections for one float centred on x ±FLOAT_X, a V bottom with a step under the struts. */
const FLOAT_X = 1.35;
const FLOATS = [
  [4.0, 0.07, 0.52, 0.6, 0.74, 0.03, 0.07],
  [3.4, 0.24, 0.06, 0.4, 0.75, 0.05, 0.24],
  [2.4, 0.27, -0.2, 0.3, 0.75, 0.05, 0.27],
  [0.15, 0.27, -0.25, 0.3, 0.75, 0.05, 0.27],
  [0.06, 0.27, -0.12, 0.3, 0.75, 0.05, 0.27],
  [-2.6, 0.23, 0.06, 0.35, 0.74, 0.05, 0.23],
  [-3.6, 0.12, 0.34, 0.5, 0.72, 0.04, 0.1],
];

function floatplane(mats) {
  const body = new Rig(), glass = new Rig(), cock = new Rig(), cab = kit();
  const k = body.k, gk = glass.k;
  // Fuselage: windshield (segments 2–3 above the belt), side windows (window band, cabin segments) and skylights are glass.
  const windshield = (i, j) => i === 3 && [1, 2, 3, 4, 5].includes(j);
  const sides = (i, j) => (i === 4 || i === 5) && (j === 1 || j === 5 || ((j === 2 || j === 4) && i === 4));
  const back = (i, j) => i === 6 && (j === 1 || j === 5) ;
  const isGlass = (i, j) => windshield(i, j) || sides(i, j) || back(i, j);
  loft(k, FUSE, (i, j) => (isGlass(i, j) ? null : i <= 2 ? FP.body : j === 0 || j === 6 ? (i < 7 ? FP.rust : FP.body) : j === 9 || j === 7 ? FP.teal : j === 8 ? FP.teal : FP.body), (end) => (end ? FP.body : FP.dark));
  loft(gk, FUSE, (i, j) => (isGlass(i, j) ? FP.glass : null), undefined, 0, true);
  // Cheat line along the belt, the cowl's front opening and radial cylinder heads behind it, exhaust and intake.
  both((s) => box(k, FP.teal, s * 0.682, 2.56, -0.4, s * 0.69, 2.6, 3.0));
  disc(k, FP.dark, [0, 2.6, 4.11], 0.24, 0.02, 'z', 14);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    k.add(new THREE.CylinderGeometry(0.035, 0.045, 0.1, 6), '#7d8186', Math.sin(a) * 0.17, 2.6 + Math.cos(a) * 0.17, 4.08, 1, 1, 1, 0, 0, -a);
  }
  rod(k, [0.25, 2.3, 3.6], [0.3, 2.2, 3.1], 0.07, '#6b6058');
  box(k, FP.dark, -0.12, 2.3, 3.7, 0.12, 2.36, 4.02);
  // Door seams, handles and steps; the window pillars outside.
  both((s) => {
    const x = s * 0.685;
    for (const z of [1.0, 2.2]) box(k, FP.dark, x - 0.004, 1.84, z - 0.012, x + 0.004, 3.16, z + 0.012);
    box(k, FP.dark, x - 0.004, 1.84, 1.0, x + 0.004, 1.86, 2.2);
    box(k, FP.dark, x, 2.5, 1.12, x + 0.015 * s, 2.53, 1.24);
    for (const z of [2.25, 1.0, -0.38]) box(k, FP.body, x - 0.006, 2.62, z - 0.03, x + 0.006, 3.16, z + 0.03);
    box(k, FP.body, x - 0.006, 2.62, 2.2, x + 0.006, 2.66, 3.0);
  });
  rod(k, [0, 3.0, 3.0], [0, 3.25, 2.3], 0.04, FP.body, 4);
  // Wing (high, on a root fairing), struts, jury struts, nav lights, fuel caps and the landing light.
  box(k, FP.body, -0.6, 3.18, -0.2, 0.6, 3.38, 1.36);
  slab(k, FP.body, [[-7.3, 1.2], [7.3, 1.2], [7.3, 0.1], [-7.3, 0.1]], 3.36, 3.54);
  slab(k, FP.body, [[-7.3, 1.38], [7.3, 1.38], [7.3, 1.2], [-7.3, 1.2]], 3.39, 3.51);
  slab(k, FP.teal, [[-4.25, 0.1], [4.25, 0.1], [4.25, -0.25], [-4.25, -0.25]], 3.4, 3.5);
  both((s) => {
    box(k, FP.rust, s * 7.3 - 0.02, 3.35, -0.28, s * 7.3 + 0.02, 3.55, 1.38);
    box(k, s < 0 ? '#c8231f' : '#2f9a3c', s * 7.3 - 0.05, 3.43, 1.1, s * 7.3 + 0.05, 3.49, 1.3);
    disc(k, FP.dark, [s * 1.4, 3.545, 0.7], 0.05, 0.02, 'y', 8);
    for (const z of [1.18, 0.12]) rod(k, [s * 0.64, 1.98, 1.25 - (1.25 - z) * 0.2], [s * 3.4, 3.36, z], 0.07, FP.strut, 6);
    rod(k, [s * 2.2, 2.82, 0.85], [s * 2.2, 3.36, 0.85], 0.035, FP.strut);
    if (s < 0) box(k, '#f1eee0', -2.65, 3.37, 1.33, -2.35, 3.45, 1.385);
  });
  // Tail: dorsal fillet, fin, stabiliser; beacon and whip antenna.
  prism(k, FP.body, [[-3.0, 2.86], [-4.3, 3.15], [-4.3, 2.75], [-3.4, 2.75]], -0.04, 0.04);
  prism(k, FP.body, [[-4.3, 2.75], [-4.75, 4.25], [-4.95, 4.25], [-4.95, 2.75]], -0.05, 0.05);
  prism(k, FP.teal, [[-4.62, 3.82], [-4.75, 4.25], [-4.95, 4.25], [-4.95, 3.82]], -0.052, 0.052);
  slab(k, FP.body, [[-2.6, -4.62], [-0.3, -4.4], [0.3, -4.4], [2.6, -4.62], [2.6, -4.85], [-2.6, -4.85]], 2.62, 2.73);
  disc(k, '#d02a1e', [0, 4.3, -4.85], 0.04, 0.06, 'y', 8);
  rod(k, [0, 3.22, 0.3], [0, 3.36, 0.1], 0.015, FP.dark);
  // Floats: hulls, decks, cleats and hatches; struts, spreader bars and bracing wires; boarding steps.
  both((s) => {
    const cx = s * FLOAT_X;
    loft(k, FLOATS, (i, j) => (j === 3 ? FP.deck : j === 8 || j === 7 || j === 9 ? '#9aa0a4' : FP.float), () => FP.float, cx);
    for (const z of [3.1, -3.0]) {
      box(k, FP.dark, cx - 0.06, 0.75, z - 0.02, cx + 0.06, 0.79, z + 0.02);
      box(k, FP.dark, cx - 0.015, 0.75, z - 0.015, cx + 0.015, 0.77, z + 0.015);
    }
    for (const z of [1.6, -1.6]) box(k, '#7d8388', cx - 0.12, 0.75, z - 0.12, cx + 0.12, 0.758, z + 0.12);
    for (const z of [2.5, -0.2]) rod(k, [cx, 0.75, z], [s * 0.5, 1.8, z], 0.06, FP.strut);
    rod(k, [cx, 0.75, 2.5], [s * 0.3, 1.79, 1.55], 0.05, FP.strut);
    rod(k, [cx, 0.75, -0.2], [s * 0.3, 1.79, 0.5], 0.05, FP.strut);
    box(k, FP.dark, s * 0.92 - 0.1, 1.24, 1.42, s * 0.92 + 0.1, 1.27, 1.6);
    rod(k, [s * 0.69, 2.2, 2.3], [s * 0.69, 2.7, 2.3], 0.025, FP.dark);
  });
  for (const z of [2.5, -0.2]) rod(k, [-FLOAT_X, 0.86, z], [FLOAT_X, 0.86, z], 0.07, FP.strut);
  rod(k, [-FLOAT_X, 0.8, 2.5], [FLOAT_X, 1.45, -0.2], 0.015, FP.dark, 4);
  rod(k, [FLOAT_X, 0.8, 2.5], [-FLOAT_X, 1.45, -0.2], 0.015, FP.dark, 4);
  // Moving parts, after the static ones.
  const parts = { kind: FLOAT };
  both((s) => {
    const n = s < 0 ? 'L' : 'R';
    parts['aileron' + n] = body.part('aileron' + n, [s * 5.65, 3.45, 0.1], (k) => slab(k, FP.body, [[s * 4.3, 0.1], [s * 7.0, 0.1], [s * 7.0, -0.28], [s * 4.3, -0.28]], 3.41, 3.49));
    parts['waterRudder' + n] = body.part('waterRudder' + n, [s * FLOAT_X, 0.2, -3.58], (k) => {
      prism(k, FP.dark, [[-3.58, 0.45], [-3.58, -0.12], [-3.82, -0.08], [-3.74, 0.4]], s * FLOAT_X - 0.012, s * FLOAT_X + 0.012);
      rod(k, [s * FLOAT_X, 0.45, -3.58], [s * FLOAT_X, 0.7, -3.5], 0.03, FP.strut);
    });
  });
  parts.elevator = body.part('elevator', [0, 2.675, -4.85], (k) => slab(k, FP.body, [[-2.6, -4.85], [2.6, -4.85], [2.45, -5.3], [-2.45, -5.3]], 2.64, 2.71));
  parts.rudder = body.part('rudder', [0, 3.5, -4.95], (k) => {
    prism(k, FP.body, [[-4.95, 2.75], [-4.95, 4.25], [-5.2, 4.2], [-5.3, 3.0], [-5.22, 2.75]], -0.04, 0.04);
    prism(k, FP.rust, [[-4.95, 3.85], [-4.95, 4.25], [-5.2, 4.2], [-5.27, 3.85]], -0.044, 0.044);
  });
  const hub = FS.sweep[0];
  parts.prop = body.part('prop', [hub[0], hub[1], hub[2]], (k) => {
    k.add(new THREE.ConeGeometry(0.17, 0.32, 10).rotateX(Math.PI / 2), FP.spinner, 0, hub[1], hub[2] + 0.12);
    disc(k, FP.dark, [0, hub[1], hub[2] - 0.04], 0.17, 0.06, 'z', 10);
    for (let b = 0; b < 3; b++) {
      const a = (b / 3) * Math.PI * 2, len = hub[3] - 0.04;
      for (const [r0, r1, c, w] of [[0.12, len - 0.12, FP.prop, 0.13], [len - 0.12, len, FP.tip, 0.1]]) {
        const g = new THREE.BoxGeometry(w, r1 - r0, 0.03).translate(0, (r0 + r1) / 2, 0).rotateY(0.35 - 0.2 * (r0 / len)).rotateZ(a);
        k.add(g, c, 0, hub[1], hub[2]);
      }
    }
  });
  parts.propDisc = glass.part('propDisc', [hub[0], hub[1], hub[2]], (k) => {
    for (const f of [1, -1]) {
      k.add(new THREE.RingGeometry(0.2, hub[3] - 0.1, 28), FP.disc, 0, hub[1], hub[2], f, 1, 1);
      k.add(new THREE.RingGeometry(hub[3] - 0.1, hub[3], 28), FP.tip, 0, hub[1], hub[2], f, 1, 1);
    }
  });

  // Cockpit: floor, panel, glareshield, gauges, radio stack, console with throttle/prop/mixture, yokes, pedals,
  // overhead switches, door trims, pillars inside, the front seats with belts.
  const c = cock.k, P = FS.seats;
  box(c, IN.floor, -0.62, 1.8, 1.1, 0.62, 1.86, 2.75);
  both((s) => {
    box(c, IN.trim, s * 0.64 - 0.012, 1.86, 1.0, s * 0.64 + 0.012, 2.6, 2.65);
    box(c, IN.trim, s * 0.6, 2.48, 1.05, s * 0.64, 2.53, 2.15);
    box(c, IN.handle, s * 0.6 - 0.01, 2.36, 1.75, s * 0.63, 2.4, 1.9);
    box(c, IN.frame, s * 0.625, 2.62, 2.17, s * 0.655, 3.2, 2.27);
    box(c, IN.frame, s * 0.625, 2.6, 0.97, s * 0.655, 3.2, 1.05);
    rod(c, [s * 0.62, 2.9, 2.95], [s * 0.6, 3.2, 2.3], 0.05, IN.frame);
    box(c, IN.trim, s * 0.64 - 0.012, 2.58, 2.25, s * 0.64 + 0.012, 2.64, 2.95);
  });
  box(c, IN.panel, -0.64, 2.42, 2.62, 0.64, 2.88, 2.68, 0.12);
  box(c, IN.glare, -0.64, 2.86, 2.58, 0.64, 2.93, 2.98);
  box(c, IN.glare, -0.6, 1.86, 2.68, 0.6, 2.42, 2.98);
  box(c, IN.liner, -0.56, 3.225, 1.0, 0.56, 3.245, 2.3);
  box(c, IN.panel, -0.05, 2.93, 2.7, 0.05, 2.99, 2.8);
  box(c, IN.panel, -0.12, 3.17, 1.75, 0.12, 3.225, 2.2);
  for (let i = 0; i < 6; i++) box(c, i % 2 ? IN.red : IN.bezel, -0.1 + (i % 3) * 0.07, 3.155, 1.85 + Math.floor(i / 3) * 0.2, -0.08 + (i % 3) * 0.07, 3.17, 1.89 + Math.floor(i / 3) * 0.2);
  for (const [gx, gy] of [[-0.46, 2.79], [-0.34, 2.79], [-0.22, 2.79], [-0.46, 2.65], [-0.34, 2.65], [-0.22, 2.65]]) gauge(c, gx, gy, 2.615 - (gy - 2.42) * 0.12, 0.048, gx * 9 + gy * 5);
  for (const [gx, gy] of [[0.24, 2.8], [0.34, 2.8], [0.44, 2.8], [0.54, 2.8], [0.29, 2.68], [0.39, 2.68], [0.49, 2.68]]) gauge(c, gx, gy, 2.615 - (gy - 2.42) * 0.12, 0.032, gx * 7);
  for (let i = 0; i < 4; i++) {
    const y = 2.8 - i * 0.075;
    box(c, IN.gauge, -0.1, y - 0.03, 2.575 - (y - 2.42) * 0.12, 0.1, y + 0.03, 2.6 - (y - 2.42) * 0.12);
    box(c, IN.screen, -0.06, y - 0.012, 2.57 - (y - 2.42) * 0.12, 0.02, y + 0.012, 2.575 - (y - 2.42) * 0.12);
  }
  box(c, IN.panel, -0.075, 1.86, 1.85, 0.075, 2.34, 2.62);
  box(c, IN.glare, -0.075, 2.34, 1.85, 0.075, 2.36, 2.3);
  for (const s of seatsOf(FS, [0, 1])) seat(c, s.lx, s.ly, s.lz);
  parts.pedals = [];
  for (const s of seatsOf(FS, [0, 1])) {
    const n = s.lx < 0 ? 'L' : 'R';
    for (const d of [-1, 1]) {
      const p = cock.part('pedal' + n + (d < 0 ? 'l' : 'r'), [s.lx + d * 0.11, 1.88, 2.38], (k) => pedal(k, s.lx + d * 0.11, 1.88, 2.38));
      p.userData.foot = new THREE.Vector3(0, 0.12, -0.08);
      p.userData.side = d;
      parts.pedals.push(p);
    }
  }
  parts.yokes = [];
  for (const s of seatsOf(FS, [0, 1])) {
    const n = s.lx < 0 ? 'L' : 'R', y = 2.62, z = 2.02;
    const node = cock.part('yoke' + n, [s.lx, y, z], (k) => {
      rod(k, [s.lx, y, z + 0.02], [s.lx, y, z + 0.66], 0.035, IN.bezel, 8);
      box(k, IN.grip, s.lx - 0.05, y - 0.04, z - 0.02, s.lx + 0.05, y + 0.04, z + 0.04);
      box(k, IN.grip, s.lx - 0.17, y - 0.018, z - 0.015, s.lx + 0.17, y + 0.018, z + 0.02);
      both((d) => {
        rod(k, [s.lx + d * 0.17, y - 0.07, z], [s.lx + d * 0.17, y + 0.09, z], 0.038, IN.grip, 8);
        box(k, IN.red, s.lx + d * 0.17 - 0.012, y + 0.09, z - 0.012, s.lx + d * 0.17 + 0.012, y + 0.11, z + 0.012);
      });
      disc(k, IN.bezel, [s.lx, y, z - 0.025], 0.03, 0.01, 'z', 8);
    });
    node.userData.grips = [new THREE.Vector3(-0.17, 0.0, 0), new THREE.Vector3(0.17, 0.0, 0)];
    parts.yokes.push(node);
  }
  parts.levers = [];
  for (const [x, col, name] of [[-0.035, IN.knob, 'throttle'], [0, IN.blue, 'prop'], [0.035, IN.red, 'mixture']]) {
    const node = cock.part(name, [x, 2.35, 2.0], (k) => {
      rod(k, [x, 2.35, 2.0], [x, 2.53, 2.0], 0.014, IN.bezel);
      k.add(new THREE.IcosahedronGeometry(0.026, 0), col, x, 2.55, 2.0);
    });
    node.userData.grip = new THREE.Vector3(0, 0.19, 0);
    parts.levers.push(node);
  }
  parts.throttle = parts.levers[0];
  parts.yoke = parts.yokes[0];

  // Cabin: the four rear seats, floor, liner, rear bulkhead with a cargo net, trims, armrests, grab handles, dome light.
  box(cab, IN.floor, -0.62, 1.8, -1.15, 0.62, 1.86, 1.1);
  box(cab, IN.liner, -0.56, 3.225, -1.15, 0.56, 3.245, 1.0);
  box(cab, IN.trim, -0.6, 1.86, -1.2, 0.6, 2.9, -1.15);
  for (let i = 0; i < 6; i++) rod(cab, [-0.5, 2.0 + i * 0.16, -1.13], [0.5, 2.0 + i * 0.16, -1.13], 0.012, IN.strap, 4);
  for (let i = 0; i < 6; i++) rod(cab, [-0.5 + i * 0.2, 2.0, -1.13], [-0.5 + i * 0.2, 2.8, -1.13], 0.012, IN.strap, 4);
  disc(cab, '#f3efe0', [0, 3.22, 0.1], 0.07, 0.02, 'y', 10);
  const handles = {};
  both((s) => {
    box(cab, IN.trim, s * 0.64 - 0.012, 1.86, -1.15, s * 0.64 + 0.012, 2.6, 1.0);
    box(cab, IN.trim, s * 0.6, 2.48, -0.7, s * 0.64, 2.53, 0.95);
    box(cab, IN.frame, s * 0.625, 2.6, -0.43, s * 0.655, 3.2, -0.33);
    for (const z of [0.6, -0.4]) handles[s + ':' + z] = handle(cab, [s * 0.6, 3.15, z + 0.3], [s * 0.6, 3.15, z + 0.54], [-s * 0.04, -0.05, 0]);
    handles[s + ':1.6'] = handle(c, [s * 0.6, 3.15, 1.85], [s * 0.6, 3.15, 2.09], [-s * 0.04, -0.05, 0]);
  });
  for (const s of seatsOf(FS, [2, 3, 4, 5])) seat(cab, s.lx, s.ly, s.lz);
  const grab = FS.seats.map((s) => handles[Math.sign(s.lx) + ':' + s.lz]);
  return finish(FLOAT, { body, glass, cock, cab, parts, mats, grab });
}

const seatsOf = (S, idx) => idx.map((i) => S.seats[i]);

// ---------------------------------------------------------------------------------------------------------------- //
// Helicopter: a light utility single-rotor on skids. SHAPE[1]: skid bottoms at y 0.

const HS = SHAPE[HELI];
const CABIN = [
  [2.6, 0.14, 0.95, 1.2, 1.5, 0.06, 0.06],
  [2.45, 0.55, 0.6, 0.98, 1.95, 0.25, 0.2],
  [2.05, 0.8, 0.48, 0.86, 2.2, 0.3, 0.2],
  [1.5, 0.84, 0.46, 0.84, 2.28, 0.28, 0.18],
  [0.6, 0.84, 0.46, 0.84, 2.28, 0.25, 0.18],
  [-0.8, 0.84, 0.46, 0.84, 2.28, 0.25, 0.18],
  [-1.5, 0.55, 0.85, 1.1, 2.26, 0.2, 0.2],
];
const DECK = [
  [0.9, 0.3, 2.2, 2.4, 2.72, 0.1, 0.02],
  [0.45, 0.44, 2.2, 2.5, 2.93, 0.12, 0.02],
  [-0.85, 0.44, 2.2, 2.5, 2.93, 0.12, 0.02],
  [-1.2, 0.28, 2.2, 2.4, 2.66, 0.1, 0.02],
];
const BOOM = [
  [-1.3, 0.3, 1.2, 1.45, 1.7, 0.12, 0.12],
  [-4.5, 0.19, 1.32, 1.5, 1.66, 0.08, 0.08],
  [-7.6, 0.11, 1.42, 1.52, 1.62, 0.05, 0.05],
  [-7.95, 0.09, 1.45, 1.53, 1.6, 0.04, 0.04],
];

function helicopter(mats) {
  const body = new Rig(), glass = new Rig(), cock = new Rig(), cab = kit();
  const k = body.k, gk = glass.k;
  // Canopy: the nose bubble (with chin windows), eyebrow windows, front and rear door windows are glass.
  const isGlass = (i, j) => (i <= 2 && j !== 8) || (i <= 4 && [1, 5].includes(j)) || (i === 4 && [2, 4].includes(j)) || (i === 3 && [2, 4].includes(j));
  loft(k, CABIN, (i, j) => (isGlass(i, j) ? null : j === 8 || j === 7 || j === 9 || j === 0 || j === 6 ? HC.belly : HC.body), (end) => (end ? HC.body : HC.belly));
  loft(gk, CABIN, (i, j) => (isGlass(i, j) ? HC.glass : null), (end) => (end ? null : HC.glass), 0, true);
  both((s) => {
    const x = s * 0.842;
    box(k, HC.stripe, x - 0.004, 0.8, -1.4, x + 0.004, 0.86, 1.6);
    for (const z of [1.5, 0.6, -0.8]) box(k, HC.body, x - 0.008, 0.84, z - 0.035, x + 0.008, 2.05, z + 0.035);
    box(k, HC.body, x - 0.008, 1.38, -0.8, x + 0.008, 1.44, 1.5);
    box(k, HC.dark, x, 1.2, 1.38, x + 0.015 * s, 1.24, 1.46);
    box(k, HC.dark, x, 1.2, 0.48, x + 0.015 * s, 1.24, 0.56);
    rod(k, [x, 1.0, -0.82], [x, 1.0, 0.62], 0.025, HC.skid, 4);
    rod(k, [x, 2.05, -0.82], [x, 2.05, 0.62], 0.025, HC.skid, 4);
  });
  rod(k, [0, 1.95, 2.45], [0, 2.2, 2.05], 0.03, HC.body, 4);
  // Engine deck, mast, swashplate, exhaust and intakes.
  loft(k, DECK, (i, j) => (j === 1 || j === 5 ? HC.belly : HC.body), () => HC.body);
  both((s) => box(k, HC.dark, s * 0.44 - 0.01, 2.6, -0.2, s * 0.44 + 0.01, 2.78, 0.3));
  rod(k, [0, 2.4, -1.15], [0, 2.38, -1.45], 0.18, '#5d5852', 8);
  rod(k, [0, 2.9, 0], [0, 3.02, 0], 0.13, HC.skid, 8);
  disc(k, HC.dark, [0, 2.96, 0], 0.2, 0.03, 'y', 12);
  // Tail boom, fin, ventral, stabiliser, tail rotor gearbox, beacon, tail skid.
  loft(k, BOOM, (i, j) => (i === 2 && (j === 2 || j === 3 || j === 4) ? HC.stripe : HC.body), (end) => (end ? HC.body : null));
  box(k, HC.stripe, -0.2, 1.31, -4.0, 0.2, 1.67, -3.7);
  prism(k, HC.body, [[-7.2, 1.6], [-7.75, 2.6], [-8.08, 2.6], [-7.95, 1.55]], -0.04, 0.04);
  prism(k, HC.stripe, [[-7.62, 2.35], [-7.75, 2.6], [-8.08, 2.6], [-8.03, 2.35]], -0.043, 0.043);
  prism(k, HC.body, [[-7.4, 1.48], [-7.92, 1.48], [-8.05, 1.3], [-7.75, 1.3]], -0.035, 0.035);
  slab(k, HC.body, [[-0.3, -6.2], [0.3, -6.2], [0.3, -6.55], [-0.3, -6.55]], 1.5, 1.54);
  box(k, '#5d5852', -0.27, 1.82, -7.78, -0.04, 1.98, -7.62);
  disc(k, '#d02a1e', [0, 2.62, -7.95], 0.04, 0.05, 'y', 8);
  rod(k, [0, 1.32, -7.9], [0, 1.3, -8.05], 0.03, HC.skid);
  // Skids, cross tubes, steps and the nose light.
  both((s) => {
    const x = s * 1.1;
    bar(k, [[x, 0.06, -1.6], [x, 0.06, 1.6], [x, 0.09, 1.78], [x, 0.12, 1.9]], 0.08, HC.skid, 8);
    for (const z of [1.0, -0.9]) bar(k, [[x, 0.08, z], [s * 1.0, 0.35, z], [s * 0.75, 0.47, z]], 0.07, HC.skid, 8);
    box(k, HC.dark, s * 0.86, 0.34, 0.6, s * 1.02, 0.37, 1.3);
    for (const z of [-1.4, 1.4]) box(k, HC.dark, x - 0.04, 0.0, z - 0.07, x + 0.04, 0.03, z + 0.07);
  });
  for (const z of [1.0, -0.9]) rod(k, [-0.75, 0.47, z], [0.75, 0.47, z], 0.07, HC.skid, 8);
  disc(k, '#f3efe0', [0, 0.92, 2.52], 0.06, 0.03, 'z', 8);
  rod(k, [0.2, 2.28, -0.9], [0.2, 2.5, -1.15], 0.015, HC.dark, 4);
  // Moving parts: the main rotor, the tail rotor.
  const parts = { kind: HELI };
  const [mx, my, mz, mr] = HS.sweep[0], [tx, ty, tz, tr] = HS.sweep[1];
  parts.rotor = body.part('rotor', [mx, my, mz], (k) => {
    box(k, HC.dark, -0.32, my - 0.05, -0.1, 0.32, my + 0.05, 0.1);
    disc(k, HC.skid, [0, my + 0.09, 0], 0.07, 0.1, 'y', 8);
    for (const s of [-1, 1]) {
      slab(k, HC.blade, [[s * 0.3, -0.1], [s * (mr - 0.35), -0.13], [s * (mr - 0.35), 0.13], [s * 0.3, 0.1]], my - 0.02, my + 0.02);
      slab(k, HC.tip, [[s * (mr - 0.35), -0.13], [s * mr, -0.12], [s * mr, 0.12], [s * (mr - 0.35), 0.13]], my - 0.02, my + 0.02);
      rod(k, [s * 0.18, my - 0.15, 0.08], [s * 0.25, my, 0.08], 0.02, HC.skid, 4);
    }
  });
  parts.tailRotor = body.part('tailRotor', [tx, ty, tz], (k) => {
    rod(k, [tx + 0.1, ty, tz], [tx - 0.05, ty, tz], 0.06, HC.skid, 6);
    for (const s of [-1, 1]) {
      prism(k, HC.blade, [[tz - 0.05, ty + s * 0.08], [tz - 0.06, ty + s * (tr - 0.12)], [tz + 0.06, ty + s * (tr - 0.12)], [tz + 0.05, ty + s * 0.08]], tx - 0.015, tx + 0.015);
      prism(k, HC.stripe, [[tz - 0.06, ty + s * (tr - 0.12)], [tz - 0.05, ty + s * tr], [tz + 0.05, ty + s * tr], [tz + 0.06, ty + s * (tr - 0.12)]], tx - 0.016, tx + 0.016);
    }
  });
  parts.rotorDisc = glass.part('rotorDisc', [mx, my, mz], (k) => {
    for (const f of [1, -1]) {
      k.add(new THREE.RingGeometry(0.4, mr - 0.35, 40).rotateX(-Math.PI / 2), HC.disc, 0, my, 0, f, 1, 1);
      k.add(new THREE.RingGeometry(mr - 0.35, mr, 40).rotateX(-Math.PI / 2), HC.tip, 0, my, 0, f, 1, 1);
    }
  });
  parts.tailDisc = glass.part('tailDisc', [tx, ty, tz], (k) => {
    for (const f of [1, -1]) k.add(new THREE.RingGeometry(0.08, tr, 20).rotateY(Math.PI / 2), HC.disc, tx - 0.02, ty, tz, 1, 1, f);
  });

  // Cockpit: floor, panel and pedestal, glareshield, gauges, overhead console, pillars and door trims, front seats,
  // the pilot's cyclic, collective and pedals (right seat).
  const c = cock.k;
  box(c, IN.floor, -0.78, 0.64, 0.75, 0.78, 0.72, 2.3);
  box(c, IN.panel, -0.62, 1.4, 2.02, 0.62, 1.72, 2.08, 0.35);
  box(c, IN.glare, -0.64, 1.7, 1.95, 0.64, 1.77, 2.3);
  box(c, IN.panel, -0.11, 0.72, 1.7, 0.11, 1.42, 2.1, 0.1);
  for (let i = 0; i < 4; i++) {
    const y = 0.85 + i * 0.13;
    box(c, IN.gauge, -0.09, y, 1.66 + i * 0.01, 0.09, y + 0.1, 1.69 + i * 0.01);
    box(c, IN.screen, -0.06, y + 0.03, 1.655 + i * 0.01, 0.03, y + 0.06, 1.66 + i * 0.01);
  }
  for (const [gx, gy] of [[0.28, 1.64], [0.42, 1.64], [0.56, 1.64], [0.28, 1.5], [0.42, 1.5], [0.56, 1.5]]) gauge(c, gx, gy, 2.025 - (gy - 1.4) * 0.36, 0.05, gx * 9 + gy * 4);
  for (const [gx, gy] of [[-0.24, 1.62], [-0.36, 1.62], [-0.48, 1.62], [-0.3, 1.5], [-0.42, 1.5]]) gauge(c, gx, gy, 2.025 - (gy - 1.4) * 0.36, 0.035, gx * 6);
  box(c, IN.panel, -0.16, 2.14, 0.9, 0.16, 2.2, 1.7);
  for (let i = 0; i < 8; i++) box(c, i % 3 ? IN.bezel : IN.red, -0.12 + (i % 4) * 0.07, 2.12, 1.1 + Math.floor(i / 4) * 0.25, -0.1 + (i % 4) * 0.07, 2.14, 1.14 + Math.floor(i / 4) * 0.25);
  both((s) => {
    box(c, IN.frame, s * 0.78, 0.84, 1.46, s * 0.82, 2.06, 1.54);
    box(c, IN.frame, s * 0.78, 0.84, 0.56, s * 0.82, 2.06, 0.64);
    box(c, IN.trim, s * 0.8 - 0.012, 0.72, 0.64, s * 0.8 + 0.012, 1.1, 1.46);
    box(c, IN.handle, s * 0.76, 1.12, 1.25, s * 0.79, 1.16, 1.42);
    rod(c, [s * 0.76, 2.0, 1.9], [s * 0.5, 1.72, 2.4], 0.035, IN.frame);
  });
  box(c, IN.liner, -0.58, 2.18, 0.6, 0.58, 2.22, 1.6);
  for (const s of seatsOf(HS, [0, 1])) seat(c, s.lx, s.ly, s.lz, 0.44, 0.12, 0.7);
  const pilot = HS.seats.find((s) => s.pilot);
  parts.pedals = [];
  for (const d of [-1, 1]) {
    const p = cock.part('pedal' + (d < 0 ? 'l' : 'r'), [pilot.lx + d * 0.11, 0.74, 2.02], (k) => pedal(k, pilot.lx + d * 0.11, 0.74, 2.02));
    p.userData.foot = new THREE.Vector3(0, 0.12, -0.08);
    p.userData.side = d;
    parts.pedals.push(p);
  }
  parts.cyclic = cock.part('cyclic', [pilot.lx, 0.72, 1.6], (k) => {
    disc(k, IN.grip, [pilot.lx, 0.74, 1.6], 0.07, 0.04, 'y', 8);
    bar(k, [[pilot.lx, 0.72, 1.6], [pilot.lx, 1.1, 1.62], [pilot.lx, 1.26, 1.58]], 0.03, IN.frame, 8);
    rod(k, [pilot.lx, 1.24, 1.58], [pilot.lx, 1.36, 1.59], 0.045, IN.grip, 8);
    box(k, IN.red, pilot.lx - 0.012, 1.36, 1.58, pilot.lx + 0.012, 1.38, 1.6);
  });
  parts.cyclic.userData.grip = new THREE.Vector3(0, 0.58, -0.02);
  const cx = pilot.lx - Math.sign(pilot.lx) * 0.29, cy = 1.08;
  parts.collective = cock.part('collective', [cx, cy, 1.02], (k) => {
    box(k, IN.panel, cx - 0.04, 0.72, 0.96, cx + 0.04, cy, 1.08);
    rod(k, [cx, cy, 1.02], [cx, cy, 1.54], 0.035, IN.frame, 8);
    rod(k, [cx, cy, 1.44], [cx, cy, 1.6], 0.05, IN.grip, 8);
    box(k, IN.bezel, cx - 0.02, cy + 0.02, 1.56, cx + 0.02, cy + 0.05, 1.6);
  });
  parts.collective.userData.grip = new THREE.Vector3(0, 0.01, 0.5);
  parts.collective.userData.rest = -0.2;
  parts.throttle = parts.collective;

  // Cabin: the rear bench, its back, floor, liner, bulkhead, trims and grab handles.
  box(cab, IN.floor, -0.78, 0.64, -1.0, 0.78, 0.72, 0.75);
  box(cab, IN.liner, -0.58, 2.18, -1.0, 0.58, 2.22, 0.6);
  box(cab, IN.trim, -0.8, 0.72, -1.0, 0.8, 2.2, -0.95);
  both((s) => {
    box(cab, IN.frame, s * 0.78, 0.84, -0.84, s * 0.82, 2.06, -0.76);
    box(cab, IN.trim, s * 0.8 - 0.012, 0.72, -0.95, s * 0.8 + 0.012, 1.1, 0.56);
  });
  const rear = seatsOf(HS, [2, 3, 4]);
  const zb = rear[0].lz, yb = rear[0].ly;
  box(cab, IN.seat, -0.76, 0.72, zb - 0.15, 0.76, yb - 0.17, zb + 0.3);
  for (const s of rear) seat(cab, s.lx, s.ly, s.lz, 0.44, 0.1, 0.72);
  const handles = {};
  both((s) => {
    handles[s] = handle(cab, [s * 0.74, 2.05, 0.3], [s * 0.74, 2.05, 0.58], [-s * 0.04, -0.05, 0]);
    handles[s + 'f'] = handle(c, [s * 0.74, 2.0, 1.1], [s * 0.74, 2.0, 1.4], [-s * 0.04, -0.05, 0]);
  });
  handles[0] = handle(cab, [-0.1, 2.17, 0.5], [0.1, 2.17, 0.5], [0, -0.05, 0]);
  const grab = HS.seats.map((s, i) => (i < 2 ? handles[Math.sign(s.lx) + 'f'] : s.lx === 0 ? handles[0] : handles[Math.sign(s.lx)]));
  return finish(HELI, { body, glass, cock, cab, parts, mats, grab });
}

/** Builds the meshes, poses the parts at rest and gathers the counts. */
function finish(kind, { body, glass, cock, cab, parts, mats, grab }) {
  const exterior = new THREE.Group();
  exterior.name = 'exterior';
  const bodyMesh = body.build(mats.paint), glassMesh = glass.build(mats.glass);
  glassMesh.renderOrder = 1;
  exterior.add(bodyMesh, glassMesh);
  const cockpit = cock.build(mats.paint), cabin = new THREE.Mesh(cab.geo(), mats.paint);
  cockpit.name = 'cockpit';
  cabin.name = 'cabin';
  cabin.matrixAutoUpdate = false;
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  group.add(exterior, cockpit, cabin);
  parts.rigs = [body, glass, cock];
  parts.spin = 0;
  parts.angle = 0;
  parts.grab = grab;
  parts.pilotX = SHAPE[kind].seats.find((s) => s.pilot).lx;
  const tris = (m) => m.geometry.attributes.position.count / 3;
  const model = { kind, group, exterior, body: bodyMesh, glass: glassMesh, cockpit, cabin, parts, tris: { exterior: tris(bodyMesh) + tris(glassMesh), cockpit: tris(cockpit), cabin: tris(cabin) } };
  setControls(parts, { c0: 0, c1: 0, c2: 0, throttle: 0, spin: 0 });
  return model;
}

/** Craft i's model (CRAFTS index): { kind, group (rotation order 'YXZ', pose it as craftdata.toWorld), exterior, body, glass, cockpit, cabin, parts, tris }. */
export function buildCraft(i, mats = craftMaterials()) {
  return i === FLOAT || SHAPE[i] === SHAPE[FLOAT] ? floatplane(mats) : helicopter(mats);
}

const clamp = (v) => Math.max(-1, Math.min(1, v || 0));

/**
 * Poses a craft's moving parts, in craft-local axes. c0 pitch (+1 stick or yoke forward, nose down), c1 roll (+1 banks
 * toward +x: the +x wing down), c2 yaw (+1 the +x pedal forward, nose toward +x), throttle 0..1 (the helicopter's collective), spin 0..1 the prop's or rotors' share of full speed; the blades
 * turn by spin·SPIN·dt (dt s, or set angle to place them), the blurred discs show above SPIN.disc and the blades hide
 * above SPIN.blades. Returns whether any vertices moved.
 */
export function setControls(parts, { c0 = 0, c1 = 0, c2 = 0, throttle = 0, spin = 0, dt = 0, angle } = {}) {
  c0 = clamp(c0);
  c1 = clamp(c1);
  c2 = clamp(c2);
  throttle = Math.max(0, Math.min(1, throttle || 0));
  parts.spin = spin;
  parts.angle = angle ?? parts.angle + spin * dt;
  parts.c = { c0, c1, c2, throttle };
  const blades = spin <= SPIN.blades, blur = spin > SPIN.disc, T = THROW;
  for (const p of parts.pedals) {
    const b = p.userData.base;
    p.position.set(b.x, b.y, b.z + p.userData.side * c2 * T.pedal);
  }
  if (parts.kind === FLOAT) {
    parts.aileronL.rotation.x = -c1 * T.aileron;
    parts.aileronR.rotation.x = c1 * T.aileron;
    parts.elevator.rotation.x = -c0 * T.elevator;
    parts.rudder.rotation.y = -c2 * T.rudder;
    parts.waterRudderL.rotation.y = parts.waterRudderR.rotation.y = -c2 * T.waterRudder;
    for (const y of parts.yokes) {
      const b = y.userData.base;
      y.position.set(b.x, b.y, b.z + c0 * T.yokeTravel);
      y.rotation.z = -c1 * T.yokeRoll;
    }
    parts.throttle.rotation.x = (throttle * 2 - 1) * T.throttle;
    parts.levers[1].rotation.x = T.throttle * 0.8;
    parts.levers[2].rotation.x = T.throttle * 0.9;
    parts.prop.rotation.z = -parts.angle * SPIN.prop;
    parts.prop.visible = blades;
    parts.propDisc.visible = blur;
  } else {
    parts.cyclic.rotation.set(c0 * T.cyclicPitch, 0, -c1 * T.cyclicRoll);
    parts.collective.rotation.x = parts.collective.userData.rest - throttle * T.collective;
    parts.rotor.rotation.y = parts.angle * SPIN.rotor;
    parts.tailRotor.rotation.x = parts.angle * SPIN.tail;
    parts.rotor.visible = parts.tailRotor.visible = blades;
    parts.rotorDisc.visible = parts.tailDisc.visible = blur;
  }
  let moved = false;
  for (const r of parts.rigs) moved = r.bake() || moved;
  return moved;
}

/** A node's local point in craft-local metres (nodes sit on meshes at the craft's origin). */
const local = (node, p, out) => out.copy(p).applyMatrix4(node.matrix);

/**
 * Where the pilot's hands and feet go at the current pose, craft-local: { hands, feet } indexed as the avatar's limbs
 * (0 on the −x side, 1 on +x), Vector3s reused. The hand toward the craft's centreline takes the throttle (the
 * helicopter's collective), the other the yoke's outer horn (the cyclic). Feet on the pilot's pedals.
 */
export function pilotGrips(parts, out = { hands: [new THREE.Vector3(), new THREE.Vector3()], feet: [new THREE.Vector3(), new THREE.Vector3()] }) {
  const inner = parts.pilotX < 0 ? 1 : 0;
  if (parts.kind === FLOAT) {
    local(parts.yoke, parts.yoke.userData.grips[parts.pilotX < 0 ? 0 : 1], out.hands[1 - inner]);
    local(parts.throttle, parts.throttle.userData.grip, out.hands[inner]);
  } else {
    local(parts.collective, parts.collective.userData.grip, out.hands[inner]);
    local(parts.cyclic, parts.cyclic.userData.grip, out.hands[1 - inner]);
  }
  for (let i = 0; i < 2; i++) local(parts.pedals[i], parts.pedals[i].userData.foot, out.feet[i]);
  return out;
}

/** The grab handle nearest seat i, craft-local [x, y, z]. */
export const grabHandle = (parts, i) => parts.grab[i];
