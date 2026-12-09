// The Main Mall elevation, using the same landmark and near-building builders as world.js. No campus or terrain fetch.
import * as THREE from 'three';
import '../src/render/instancecolor.js';
import { addLandmarks, CLOCK, obb, at } from '../src/landmarks/landmarks.js';
import { paintMaterial, PAINT } from '../src/render/paint.js';
import { updateGlass } from '../src/render/glass.js';
import { paintedDoors } from '../src/buildings/doors.js';
import { QUALITY } from '../src/core/quality.js';

const FOOT = [-796.8, -703.8, -765.1, -643.8, -749.9, -651.8, -781.4, -713.3];
// 2.6 m of grade across id 2114 makes its podium 7.4 m tall on High. The single flat fixture is at local y 0.
const BASE = -2.6;
const VIEWS = {
  front: [[0, 4.8, 85], [0, 12.4, 0], 32.5],
  angle: [[-46, 12, 77], [0, 11, 0], 31],
  entrance: [[0, 4.5, 27], [0, 5.7, 8], 31],
};

/** Landmark surfaces share material batches across multiple sites. Keep only the triangles on this site, including their UVs and colours. */
function isolate(group, o) {
  group.updateMatrixWorld(true);
  const c = Math.cos(o.a), s = Math.sin(o.a), v = new THREE.Vector3();
  const near = (x, z) => Math.abs((x - o.x) * c + (z - o.z) * s) <= o.L / 2 + 4.5 && Math.abs(-(x - o.x) * s + (z - o.z) * c) <= o.W / 2 + 5;
  group.traverse(m => {
    if (!m.isMesh) return;
    const g = m.geometry, p = g.attributes.position, ids = g.index?.array;
    if (!p || m.isInstancedMesh) { m.visible = false; return; }
    const start = g.drawRange.start, end = Math.min(ids?.length ?? p.count, start + g.drawRange.count), keep = [];
    for (let i = start; i < end; i += 3) {
      let x = 0, z = 0;
      for (let j = 0; j < 3; j++) {
        v.fromBufferAttribute(p, ids?.[i + j] ?? i + j).applyMatrix4(m.matrixWorld);
        x += v.x / 3; z += v.z / 3;
      }
      if (near(x, z)) keep.push(ids?.[i] ?? i, ids?.[i + 1] ?? i + 1, ids?.[i + 2] ?? i + 2);
    }
    if (!keep.length) { m.visible = false; return; }
    if (keep.length < end - start) {
      const sliced = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(g.attributes)) sliced.setAttribute(k, a);
      sliced.setIndex(keep);
      m.geometry = sliced;
    }
  });
}

export async function koernerShot(view, size, stage) {
  if (!Object.hasOwn(VIEWS, view)) throw new Error('model=koerner:front|angle|entrance');
  // The generic wall builder shares a leaf material with trees. Keep the tile loader out of this isolated preview.
  const map = document.createElement('script');
  map.type = 'importmap';
  map.text = JSON.stringify({ scopes: { './src/world/trees.js': { './src/world/chunks.js': "data:text/javascript,export function bakedTrees(){throw Error('isolated building requested baked trees')}" } } });
  document.head.append(map);
  const { addBuildings } = await import('../src/buildings/buildings.js');
  const building = { n: 'Walter C. Koerner Library', id: 2114, p: FOOT, H: 18, l: 5, a: 'library', y: BASE };
  // Supplying the tower prevents the fallback generating an extra building id and changing the library terrace facades.
  const clock = { id: 5781, n: 'Ladner Clock Tower', p: [-667.3, -755, -664.1, -756.6, -665.8, -759.9, -669.1, -758.3], H: 32.5 };
  const data = { buildings: [clock, building], pois: [], areas: [], roads: [], trees: [] };
  const special = addLandmarks.prepare(data);
  const o = obb(FOOT);
  if (-(CLOCK[0] - o.x) * Math.sin(o.a) + (CLOCK[1] - o.z) * Math.cos(o.a) < 0) o.a += Math.PI;
  const pos = ([s, y, t]) => { const [x, z] = at(o, s, t); return new THREE.Vector3(x, BASE + y, z); };
  const w = size, h = Math.round(w * 9 / 16);
  const out = Object.assign(document.createElement('canvas'), { className: 'shot wide', width: w, height: h });
  stage.append(out);
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(w, h, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), landmarks = new THREE.Group(), shell = new THREE.Group();
  addLandmarks({ data, group: landmarks, paint: (m, opt) => paintMaterial(m, { ...opt, far: true }) });
  isolate(landmarks, o);
  const atSite = b => {
    const x = b.p[0] - o.x, z = b.p[1] - o.z;
    return Math.abs(x * Math.cos(o.a) + z * Math.sin(o.a)) < o.L / 2 + 5 && Math.abs(-x * Math.sin(o.a) + z * Math.cos(o.a)) < o.W / 2 + 5;
  };
  const records = data.buildings.filter(atSite);
  const gen = addBuildings({ data: { ...data, buildings: records }, group: shell, renderer, special });
  const focus = new THREE.Vector3(o.x, 0, o.z);
  for (let i = 0; i < 20 && !gen.meshed.has(building); i++) gen.update(focus);
  if (!gen.meshed.has(building)) throw new Error('near shell, including the six door leaves, did not finish building');
  scene.add(landmarks, shell);
  // High terrain is 87.366 m just outside the door and 84.730 m at this footprint's base.
  const grade = BASE + 2.636;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#b7b2a7', roughness: 1 }));
  ground.position.set(o.x, grade, o.z);
  ground.receiveShadow = true;
  scene.add(ground);
  scene.background = new THREE.Color('#c7d6df');
  const sun = new THREE.DirectionalLight('#ffefda', 2.35);
  renderer.shadowMap.enabled = !!QUALITY.shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  sun.castShadow = true;
  sun.shadow.mapSize.set(QUALITY.shadowMap || 2048, QUALITY.shadowMap || 2048);
  Object.assign(sun.shadow.camera, { left: -52, right: 52, top: 45, bottom: -45, near: 0.5, far: 170 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.position.copy(pos([-48, 67, 62]));
  sun.target.position.copy(pos([0, 8, 0]));
  scene.add(new THREE.HemisphereLight('#e2f0ff', '#aaa092', 1.5), sun, sun.target);
  const [eye, aim, fov] = VIEWS[view], cam = new THREE.PerspectiveCamera(fov, w / h, 0.25, 350);
  const door = paintedDoors(building)[0];
  const ds = (door.x - o.x) * Math.cos(o.a) + (door.z - o.z) * Math.sin(o.a);
  const centred = ([s, y, t]) => pos([s + ds, y, t]);
  cam.position.copy(centred(eye));
  cam.lookAt(centred(aim));
  PAINT.uFocus.value.copy(cam.position);
  PAINT.uSkyTint.value.set('#bbd5e7');
  updateGlass(0.35);
  renderer.render(scene, cam);
  return { view, tier: QUALITY.tier, eye: cam.position.toArray(), aim: centred(aim).toArray(), fov, podium: building.H, leaves: door.leaves, near: gen.meshed.size, buildings: records.map(b => b.id), draws: renderer.info.render.calls, triangles: renderer.info.render.triangles };
}
