// Henry Angus Building and the David Lam Centre (landmarks/angus.js) alone on a stand-in of their site: angus=<view>
// [@before|after][&night=1][&open=1]. The two OSM records are copied from data/campus.json with their bases (y), and the
// terrain round them is sampled every 9 m on the plan's own frame (GRID: s from -126 to 81 along Main Mall, t from -60 to
// 48 away from it). `before` builds the records as the generic shells (buildings/buildings.js) they were; `after`, the
// default, the landmark. open=1 (after) opens the Sauder interior inside it as the game does, its furniture and floors
// behind the glass and its doors cut. Views in VIEWS, most of them from where a reference photo was taken.
// Stats: the draws and triangles of the buildings alone, and with open=1 how many props stand outside their floor.
import * as THREE from 'three';
import '../src/render/instancecolor.js';
import { GENERIC_SHELL } from './capture-shell.js';
import { ANGUS, at } from '../src/landmarks/angusdata.js';
import { GROUND_KEYS } from '../src/buildings/materialdata.js';
import { paintMaterial, PAINT } from '../src/render/paint.js';
import { LOOKS, setTextures } from '../src/render/looks.js';
import { bakeTextures } from '../src/render/bake.js';
import { Sky } from '../src/render/sky.js';
import { QUALITY } from '../src/core/quality.js';

const RECORDS = [
  {"p":[-674.4,-492,-671.5,-486.6,-700,-471.6,-692.5,-457.7,-664.1,-472.8,-660.5,-468.1,-643.7,-476.9,-677.9,-540.1,-675.8,-547.5,-681.6,-558.5,-720.6,-537.9,-714.7,-527,-711,-528.9,-707.1,-521.5,-699.4,-525.6,-697.7,-522.3,-692.2,-525.2,-690.1,-521.4,-708.9,-511.4,-693.2,-482.1],"H":21.4,"id":9162,"n":"Henry Angus Building","ad":"2053 Main Mall","y":86.6540023803711},
  {"p":[-732.7,-602,-734.1,-597.7,-734.1,-594.6,-732.3,-590.9,-735.3,-589.2,-731.7,-583.3,-735.5,-581.2,-720,-552.8,-710,-558.2,-703.9,-546.8,-688.4,-555,-694.6,-566.5,-691.5,-568.2,-707,-596.6,-710.4,-594.7,-714.8,-601.3,-716.7,-601.6,-719.1,-600.9,-720.1,-602.9,-724.2,-605,-729.2,-604.6],"H":24.1,"id":9163,"l":6,"ad":"2015 Main Mall","y":85.28317016855166},
];
const GRID = {
  s0: -126, t0: -60, step: 9,
  h: [
[88.5, 88.4, 88.5, 88.5, 88.6, 88.7, 88.8, 88.9, 89, 89.1, 89.3, 89.4, 89.5, 89.6, 89.7, 89.9, 90, 90.1, 90.2, 90.3, 90.4, 90.5, 90.5, 90.4],
    [88.5, 88.4, 88.4, 88.5, 88.6, 88.7, 88.8, 88.9, 89, 89.1, 89.2, 89.3, 89.5, 89.6, 89.7, 89.8, 89.9, 90, 90.1, 90.3, 90.4, 90.5, 90.5, 90.4],
    [88.5, 88.4, 88.4, 88.5, 88.5, 88.6, 88.8, 88.9, 89, 89.1, 89.2, 89.3, 89.4, 89.6, 89.7, 89.8, 89.9, 90, 90.1, 90.2, 90.3, 90.4, 90.4, 90.4],
    [88.2, 88.1, 88.3, 88.4, 88.5, 88.5, 88.6, 88.9, 89, 89.1, 89.3, 89.5, 89.6, 89.7, 89.7, 89.8, 89.8, 89.9, 90, 90.1, 90.3, 90.3, 90.3, 90.4],
    [87.9, 87.9, 88.2, 88.4, 88.4, 88.4, 88.5, 88.9, 89, 89.1, 89.4, 89.6, 89.7, 89.7, 89.7, 89.5, 89.4, 89.6, 89.9, 90.1, 90.2, 90.3, 90.3, 90.4],
    [87.5, 87.6, 88.1, 87.9, 87.7, 87.9, 88.3, 88.6, 88.8, 88.8, 89, 89.1, 89, 88.9, 88.7, 88.5, 88.3, 88.7, 89.4, 89.9, 90.2, 90.2, 90.3, 90.4],
    [87, 87.2, 87.8, 86.9, 86.4, 87.2, 87.9, 88.2, 88.4, 88.4, 88.5, 88.5, 88.2, 87.9, 87.6, 87.3, 87.3, 88, 88.6, 89.3, 90.2, 90.2, 90.2, 90.3],
    [86.6, 86.7, 86.9, 85.7, 85.4, 86.5, 87.5, 87.9, 88, 88.1, 88.1, 88.1, 87.9, 87.5, 87.1, 86.7, 87, 88.2, 88.8, 89.5, 90.2, 90.2, 90.2, 90.3],
    [86.2, 86.2, 86.1, 85.6, 85.5, 86.4, 87.2, 87.5, 87.7, 87.9, 88.1, 88.1, 88, 87.8, 87.4, 87, 87.2, 88.6, 89.7, 90, 90, 89.9, 90, 90.2],
    [85.8, 85.8, 86, 86.1, 86.2, 86.7, 87.1, 87.3, 87.5, 87.8, 87.9, 88, 88, 88, 87.9, 87.7, 87.8, 88.7, 89.7, 89.9, 89.7, 89.6, 89.8, 90.1],
    [85.5, 85.5, 85.8, 86.1, 86, 86.4, 86.8, 87.1, 87.2, 87.4, 87.5, 87.7, 88, 88.2, 88.1, 88, 87.8, 88.3, 89.4, 89.7, 89.4, 89.4, 89.7, 90.1],
    [85.1, 85.1, 85.4, 85.7, 85.8, 86.1, 86.6, 86.8, 86.9, 87, 87.1, 87.3, 87.8, 88.2, 88.2, 88.2, 88.1, 88.5, 89.1, 89.4, 89, 89, 89.5, 89.9],
    [84.7, 84.8, 85.1, 85.3, 85.4, 85.9, 86.3, 86.5, 86.6, 86.8, 86.8, 87.1, 87.4, 87.8, 88, 88.1, 88.3, 88.6, 88.9, 88.9, 88.6, 88.7, 89.2, 89.6],
  ],
};
const ground = (x, z) => {
  const { x: X, z: Z, a } = ANGUS.frame, c = Math.cos(a), n = Math.sin(a), s = (x - X) * c + (z - Z) * n, t = (z - Z) * c - (x - X) * n, h = GRID.h;
  const fs = Math.min(h[0].length - 1.001, Math.max(0, (s - GRID.s0) / GRID.step)), ft = Math.min(h.length - 1.001, Math.max(0, (t - GRID.t0) / GRID.step));
  const i = Math.floor(fs), j = Math.floor(ft), u = fs - i, v = ft - j;
  return (h[j][i] * (1 - u) + h[j][i + 1] * u) * (1 - v) + (h[j + 1][i] * (1 - u) + h[j + 1][i + 1] * u) * v;
};

/** Eye and target as [s, t, height over the ground there], and the vertical field of view. */
const VIEWS = {
  mall: [[4, -92, 1.7], [2, -29, 9], 52],
  corner: [[84, -72, 2.5], [30, -20, 8], 50],
  boulevard: [[86, -17, 1.7], [48, -17, 8.5], 46],
  north: [[-86, -46, 1.7], [-46, -26, 9.5], 62],
  northwing: [[-52, -78, 1.7], [-52, -25, 9], 60],
  lam: [[-112, -62, 1.7], [-70, -15, 8], 52],
  terrace: [[26, -40, 1.7], [-12, -28, 4.5], 62],
  signwall: [[-50, -46, 1.7], [-24, -29, 4], 62],
  tower: [[72, 58, 1.7], [30, 10, 13], 58],
  lane: [[-52, 44, 1.7], [-18, 8, 8], 66],
  door: [[19, -36, 1.7], [15.3, -23.6, 1.8], 58],
  library: [[-104, -40, 1.7], [-96, -12, 2.5], 52],
  sidedoor: [[50, 1, 1.7], [40, -2.6, 1.6], 58],
  offices: [[36, -47, 7], [22, -29, 8], 50],
  aerial: [[60, -140, 95], [-18, -6, 2], 46],
  aerialback: [[-10, 130, 85], [-14, -6, 2], 46],
};

export async function angusShot(spec, q, size, stage) {
  const [view, when = 'after'] = spec.split('@'), night = q.get('night') === '1', V = VIEWS[view];
  if (!V || !['before', 'after'].includes(when)) throw new Error('angus=<' + Object.keys(VIEWS).join('|') + '>[@before|after]');
  const spot = ([s, t, h]) => { const [x, z] = at(s, t); return new THREE.Vector3(x, ground(x, z) + h, z); };
  const eye = spot(V[0]), target = spot(V[1]), w = size, h = Math.round((size * 9) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot wide' });
  stage.append(out);
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true }), look = LOOKS.grounded;
  renderer.toneMapping = look.tone;
  renderer.shadowMap.enabled = !!QUALITY.shadows;
  renderer.setSize(w, h, false);
  setTextures(bakeTextures(renderer));
  PAINT.uBrush.value = look.paint.brush;
  PAINT.uBand.value.set(...look.paint.band);
  PAINT.uRim.value = look.paint.rim;
  PAINT.uShadeTint.value.setRGB(...look.paint.shade);
  PAINT.uTexOn.value = look.paint.tex;
  PAINT.uSurf.value = look.paint.surf;
  const cam = new THREE.PerspectiveCamera(V[2], w / h, 0.1, 7000);
  cam.position.copy(eye);
  cam.lookAt(target);
  const scene = new THREE.Scene(), group = new THREE.Group();
  scene.add(group);
  const sky = new Sky(scene);
  const lit = sky.update(1 / 60, cam, target, renderer, { hour: night ? 22 : +q.get('hour') || 10.5, day: 10, weather: { clear: 1 }, shadows: !!QUALITY.shadows, storm: false });
  sky.motes.mesh.visible = false;
  PAINT.uFocus.value.copy(eye);
  PAINT.uSkyTint.value.copy(sky.uniforms.horizon.value);
  const data = { buildings: structuredClone(RECORDS), pois: [], areas: [], roads: [], trees: [], shops: [], furniture: {}, entrances: {}, sites: [] };
  const stats = { angus: view, when, tier: QUALITY.tier, draws: 0, triangles: 0 };
  if (when === 'before') {
    const { addBuildings } = await import('../src/buildings/buildings.js');
    const shell = addBuildings({ data, group, renderer, special: GENERIC_SHELL, lots: null });
    for (let i = 0; i < 400; i++) shell.update(eye);
    shell.setGlow(lit.glow);
  } else {
    const { prepareAngus, addAngus } = await import('../src/landmarks/angus.js');
    const M = (color, opts) => paintMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opts }), { far: true });
    addAngus(prepareAngus(data, ground), { group, M }).setGlow(lit.glow);
    if (q.get('open') === '1') stats.outside = await openInterior(data, group, scene);
  }
  const floor = new THREE.PlaneGeometry(700, 700, 140, 140).rotateX(-Math.PI / 2), p = floor.attributes.position, [mx, mz] = at(-10, -8);
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + mx, ground(p.getX(i) + mx, p.getZ(i) + mz) + 0.1, p.getZ(i) + mz);
  floor.computeVertexNormals();
  const site = new THREE.Mesh(floor, paintMaterial(new THREE.MeshStandardMaterial({ color: GROUND_KEYS.pavers, roughness: 1 }), { ground: true }));
  site.receiveShadow = true;
  scene.add(site);
  const count = renderer.info.render;
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    mesh.onBeforeRender = () => { stats.draws -= count.calls; stats.triangles -= count.triangles; };
    mesh.onAfterRender = () => { stats.draws += count.calls; stats.triangles += count.triangles; };
  });
  renderer.render(scene, cam);
  return stats;
}

/** Opens the interior where Interiors does (real Physics and Interiors, on the prepared records) and counts props past the walls of their floor. */
async function openInterior(data, group, scene) {
  const [{ Physics }, { Interiors }] = await Promise.all([import('../src/world/physics.js'), import('../src/interiors/interiors.js')]);
  const physics = new Physics(data), interiors = new Interiors(data, { group }, physics, scene), e = interiors.find({ id: ANGUS.id });
  interiors.openEntry(e, true);
  const { room } = interiors.open.get(e.rec);
  let n = 0;
  for (const list of room.props.values()) for (const it of list) if (!room.within(it.s, it.t, it.y + 0.5)) n++;
  return n;
}
