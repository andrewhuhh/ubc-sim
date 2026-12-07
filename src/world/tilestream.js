import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';
import { until, claimUpload, timeLeft } from '../core/framebudget.js';

/**
 * Boot makes tiles this many ms a frame, so the loader keeps drawing; play makes them in STEP_MS of the frame's
 * allowance, and only in a frame with at least MIN_LEFT ms of it left, since one drape step can take a couple of ms.
 */
const SLICE_MS = 40, STEP_MS = 1, MIN_LEFT = 1;
/** Bytes written to a tile's buffers in one go: a frame's upload allowance (core/framebudget.js) takes them in these strips. */
const STRIP = 128 << 10;

/**
 * Whether this session keeps every ground and ground paint tile on the GPU from boot (High and Ultra), or streams them
 * (Low, Medium and Lean, for memory). Read when the layers are made, after the tier settles.
 */
export const residentTiles = () => !QUALITY.lean && QUALITY.level >= 2;

const queue = [], streams = [];
let gl = null, booted = false, settle;
const noRaycast = () => {};

/** Resolves once the tiles the first frame wanted are all shown (the game holds Play for it, world/painttiles.js). */
export const streamed = new Promise((r) => { settle = r; });

/** The context streamed tiles are written to; null where nothing draws (tools). */
export function streamTo(renderer) {
  gl = renderer?.getContext?.() || null;
}

/**
 * Ground or ground paint tiles made near the player on streaming tiers (docs/STREAMING.md): a wanted tile is draped
 * from the map data in memory (nothing is fetched or decoded), in steps under the frame's time allowance, packed like
 * the resident tiles (normals int8, colours uint16), written to GPU buffers made for it in strips under the frame's
 * upload allowance, then shown; a dropped tile's buffers are deleted. Tiles are entries { make }, where make() is a
 * generator that yields between steps and returns { p, n, c } (flat arrays) or null. The meshes have no CPU geometry,
 * so they aren't raycast.
 */
export class TileStream {
  constructor(parent, mat, name) {
    this.parent = parent;
    this.mat = mat;
    this.name = name;
    this.asked = false;
    streams.push(this);
  }

  /** Queues a tile that isn't made or being made. */
  want(e) {
    if (e.state) return;
    e.state = 'queued';
    e.stream = this;
    queue.push(e);
  }

  /** Forgets a tile: stops making it, or deletes its buffers. */
  drop(e) {
    if (!e.state) return;
    const at = queue.indexOf(e);
    if (at >= 0) queue.splice(at, 1);
    if (e.mesh) {
      this.parent.remove(e.mesh);
      e.mesh.geometry.dispose();
    }
    if (gl && e.bufs) for (const b of e.bufs) gl.deleteBuffer(b);
    Object.assign(e, { state: null, job: null, data: null, bufs: null, mesh: null, sent: 0 });
  }

  show(e, on) {
    e.on = on;
    if (e.mesh) e.mesh.visible = on;
  }
}

function* packed(e) {
  const out = yield* e.make();
  if (!out || !out.p.length) return null;
  const { p, n: nn, c } = out, len = p.length, position = new Float32Array(len), normal = new Int8Array(len), color = new Uint16Array(len);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < len; i++) {
    const v = p[i], k = i % 3;
    position[i] = v;
    if (v < lo[k]) lo[k] = v;
    if (v > hi[k]) hi[k] = v;
    normal[i] = Math.round(Math.max(-1, Math.min(1, nn[i])) * 127);
    color[i] = Math.round(Math.max(-1, Math.min(1, c[i])) * 65535);
    if ((i & 32767) === 32767) yield;
  }
  const box = new THREE.Box3(new THREE.Vector3(...lo), new THREE.Vector3(...hi));
  return { count: len / 3, sphere: box.getBoundingSphere(new THREE.Sphere()), attrs: [['position', position, 3, false], ['normal', normal, 3, true], ['color', color, 3, true]] };
}

const glType = (a) => (a instanceof Float32Array ? gl.FLOAT : a instanceof Int8Array ? gl.BYTE : gl.UNSIGNED_SHORT);

/** Advances the first queued tile until end; true once it is shown (or turned out empty). */
function advance(e, end) {
  if (!e.data) {
    e.job ||= packed(e);
    for (;;) {
      if (performance.now() >= end) return false;
      const r = e.job.next();
      if (!r.done) continue;
      e.job = null;
      if (!r.value) {
        e.state = 'empty';
        return true;
      }
      e.data = r.value;
      e.sent = 0;
      break;
    }
  }
  const { attrs, count, sphere } = e.data;
  if (gl && !e.bufs) {
    e.bufs = attrs.map(([, a]) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, a.byteLength, gl.STATIC_DRAW);
      return b;
    });
  }
  const total = attrs.reduce((s, [, a]) => s + a.byteLength, 0);
  while (gl && e.sent < total) {
    if (booted && performance.now() >= end) return false;
    let at = e.sent, k = 0;
    while (at >= attrs[k][1].byteLength) at -= attrs[k++][1].byteLength;
    const a = attrs[k][1], bytes = Math.min(STRIP, a.byteLength - at);
    if (booted && !claimUpload(bytes)) return false;
    gl.bindBuffer(gl.ARRAY_BUFFER, e.bufs[k]);
    gl.bufferSubData(gl.ARRAY_BUFFER, at, a, at / a.BYTES_PER_ELEMENT, bytes / a.BYTES_PER_ELEMENT);
    e.sent += bytes;
  }
  const g = new THREE.BufferGeometry();
  attrs.forEach(([name, a, size, norm], k) => g.setAttribute(name, new THREE.GLBufferAttribute(e.bufs?.[k] ?? null, gl ? glType(a) : 0, size, a.BYTES_PER_ELEMENT, count, norm)));
  g.boundingSphere = sphere;
  const s = e.stream, m = new THREE.Mesh(g, s.mat);
  m.name = s.name;
  m.receiveShadow = true;
  m.raycast = noRaycast;
  m.visible = !!e.on;
  s.parent.add(m);
  Object.assign(e, { mesh: m, data: null, state: 'shown' });
  return true;
}

/** Makes queued tiles: SLICE_MS a frame until the first frame's tiles are all shown, then STEP_MS of the frame's allowance. Call once a frame. */
export function pumpStreams() {
  if (!streams.length || (booted && timeLeft() < MIN_LEFT)) return;
  const end = booted ? until(STEP_MS) : performance.now() + SLICE_MS;
  while (queue.length && performance.now() < end) {
    if (!advance(queue[0], end)) break;
    queue.shift();
  }
  if (!booted && !queue.length && streams.every((s) => s.asked)) {
    booted = true;
    settle();
  }
}
