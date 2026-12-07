import * as THREE from 'three';
import { bake } from './furniture.js';
import { baking } from './bake.js';
import { TileStream, residentTiles, pumpStreams } from './tilestream.js';
import { chunked, chunkFile, loadChunk } from './chunks.js';

/** Every paint tile, for tools/bake-chunks.mjs: { name, key, build() } where build() drapes it here and returns its mesh (or null). */
export const PAINTED = [];

/** Stands in for terrain drape(t): with baked chunks it only records the polygons, for a tile whose chunk fails. */
export const drapeLater = (t, drape) => (chunked() ? { ops: [], poly(pts, normal, col) { this.ops.push(pts, normal, col); } } : drape(t));

const landing = [], settle = [];
let loading = 0;
/** Boot lands tiles this many ms a frame, so the loader keeps drawing. */
const SLICE_MS = 40;
/** Streaming tiers make a paint tile once its anchors are within AHEAD m past its show range and drop it past DROP m. */
const AHEAD = 48, DROP = 160;

/**
 * Readies a resident geometry for the GPU: normals packed into normalized int8 and colours into normalized uint16
 * (18 rather than 36 bytes a vertex with positions). onGpuOnly then frees the arrays of each mesh made from it.
 */
export function keepOnGpu(g) {
  const pack = (name, Type, scale) => {
    const a = g.attributes[name];
    if (!a || !(a.array instanceof Float32Array)) return;
    const out = new Type(a.array.length);
    for (let i = 0; i < out.length; i++) out[i] = Math.round(Math.max(-1, Math.min(1, a.array[i])) * scale);
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize, true));
  };
  pack('normal', Int8Array, 127);
  pack('color', Uint16Array, 65535);
  return g;
}

/**
 * Frees a resident mesh's arrays and index once they are on the GPU, so the tile is held only there. Its bounding
 * sphere must be set first; with no CPU geometry the mesh isn't raycast (posters on paving go by the colliders).
 */
export function onGpuOnly(m) {
  const g = m.geometry;
  for (const a of [...Object.values(g.attributes), g.index]) a?.onUpload(dropArray);
  m.raycast = noRaycast;
  return m;
}
function dropArray() {
  this.array = null;
}
function noRaycast() {}

/**
 * One merged mesh per tile of ground paint (t.p/n/c from drape) and small parts (t.parts, baked), resident for the
 * whole session (docs/STREAMING.md): the first show() asks for every tile, read from this tier's baked chunk when this
 * device has cached it (decoded on the boot worker) or draped here, and main.js awaits paintSettled before Play, so
 * the warm-up uploads them all. After that show(near) only sets each mesh's visibility: near(at, pad) says whether a
 * tile's anchors (t.at) are in range. Nothing is built, decoded or uploaded in play. The builder only places colliders and props.
 */
export function paintTiles(tiles, { mat, name, group, own, drape }) {
  const add = (e, g) => {
    if (!g) return;
    const m = onGpuOnly(new THREE.Mesh(keepOnGpu(g), mat));
    m.name = name;
    m.receiveShadow = true;
    m.visible = e.show;
    m.userData.at = e.at;
    group.add(m);
    own?.objects.push(m);
    e.m.push(m);
  };
  const local = (e) => {
    const t = e.t, o = t.d.ops;
    if (o) {
      const d = drape(t);
      for (let i = 0; i < o.length; i += 3) d.poly(o[i], o[i + 1], o[i + 2]);
      t.d = d;
    }
    const props = t.parts?.length ? bake(t.parts) : null;
    if (!t.p.length && !props) return null;
    const join = (arr, attr) => (props ? [...arr, ...props.attributes[attr].array] : arr);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(join(t.p, 'position'), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(join(t.n, 'normal'), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(join(t.c, 'color'), 3));
    g.computeBoundingSphere();
    props?.dispose();
    return g;
  };
  const land = (e, meshes) => {
    if (!meshes) return add(e, local(e));
    for (const c of meshes) {
      const g = new THREE.BufferGeometry();
      for (const [a, arr] of Object.entries(c.attrs)) g.setAttribute(a, new THREE.BufferAttribute(arr, c.sizes[a]));
      g.setIndex(new THREE.BufferAttribute(c.index, 1));
      g.computeBoundingSphere();
      add(e, g);
    }
  };
  const request = (e) => {
    if (!e.file) return landing.push([e, null]);
    loading++;
    loadChunk(e.file).then((m) => landing.push([e, m]), () => landing.push([e, null])).finally(() => loading--);
  };
  const list = [];
  for (const [key, t] of tiles) {
    const e = { t, m: [], at: t.at, show: false, file: chunked() ? chunkFile('paint', name, String(key)) : null, land };
    list.push(e);
    PAINTED.push({ name, key: String(key), build: () => { const g = local(e); return g && new THREE.Mesh(g, mat); } });
  }
  group.add(new THREE.Mesh(new THREE.BufferGeometry(), mat));
  if (!residentTiles()) return streamPaint(list, { mat, name, group, drape });
  let asked = false;
  return (near) => {
    if (!asked) {
      asked = true;
      for (const e of list) request(e);
    }
    for (const e of list) {
      e.show = near(e.at, 0);
      for (const m of e.m) m.visible = e.show;
    }
  };
}

/**
 * paintTiles on a streaming tier (world/tilestream.js): a tile is draped from its recorded polygons (t.d.ops) and
 * its parts baked, in steps, when its anchors come in range, and dropped past DROP. Nothing is read from the chunks.
 */
function streamPaint(list, { mat, name, group, drape }) {
  const stream = new TileStream(group, mat, name);
  for (const e of list) e.make = () => paintSteps(e.t, drape);
  return (near) => {
    for (const e of list) {
      if (near(e.at, AHEAD)) stream.want(e);
      else if (!near(e.at, DROP)) stream.drop(e);
      stream.show(e, near(e.at, 0));
    }
    stream.asked = true;
  };
}

function* paintSteps(t, drape) {
  let out = t;
  const ops = t.d?.ops;
  if (ops) {
    out = { p: [], n: [], c: [] };
    const d = drape(out);
    for (let i = 0; i < ops.length; i += 3) {
      d.poly(ops[i], ops[i + 1], ops[i + 2]);
      if (i % 12 === 9) yield;
    }
  }
  if (!t.parts?.length) return out;
  const g = yield* baking(t.parts);
  const join = (a, b) => {
    const o = new Float32Array(a.length + b.length);
    o.set(a);
    o.set(b, a.length);
    return o;
  };
  const a = g.attributes;
  out = { p: join(out.p, a.position.array), n: join(out.n, a.normal.array), c: join(out.c, a.color.array) };
  g.dispose();
  return out;
}

/** Lands the requested tiles, SLICE_MS a frame; only boot requests any. Makes streamed tiles. Call once a frame. */
export function pumpPaint() {
  pumpStreams();
  const end = performance.now() + SLICE_MS;
  while (landing.length && performance.now() <= end) {
    const [e, m] = landing.shift();
    e.land(e, m);
  }
  if (!loading && !landing.length && settle.length) while (settle.length) settle.pop()();
}

/** Holds paintSettled until `p` settles: another layer's first tiles (world/groundtiles.js). */
export function holdPaint(p) {
  loading++;
  p.finally(() => loading--);
}

/** Resolves once every tile has landed. */
export const paintSettled = () => new Promise((r) => settle.push(r));
