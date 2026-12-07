import * as THREE from 'three';
import { bake } from './furniture.js';
import { chunked, chunkFile, loadChunk } from './chunks.js';

/** Every paint tile, for tools/bake-chunks.mjs: { name, key, build() } where build() drapes it here and returns its mesh (or null). */
export const PAINTED = [];

/** Stands in for terrain drape(t): with baked chunks it only records the polygons, for a tile whose chunk fails. */
export const drapeLater = (t, drape) => (chunked() ? { ops: [], poly(pts, normal, col) { this.ops.push(pts, normal, col); } } : drape(t));

const landing = [], settle = [];
let loading = 0, booted = false;
const BUDGET_MS = 3;
/** A tile is read or built this far (m) past its show range, and disposed once the focus is KEEP m further out. */
const PREFETCH = 96, KEEP = 160;

/**
 * One merged mesh per tile of ground paint (t.p/n/c from drape) and small parts (t.parts, baked), streamed by
 * distance (docs/STREAMING.md). Returns show(near): near(at, pad) says whether a tile's anchors (t.at) are in range,
 * pad metres further out. A tile is made once it comes within PREFETCH of its range: read from this tier's baked chunk
 * when this device has cached it (decoded on the boot worker), else draped here, a few ms a frame once the game is
 * ready (before then, everything near the spawn lands before Play: main.js awaits paintSettled). Past PREFETCH + KEEP
 * its mesh is disposed; the data stays, so it can be made again. The builder only places colliders and props.
 */
export function paintTiles(tiles, { mat, name, group, own, drape }) {
  const add = (e, g) => {
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.receiveShadow = true;
    m.visible = e.show;
    m.userData.at = e.at;
    group.add(m);
    own?.objects.push(m);
    e.m = m;
  };
  const local = (e) => {
    const t = e.t, o = t.d.ops;
    if (o) {
      const d = drape(t);
      for (let i = 0; i < o.length; i += 3) d.poly(o[i], o[i + 1], o[i + 2]);
      t.d = d;
    }
    const props = t.parts?.length ? bake(t.parts) : null;
    if (!t.p.length && !props) {
      e.empty = true;
      return;
    }
    const join = (arr, attr) => (props ? [...arr, ...props.attributes[attr].array] : arr);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(join(t.p, 'position'), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(join(t.n, 'normal'), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(join(t.c, 'color'), 3));
    g.computeBoundingSphere();
    props?.dispose();
    add(e, g);
  };
  const land = (e, meshes) => {
    e.busy = false;
    if (!e.want || e.m) return;
    if (!meshes) return local(e);
    for (const c of meshes) {
      const g = new THREE.BufferGeometry();
      for (const [a, arr] of Object.entries(c.attrs)) g.setAttribute(a, new THREE.BufferAttribute(arr, c.sizes[a]));
      g.setIndex(new THREE.BufferAttribute(c.index, 1));
      g.computeBoundingSphere();
      add(e, g);
    }
  };
  const request = (e) => {
    e.busy = true;
    if (!e.file) return landing.push([e, null]);
    loading++;
    loadChunk(e.file).then((m) => landing.push([e, m]), () => landing.push([e, null])).finally(() => loading--);
  };
  const drop = (e) => {
    group.remove(e.m);
    e.m.geometry.dispose();
    if (own) own.objects.splice(own.objects.indexOf(e.m), 1);
    e.m = null;
  };
  const list = [];
  for (const [key, t] of tiles) {
    const e = { t, m: null, at: t.at, show: false, want: false, busy: false, empty: false, file: chunked() ? chunkFile('paint', name, String(key)) : null, land };
    list.push(e);
    PAINTED.push({ name, key: String(key), build: () => (local(e), e.m) });
  }
  group.add(new THREE.Mesh(new THREE.BufferGeometry(), mat));
  return (near) => {
    for (const e of list) {
      e.show = near(e.at, 0);
      if (near(e.at, PREFETCH)) {
        e.want = true;
        if (!e.m && !e.busy && !e.empty) request(e);
      } else if (!near(e.at, PREFETCH + KEEP)) {
        e.want = false;
        if (e.m) drop(e);
      }
      if (e.m) e.m.visible = e.show;
    }
  };
}

/** Make the requested tiles: every one until the game is ready, then a few ms a frame. Call once a frame. */
export function pumpPaint() {
  const end = booted ? performance.now() + BUDGET_MS : Infinity;
  while (landing.length && performance.now() <= end) {
    const [e, m] = landing.shift();
    e.land(e, m);
  }
  if (!loading && !landing.length && settle.length) {
    booted = true;
    while (settle.length) settle.pop()();
  }
}

/** Holds paintSettled until `p` settles: another layer's first tiles (world/groundtiles.js). */
export function holdPaint(p) {
  loading++;
  p.finally(() => loading--);
}

/** Resolves once every tile has landed. */
export const paintSettled = () => new Promise((r) => settle.push(r));
