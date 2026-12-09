// The Ladner Clock Tower and what stands on it (landmark=clock@<title|ground|far>[&h=<m>]): the tower from
// landmarks/landmarks.js, built from its two OSM building records, with the Skyline line's rooftop swing mast from
// activities/races/lines.js (rig, coursedata.js), under a stand-in evening sky on flat ground. `title` is the clock title
// shot at the start of its sweep (render/introcam.js, as the loader's still frames it), `ground` a player's eye 30 m
// off the tower, `far` one 300 m out. `h` builds the tower at that height (KINDS.clock.h; 32.7 is the
// tower before it was raised to 36.8). The ground is y 0 here, so the mast, placed in world metres, drops by the
// tower's base (TOWER_Y, the terrain under it). Stats: the tower's roof and the mast's foot above the tower's base,
// and the gap between them (negative: the foot sits in the roof).
import * as THREE from 'three';
import '../src/render/instancecolor.js';

const TOWER_Y = 85.554;
const TOWER = [
  { p: [-667.3, -755, -664.1, -756.6, -665.8, -759.9, -669.1, -758.3], H: 32.5, id: 5781, n: 'Ladner Clock Tower' },
  { p: [-665.8, -759.9, -669.1, -758.3, -667.4, -755, -664.1, -756.6], H: 36.9, id: 5782, m: 32.5, pt: 1 },
];

/** Keeps only what addLandmarks drew within 12 m of the tower: the other landmarks stand on y 0 here, not their ground. */
function near(group, [cx, cz]) {
  group.updateMatrixWorld(true);
  const v = new THREE.Vector3(), close = (x, z) => Math.hypot(x - cx, z - cz) < 12;
  group.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(), p = g.attributes.position, keep = [];
    for (let t = 0; t < p.count; t += 3) {
      let x = 0, z = 0;
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(p, t + k).applyMatrix4(o.matrixWorld);
        x += v.x / 3;
        z += v.z / 3;
      }
      if (close(x, z)) keep.push(t);
    }
    if (keep.length * 3 === p.count) return;
    for (const name of Object.keys(g.attributes)) {
      const a = g.attributes[name], out = new a.array.constructor(keep.length * 3 * a.itemSize);
      keep.forEach((t, i) => out.set(a.array.subarray(t * a.itemSize, (t + 3) * a.itemSize), i * 3 * a.itemSize));
      g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize, a.normalized));
    }
    g.clearGroups();
    o.geometry = g;
    if (Array.isArray(o.material)) o.material = o.material[0];
  });
}

export async function clockShot(spec, h, size, stage) {
  const view = spec.split('@')[1] || 'title';
  if (!['title', 'ground', 'far'].includes(view)) throw new Error('landmark=clock@<title|ground|far>');
  const { KINDS } = await import('../src/world/anchors.js');
  if (h) KINDS.clock.h = +h;
  document.documentElement.dataset.shot = 'clock';
  const [{ addLandmarks, CLOCK }, { COURSES }, { ParkourLines }, { merge }, { propMaterial }, { IntroCam, SHOTS }, { sunDirection }] = await Promise.all([
    import('../src/landmarks/landmarks.js'), import('../src/activities/races/coursedata.js'), import('../src/activities/races/lines.js'),
    import('../src/activities/kit/clubkit.js'), import('../src/activities/kit/socialkit.js'), import('../src/render/introcam.js'), import('../src/render/sky.js'),
  ]);
  const data = { buildings: TOWER.map((b) => ({ ...b })), pois: [], areas: [], roads: [], trees: [] };
  addLandmarks.prepare(data);
  const scene = new THREE.Scene(), tower = new THREE.Group();
  addLandmarks({ data, group: tower, paint: (m) => m });
  near(tower, CLOCK);
  const parts = [];
  for (const r of COURSES.find((c) => c.id === 'skyline').rig) if (r[0] === 'mast' && Math.hypot(r[1] - CLOCK[0], r[2] - CLOCK[1]) < 5) ParkourLines.prototype.rig(parts, r);
  if (!parts.length) throw new Error('no Skyline mast on the clock tower');
  const mast = new THREE.Mesh(merge(parts), propMaterial());
  mast.position.y = -TOWER_Y;
  scene.add(tower, mast);
  scene.updateMatrixWorld(true);
  const foot = new THREE.Box3().setFromObject(mast).min.y, roof = KINDS.clock.h;

  const w = size, ht = Math.round((size * 9) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: ht, className: 'shot wide' });
  stage.append(out);
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, ht, false);
  const bg = Object.assign(document.createElement('canvas'), { width: 2, height: 256 }), g = bg.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#3d5f9c');
  grad.addColorStop(1, '#d9b9a6');
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 256);
  scene.background = new THREE.CanvasTexture(bg);
  scene.background.colorSpace = THREE.SRGBColorSpace;
  scene.fog = new THREE.Fog('#d9b9a6', 400, 2500);
  const intro = new IntroCam({ reveal() {} });
  const sun = new THREE.DirectionalLight('#ffd2a0', 2.2);
  sun.position.copy(sunDirection(intro.hour, intro.view.day)).multiplyScalar(500);
  scene.add(new THREE.HemisphereLight('#b8c4e0', '#4a4a40', 1.1), sun);
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2).translate(CLOCK[0], -0.02, CLOCK[1]), new THREE.MeshStandardMaterial({ color: '#5f7a45', roughness: 1 })));

  const cam = new THREE.PerspectiveCamera(SHOTS.clock.fov, w / ht, 0.5, 5000);
  if (view === 'title') intro.update(0, 0, cam, true);
  else {
    const d = view === 'ground' ? 30 : 300, a = 2.2;
    cam.fov = 70;
    cam.position.set(CLOCK[0] + Math.cos(a) * d, 1.6, CLOCK[1] + Math.sin(a) * d);
    cam.lookAt(CLOCK[0], view === 'ground' ? 26 : 14, CLOCK[1]);
    cam.updateProjectionMatrix();
  }
  renderer.render(scene, cam);
  const r2 = (v) => Math.round(v * 100) / 100;
  return { view, roof: r2(roof), mastFoot: r2(foot), gap: r2(foot - roof), mastTop: r2(new THREE.Box3().setFromObject(mast).max.y) };
}
