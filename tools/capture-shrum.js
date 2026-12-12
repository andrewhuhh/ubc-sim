// Gordon B. Shrum Building in isolation. Both versions use the surveyed height and the same University Boulevard cameras.
import * as THREE from 'three';
import { SHELLS, GENERIC_SHELL } from './capture-shell.js';
import { edges } from '../src/landmarks/shapes.js';
import { paintedDoors } from '../src/buildings/doors.js';
import { GROUND_KEYS } from '../src/buildings/materialdata.js';
import { paintMaterial, PAINT } from '../src/render/paint.js';
import { LOOKS, setTextures } from '../src/render/looks.js';
import { bakeTextures } from '../src/render/bake.js';
import { Sky } from '../src/render/sky.js';
import { QUALITY } from '../src/core/quality.js';

// High terrain, sampled along the front every 5 m from -30 to 30 relative to its midpoint.
const BASE = 86.103, GRADE = [88.32, 88.17, 88.09, 88.03, 87.97, 87.88, 87.75, 87.49, 87.13, 86.83, 86.65, 86.6, 86.62];
const LAST = GRADE.length - 1, STEP = 5;

export async function shrumShot(spec, q, size, stage) {
  const [view, when = 'after'] = spec.split('@'), night = q.get('night') === '1';
  const { was, ...b } = SHELLS.shrum;
  const e = edges(b.p).sort((a, b) => b.len - a.len)[0], door = paintedDoors(b)[0];
  const across = (x, z) => (x - e.mx) * e.ux + (z - e.mz) * e.uz;
  const ground = (x, z) => {
    const f = THREE.MathUtils.clamp(across(x, z) / STEP + LAST / 2, 0, LAST), i = Math.min(LAST - 1, Math.floor(f));
    return THREE.MathUtils.lerp(GRADE[i], GRADE[i + 1], f - i);
  };
  const point = (s, y, d) => new THREE.Vector3(e.mx + s * e.ux + d * e.nx, BASE + y, e.mz + s * e.uz + d * e.nz);
  const ds = across(door.x, door.z), dy = ground(door.x, door.z) - BASE;
  // Eye-height views through the four large windows just east of the 6088 entrance.
  const windowView = (s, d, offset = 0) => {
    const centre = point(s, 0, 0), y = ground(centre.x, centre.z) - BASE;
    return [point(s + offset, y + 1.65, d), point(s, y + 1.63, -1.45), 46];
  };
  const views = {
    corner: [point(-41.2, 3.93, 11.0), point(-28.4, 5.55, -2.6), 42],
    patio: [point(-39.4, 3.93, -1.3), point(-30.15, 4.35, -4.05), 48],
    threshold: [point(-31.56, 4.02, -3.59), point(-28.1, 3.93, -4.72), 70],
    counter: [point(-29.45, 4.02, -2.94), point(-27.65, 3.97, -6.56), 66],
    cafe: [point(-27.18, 4.03, -5.15), point(-28.52, 3.89, -1.15), 68],
    labs: [point(-1.45, 3.12, 31), point(-1.45, 3.52, 0), 16.5],
    seating: windowView(7.98, 10.25, 1.2),
    printers: windowView(-6.1, 3.85, -0.76),
    workshop: windowView(-15.52, 4.32, 1.05),
    street: [point(-21.35, 3.5, 42.43), point(-4, 17, 0), 64.35],
    angle: [point(49, 18, 65), point(6.5, 15, -15), 40],
    entrance: [point(ds + 0.35, dy + 1.6, 4.75), point(ds, dy + 2.56, 0), 79],
  };
  if (!Object.hasOwn(views, view) || !['before', 'after'].includes(when)) throw new Error('shrm=<street|angle|entrance|labs|seating|printers|workshop|corner|patio|threshold|counter|cafe>[@before|after]');
  const [eye, target, fov] = views[view], portrait = view === 'entrance';
  const aspect = view === 'labs' ? 4.8 : ['corner', 'patio', 'threshold', 'counter', 'cafe'].includes(view) ? 16 / 9 : ['seating', 'printers', 'workshop'].includes(view) ? 2 : 4 / 3;
  const w = portrait ? Math.round(size * 0.75) : size, h = portrait ? size : Math.round(size / aspect);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot' });
  out.style.width = 'min(100vw, ' + (100 * w / h) + 'vh)';
  out.style.height = 'min(100vh, ' + (100 * h / w) + 'vw)';
  stage.append(out);
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  const look = LOOKS.grounded;
  renderer.toneMapping = look.tone;
  renderer.shadowMap.enabled = !!QUALITY.shadows;
  setTextures(bakeTextures(renderer));
  PAINT.uBrush.value = look.paint.brush;
  PAINT.uBand.value.set(...look.paint.band);
  PAINT.uRim.value = look.paint.rim;
  PAINT.uShadeTint.value.setRGB(...look.paint.shade);
  PAINT.uTexOn.value = look.paint.tex;
  PAINT.uSurf.value = look.paint.surf;
  const cam = new THREE.PerspectiveCamera(fov, w / h, 0.1, 7000);
  cam.position.copy(eye);
  cam.lookAt(target);
  const scene = new THREE.Scene(), group = new THREE.Group();
  scene.add(group);
  const sky = new Sky(scene);
  const lit = sky.update(1 / 60, cam, target, renderer, { hour: night ? 22 : 18.5, day: 10, weather: { clear: 1 }, shadows: !!QUALITY.shadows, storm: false });
  sky.motes.mesh.visible = false;
  PAINT.uFocus.value.copy(eye);
  PAINT.uSkyTint.value.copy(sky.uniforms.horizon.value);
  const data = { buildings: [b], pois: [], areas: [], roads: [], trees: [], shops: [], furniture: {}, entrances: {}, sites: [] };
  if (when === 'before') {
    const { addBuildings } = await import('../src/buildings/buildings.js');
    // heightAt is zero in isolation. Move its datum to the GIS entrance so the generic doors meet the pavement.
    b.y = -dy;
    group.position.y = BASE + dy;
    const shell = addBuildings({ data, group, renderer, special: GENERIC_SHELL });
    for (let i = 0; i < 20 && !shell.meshed.has(b); i++) shell.update(eye);
    if (!shell.meshed.has(b)) throw new Error('Shrum near shell did not build');
    shell.setGlow(lit.glow);
  } else {
    const { prepareShrum, addShrum } = await import('../src/landmarks/shrum.js');
    const M = (color, opts) => paintMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opts }), { far: true });
    addShrum(prepareShrum(data, ground, () => BASE), { group, M }).setGlow(lit.glow);
  }
  // Extrude the sampled profile under the building, flat beyond its ends.
  const stations = [-350, ...GRADE.map((_, i) => (i - LAST / 2) * STEP), 350];
  const pavement = new THREE.PlaneGeometry(1, 1, stations.length - 1, 1), p = pavement.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = point(stations[i % stations.length], 0, i < stations.length ? -350 : 350);
    p.setXYZ(i, v.x, ground(v.x, v.z) - 0.02, v.z);
  }
  pavement.computeVertexNormals();
  const floor = new THREE.Mesh(pavement, paintMaterial(new THREE.MeshStandardMaterial({ color: GROUND_KEYS.pavers, roughness: 1 }), { ground: true }));
  floor.receiveShadow = true;
  scene.add(floor);
  // Count only building draws. Exclude the sky and pavement.
  const count = renderer.info.render, stats = { shrm: view, when, tier: QUALITY.tier, H: b.H, draws: 0, triangles: 0 };
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    mesh.onBeforeRender = () => { stats.draws -= count.calls; stats.triangles -= count.triangles; };
    mesh.onAfterRender = () => { stats.draws += count.calls; stats.triangles += count.triangles; };
  });
  renderer.render(scene, cam);
  return stats;
}
