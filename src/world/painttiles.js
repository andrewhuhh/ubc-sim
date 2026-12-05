import * as THREE from 'three';
import { bake } from './furniture.js';
import { chunked, chunkFile, loadChunk } from './chunks.js';
import { drain } from './stream.js';

const PREFETCH = 240, UPLOAD_MS = 2;

/** Every paint tile, for tools/bake-chunks.mjs: { name, key, e } with e.m the built mesh. */
export const PAINTED = [];

/** Stands in for terrain drape(t): with baked chunks it only records the polygons, for a tile whose chunk fails. */
export const drapeLater = (t, drape) => (chunked() ? { ops: [], poly(pts, normal, col) { this.ops.push(pts, normal, col); } } : drape(t));

const landing = [], settle = [];
let booting = true, loading = 0;

/**
 * One merged mesh per tile of ground paint (t.p/n/c from drape) and small parts (t.parts, baked), hidden until shown.
 * Returns show(near): near(at, pad) says whether a tile's anchors (t.at) are in range, pad metres further out.
 * With baked chunks (?baked=1) a tile's mesh is fetched once the player comes within PREFETCH m of its range and
 * added by pumpPaint, at most UPLOAD_MS a frame after the game is ready; the builder only places colliders and props.
 */
export function paintTiles(tiles, opts) {
  return drain(paintTileSteps(tiles, opts));
}

/** paintTiles as a generator that yields after each tile it builds (world/stream.js). */
export function* paintTileSteps(tiles, { mat, name, group, own, drape }) {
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
    if (!t.p.length && !props) return;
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
    if (!meshes) return local(e);
    for (const c of meshes) {
      const g = new THREE.BufferGeometry();
      for (const [a, arr] of Object.entries(c.attrs)) g.setAttribute(a, new THREE.BufferAttribute(arr, c.sizes[a]));
      g.setIndex(new THREE.BufferAttribute(c.index, 1));
      g.computeBoundingSphere();
      add(e, g);
    }
  };
  const list = [];
  for (const [key, t] of tiles) {
    const e = { t, m: null, at: t.at, show: false, file: chunked() ? chunkFile('paint', name, String(key)) : null, asked: false, land };
    if (!e.file) {
      local(e);
      yield;
    }
    if (e.m || e.file) list.push(e);
    PAINTED.push({ name, key: String(key), e });
  }
  if (chunked()) group.add(new THREE.Mesh(new THREE.BufferGeometry(), mat));
  return (near) => {
    for (const e of list) {
      e.show = near(e.at, 0);
      if (e.file && !e.asked && (e.show || near(e.at, PREFETCH))) {
        e.asked = true;
        loading++;
        loadChunk(e.file).then((m) => landing.push([e, m]), () => landing.push([e, null])).finally(() => loading--);
      }
      if (e.m) e.m.visible = e.show;
    }
  };
}

/** Add fetched tiles, those in range first: all of them while the game loads, then up to UPLOAD_MS a frame. Call once a frame. */
export function pumpPaint() {
  if (landing.length) {
    landing.sort((a, b) => b[0].show - a[0].show);
    const end = performance.now() + UPLOAD_MS;
    do {
      const [e, m] = landing.shift();
      e.land(e, m);
    } while (landing.length && (booting || performance.now() < end));
  }
  if (!loading && !landing.length) while (settle.length) settle.pop()();
}

/** Resolves once every tile asked for so far has landed. */
export const paintSettled = () => new Promise((r) => settle.push(r));

/** The game is playable: from now on tiles land a slice at a time. */
export function paintReady() {
  booting = false;
}
