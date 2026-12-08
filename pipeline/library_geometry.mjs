import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ROOT } from '../tools/browserish.mjs';
import path from 'node:path';

// Isolate the two builders. Count geometry before culling or material batching.
// Run with --previous to check that the relief switch still restores the base.
const previous = process.argv.includes('--previous');
location.search = previous ? '?relief=0' : '?relief=1';
const THREE = await import('three');
const { Merge, T, obb } = await import('../src/landmarks/shapes.js');
const { prepareIkb, addIkb } = await import('../src/landmarks/ikb.js');
const { addKoernerRelief } = await import('../src/landmarks/koerner.js');
const { loadTerrain, baseOf } = await import('../src/world/terrain.js');
const { setProbedTier } = await import('../src/core/quality.js');
const campus = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
await loadTerrain();
const ikb = prepareIkb(campus, () => {}, [-666.5, -757.4]);
const b = campus.buildings.find(b => b.n === 'Walter C. Koerner Library');
const koerner = { ...obb(b.p), y: baseOf(b), P: 7.6 };
koerner.a += Math.PI;

function measure(builder, plan) {
  const batches = new Map(), group = new THREE.Group();
  const merge = mat => {
    if (!batches.has(mat)) batches.set(mat, new Merge());
    return batches.get(mat);
  };
  const M = (color, options) => new THREE.MeshStandardMaterial({ color, ...options });
  const keys = ['stone', 'metal', 'darkMetal', 'darkGlass', 'zinc', 'concrete', 'darkConcrete', 'wood', 'white'];
  const mats = Object.fromEntries(keys.map(k => [k, M(0xffffff)]));
  builder(plan, { M, mats, merge, group, box: (w,h,d) => new THREE.BoxGeometry(w,h,d),
    frameM: o => T(o.x, o.y, o.z, -o.a) });
  let triangles = 0;
  const check = geo => {
    assert.ok(geo.attributes.position.array.every(Number.isFinite));
    assert.ok(geo.attributes.normal.array.every(Number.isFinite));
    triangles += (geo.index?.count ?? geo.attributes.position.count) / 3;
  };
  for (const [mat,batch] of batches) {
    assert.ok(mat?.isMaterial);
    batch.list.forEach(check);
  }
  group.children.forEach(mesh => check(mesh.geometry));
  return triangles;
}

for (const quality of ['low', 'medium', 'high', 'ultra']) {
  setProbedTier(quality);
  const heritage = measure(addIkb, ikb), curtain = measure(addKoernerRelief, koerner);
  assert.ok(heritage > 0 && heritage <= 8000);
  assert.ok(previous ? curtain === 0 : curtain > 0 && curtain <= (quality === 'low' || quality === 'medium' ? 2200 : 3600));
  console.log(quality, { ikb: heritage, koernerDetail: curtain });
}
