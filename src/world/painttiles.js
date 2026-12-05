import * as THREE from 'three';
import { bake } from './furniture.js';
import { chunked, chunkFile, loadChunk } from './chunks.js';

/** Every paint tile, for tools/bake-chunks.mjs: { name, key, e } with e.m the built mesh. */
export const PAINTED = [];

/** Stands in for terrain drape(t): with baked chunks it only records the polygons, for a tile whose chunk fails. */
export const drapeLater = (t, drape) => (chunked() ? { ops: [], poly(pts, normal, col) { this.ops.push(pts, normal, col); } } : drape(t));

const landing = [], settle = [];
let loading = 0;

/**
 * One merged mesh per tile of ground paint (t.p/n/c from drape) and small parts (t.parts, baked), hidden until shown.
 * Returns show(near): near(at, pad) says whether a tile's anchors (t.at) are in range, pad metres further out.
 * With baked chunks (unless ?baked=0) every tile's mesh is read from Cache Storage as the world builds and added by pumpPaint
 * before Play (main.js awaits paintSettled), so nothing loads in while playing; a tile not cached yet is draped here.
 * The builder only places colliders and props.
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
    const e = { t, m: null, at: t.at, show: false, file: chunked() ? chunkFile('paint', name, String(key)) : null, land };
    if (e.file) {
      loading++;
      loadChunk(e.file).then((m) => landing.push([e, m]), () => landing.push([e, null])).finally(() => loading--);
    } else local(e);
    if (e.m || e.file) list.push(e);
    PAINTED.push({ name, key: String(key), e });
  }
  if (chunked()) group.add(new THREE.Mesh(new THREE.BufferGeometry(), mat));
  return (near) => {
    for (const e of list) {
      e.show = near(e.at, 0);
      if (e.m) e.m.visible = e.show;
    }
  };
}

/** Add the fetched tiles. Call once a frame. */
export function pumpPaint() {
  while (landing.length) {
    const [e, m] = landing.shift();
    e.land(e, m);
  }
  if (!loading && !landing.length) while (settle.length) settle.pop()();
}

/** Resolves once every tile has landed. */
export const paintSettled = () => new Promise((r) => settle.push(r));
