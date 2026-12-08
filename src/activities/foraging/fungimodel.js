// A fungus as a model: the cluster of caps, shelves, puffs, teeth, folds or a nest that fungi.js plants in the world,
// photographs and puts in the backpack. Seeded, so the same id and seed always build the same cluster.
import * as THREE from 'three';
import { FUNGI } from './fungiloot.js';

const MATERIALS = new Map();
const NEST_PROFILE = [new THREE.Vector2(0.05, 0), new THREE.Vector2(0.38, 0.03), new THREE.Vector2(0.55, 0.2), new THREE.Vector2(0.6, 0.48), new THREE.Vector2(0.5, 0.58), new THREE.Vector2(0.34, 0.5)];
const GEO = {
  stem: new THREE.CylinderGeometry(0.055, 0.075, 1, 7),
  cap: new THREE.SphereGeometry(0.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
  spot: new THREE.SphereGeometry(1, 5, 3),
  shelf: new THREE.SphereGeometry(0.19, 10, 5),
  puff: new THREE.DodecahedronGeometry(1, 1),
  body: new THREE.DodecahedronGeometry(1, 2),
  tooth: new THREE.ConeGeometry(0.018, 1, 5),
  fold: new THREE.CylinderGeometry(0.035, 0.05, 1, 6),
  nest: new THREE.LatheGeometry(NEST_PROFILE, 24),
  egg: new THREE.SphereGeometry(1, 10, 7),
};

export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function random(seed) {
  let s = seed || 1;
  return () => {
    s += 0x6d2b79f5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeMaterials(spec) {
  if (MATERIALS.has(spec.id)) return MATERIALS.get(spec.id);
  const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.88, flatShading: true, ...extra });
  const materials = {
    cap: material(spec.cap),
    stem: material(spec.stem || spec.accent || '#ddd2b8'),
    accent: material(spec.accent || spec.cap),
    spot: material('#f4ead1'),
  };
  MATERIALS.set(spec.id, materials);
  return materials;
}

export function makeCluster(spec, size, rand) {
  const root = new THREE.Group();
  const mat = makeMaterials(spec);
  const addCap = (x, z, scale, lean = 0) => {
    const h = 0.22 + scale * 0.28;
    const stem = new THREE.Mesh(GEO.stem, mat.stem);
    stem.position.set(x, h / 2, z);
    stem.scale.y = h;
    stem.rotation.z = lean;
    const cap = new THREE.Mesh(GEO.cap, mat.cap);
    cap.scale.set(scale, 0.42 + scale * 0.18, scale);
    cap.position.set(x + Math.sin(lean) * h * 0.35, h, z);
    if (spec.spots) {
      for (let i = 0; i < 5; i++) {
        const a = rand() * Math.PI * 2, r = rand() * 0.12 * scale;
        const spot = new THREE.Mesh(GEO.spot, mat.spot);
        spot.scale.setScalar(0.018);
        spot.position.set(cap.position.x + Math.cos(a) * r, h + 0.09 * scale, cap.position.z + Math.sin(a) * r);
        root.add(spot);
      }
    }
    root.add(stem, cap);
  };

  if (spec.family === 'cap') {
    const n = 2 + Math.round(size * 5);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, r = i ? 0.12 + rand() * 0.34 : 0;
      addCap(Math.cos(a) * r, Math.sin(a) * r, 0.65 + rand() * 0.7, (rand() - 0.5) * 0.18);
    }
  } else if (spec.family === 'shelf') {
    const n = 3 + Math.round(size * 6);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, r = 0.05 + rand() * 0.28;
      const shelf = new THREE.Mesh(GEO.shelf, i % 2 ? mat.cap : mat.accent);
      shelf.scale.set(0.8 + rand() * 0.7, 0.18, 0.6 + rand() * 0.5);
      shelf.position.set(Math.cos(a) * r, 0.06 + i * 0.025, Math.sin(a) * r);
      shelf.rotation.y = a;
      root.add(shelf);
    }
  } else if (spec.family === 'puff') {
    const n = 3 + Math.round(size * 7);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, r = rand() * 0.32, s = 0.08 + rand() * 0.12;
      const puff = new THREE.Mesh(GEO.puff, i % 3 ? mat.cap : mat.accent);
      puff.scale.setScalar(s);
      puff.position.set(Math.cos(a) * r, s * 0.8, Math.sin(a) * r);
      root.add(puff);
    }
  } else if (spec.family === 'mane') {
    const body = new THREE.Mesh(GEO.body, mat.cap);
    body.scale.setScalar(0.28 + size * 0.08);
    body.position.y = 0.32;
    root.add(body);
    for (let i = 0; i < 22; i++) {
      const a = rand() * Math.PI * 2, r = rand() * 0.24, h = 0.08 + rand() * 0.2;
      const tooth = new THREE.Mesh(GEO.tooth, mat.accent);
      tooth.scale.y = h;
      tooth.position.set(Math.cos(a) * r, 0.18 + rand() * 0.25, Math.sin(a) * r);
      tooth.rotation.z = Math.PI;
      root.add(tooth);
    }
  } else if (spec.family === 'coral') {
    for (let i = 0; i < 18; i++) {
      const a = rand() * Math.PI * 2, r = rand() * 0.28, h = 0.18 + rand() * 0.35;
      const fold = new THREE.Mesh(GEO.fold, i % 3 ? mat.cap : mat.accent);
      const width = 0.75 + rand() * 0.6;
      fold.scale.set(width, h, width);
      fold.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      fold.rotation.z = (rand() - 0.5) * 0.35;
      root.add(fold);
    }
  } else if (spec.family === 'nest') {
    const cup = new THREE.Mesh(GEO.nest, mat.cap);
    cup.scale.setScalar(0.85 + size * 0.35);
    root.add(cup);
    const eggs = 4 + Math.round(size * 3);
    for (let i = 0; i < eggs; i++) {
      const a = rand() * Math.PI * 2, r = rand() * 0.26;
      const egg = new THREE.Mesh(GEO.egg, mat.accent);
      const s = 0.09 + rand() * 0.025;
      egg.scale.set(s, s * 0.6, s);
      egg.position.set(Math.cos(a) * r, 0.47 + rand() * 0.035, Math.sin(a) * r);
      root.add(egg);
    }
  }

  const scale = spec.family === 'nest' ? 1 : 0.8 + size * 0.55;
  root.scale.setScalar(scale);
  root.rotation.y = rand() * Math.PI * 2;
  root.traverse((obj) => { if (obj.isMesh) { obj.castShadow = true; obj.receiveShadow = true; } });
  return root;
}

const BY_ID = Object.fromEntries(FUNGI.map((it) => [it.id, it]));

/** A fungus as it sits in the backpack (the inventory tile and the held item). */
export function fungiBagModel(id) {
  const spec = BY_ID[id];
  return spec ? makeCluster(spec, 0.35, random(hashString(id + ':bag'))) : null;
}

const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });

/** A placed cluster's outline proxy under `parent` (render/highlight.js): hidden meshes on its own parts' shared geometries, so only that cluster lights up and nothing uploads or compiles. */
export function clusterProxy(spawn, parent) {
  if (spawn.proxy) return spawn.proxy;
  const g = new THREE.Group();
  g.name = 'fungi-target';
  for (const [geo, matrix] of spawn.parts) {
    const m = new THREE.Mesh(geo, HIDDEN);
    m.matrixAutoUpdate = false;
    m.matrix.copy(matrix);
    m.frustumCulled = false;
    g.add(m);
  }
  parent.add(g);
  return (spawn.proxy = g);
}

/** Takes a cluster's outline proxy out of the scene. */
export function dropProxy(spawn) {
  spawn.proxy?.removeFromParent();
  spawn.proxy = null;
}
