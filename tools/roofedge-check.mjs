// Roof edge check (world/colliders.js, world/drawn.js): a drawn sloped roof shape is solid only where its face stands
// over the shape's bottom. Off a triangle, inside its box, the cut planes drop below the bottom and the column is empty:
// no walkable top there and no wall either (AGA-585, a walker held in mid-air under the Life Building's eave).
// A lone sloped triangle is drawn and probed on and off its face, then the Life Building's eave at the reported spot.
// node tools/roofedge-check.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';

const THREE = await import('three');
const { loadTerrain, heightAt, GROUND } = await import('../src/world/terrain.js');
const { colliders } = await import('../src/world/colliders.js');
const { drawnColliders } = await import('../src/world/drawn.js');
const { Physics } = await import('../src/world/physics.js');

let checks = 0;
const check = (name, fn) => { fn(); checks++; console.log('ok  ' + name); };
const drain = (roots, physics) => { for (const run = drawnColliders(roots, physics); !run.next().done;); };
await loadTerrain('data/terrain.bin');
const ground = (x, z) => heightAt(x, z) + GROUND;

// A walkable triangle 6 m up, rising 1.5 m over 6 m: corners A (0, 0), B (6, 0) and C (0, 6), local to (X0, Z0).
const X0 = 1500, Z0 = 1500, Y0 = ground(X0, Z0) + 6;
{
  const physics = new Physics({ buildings: [] });
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1.5, 6, 6, 0, 0], 3));
  const tri = new THREE.Mesh(g, new THREE.MeshStandardMaterial());
  tri.position.set(X0, Y0, Z0);
  const root = new THREE.Group().add(tri);
  drain([root], physics);
  const shapes = [];
  colliders.query(X0 - 1, Z0 - 1, X0 + 7, Z0 + 7, (s) => shapes.push(s));
  assert.equal(shapes.length, 1, 'the triangle draws one roof shape');
  const face = (x, z) => Y0 + (z / 6) * 1.5;
  // Just past the long edge the edge's cut plane drops 60 m a metre and passes the shape's bottom 5 cm out; points 6 to
  // 14 cm out stand over that plane between the bottom and the ground.
  const past = (ds) => [0.25, 0.5, 0.75].flatMap((k) => ds.map((d) => [6 * k + d / Math.SQRT2, 6 * (1 - k) + d / Math.SQRT2]));
  const off = past([0.07, 0.1, 0.13]), rim = past([0.052, 0.055, 0.06]);

  check('a walker lands on the face', () => {
    for (const [x, z] of [[1, 1], [2, 3], [4, 1]]) assert.ok(Math.abs(physics.groundAt(X0 + x, Z0 + z, face(x, z) + 0.3, ground(X0 + x, Z0 + z)) - face(x, z)) < 1e-6, x + ',' + z);
  });
  check('off the face inside its box there is no top at any height', () => {
    for (const [x, z] of off) {
      const base = ground(X0 + x, Z0 + z);
      for (let y = Y0 - 2; y < Y0 + 3; y += 0.05) assert.equal(physics.groundAt(X0 + x, Z0 + z, y, base), base, 'a top at ' + x + ',' + z + ' for a walker at ' + y.toFixed(2));
    }
  });
  check('off the face a walker whose body crosses the shape\'s bottom is not pushed', () => {
    for (const [x, z] of [...off, ...rim]) {
      for (let y = Y0 - 2; y < Y0 + 2; y += 0.05) {
        const p = new THREE.Vector3(X0 + x, y, Z0 + z);
        physics.resolve(p, 0.36, 1.7);
        assert.ok(Math.hypot(p.x - X0 - x, p.z - Z0 - z) < 1e-9, 'pushed at ' + x + ',' + z + ' y ' + y.toFixed(2));
      }
    }
  });
  check('the face still holds from the side and from below', () => {
    const p = new THREE.Vector3(X0 + 1.5, Y0 - 1, Z0 + 1.5);
    physics.resolve(p, 0.36, 1.7);
    assert.ok(Math.hypot(p.x - X0 - 1.5, p.z - Z0 - 1.5) > 0.3, 'a walker inside the slab is pushed out');
    assert.ok(physics.ceilingAt(X0 + 1, Z0 + 1, Y0 - 3) < Y0, 'the face is a ceiling from below');
  });
  colliders.remove(shapes[0].g);
}

// The Life Building's eave over its south-east wall, where a walker was reported held 7 m up: between the ground and the
// roof there is nothing to stand on.
{
  const { addLandmarks } = await import('../src/landmarks/landmarks.js');
  const { prepareNorthShore } = await import('../src/landmarks/northshore.js');
  const { prepareMacInnes } = await import('../src/landmarks/macinnes.js');
  const { initClearance } = await import('../src/world/clear.js');
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
  data.lots = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/lots.json'), 'utf8'));
  addLandmarks.prepare(data);
  prepareNorthShore(data);
  prepareMacInnes(data);
  initClearance(data);
  const marks = new THREE.Group();
  addLandmarks({ data, group: marks, paint: (m) => m });
  const physics = new Physics(data);
  drain([marks], physics);
  const X = -402.6, Z = -726;
  check('no top in mid-air under the Life Building eave', () => {
    const base = ground(X, Z), roof = physics.groundAt(X, Z, 1e4, base);
    assert.ok(roof > base + 8, 'the eave roof is over the spot');
    for (let y = base; y < roof - 1; y += 0.05) assert.equal(physics.groundAt(X, Z, y, base), base, 'a top for a walker at ' + y.toFixed(2));
  });
}

console.log('roofedge-check: ' + checks + ' checks passed');
