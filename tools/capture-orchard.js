// Orchard Commons (landmarks/orchard.js) alone on a stand-in of its site, from a few views that match its reference
// photos, with the real avatar for scale: orchard=<view>[@before|after][&night=1] (night: the windows' glow on). The four OSM records are
// copied from data/campus.json with their bases (y) and the terrain round them is sampled every 5 m on the frame of
// Bartlett House's longest wall (GRID: u from -60 to 90 along it, v from -80 to 70 across; tools: heightAt). `before`
// builds the four records as the generic shells (buildings/buildings.js) they were; `after`, the default, the landmark.
// Views: west (from West Mall across the court, the Perkins+Will photo), court (over Agronomy Road and West Mall at the
// lawn court), aerial (the rendering), east (Bartlett's back and the dining hall), end (Braeburn's West Mall end from
// the path), roof (Bartlett's roof and the Skyline mast's spot).
// Stats: each tower's top and floors, the podium and Vantage tops, the triangles drawn, and whether the Skyline mast
// (activities/races/coursedata.js rig) stands on Bartlett's roof clear of everything drawn on it.
import * as THREE from 'three';
import '../src/render/instancecolor.js';

export const ORCHARD = {
  podium: {"id": 1060, "k": "residential", "H": 20.1, "l": 4, "y": 84.078, "p": [-430.1, 8.4, -429.6, 8.2, -431.6, 4.3, -458.8, 18.7, -461.8, 13.1, -466.9, 15.8, -494.5, -35.9, -521.4, -21.9, -489.2, 38.4, -523.6, 56.5, -515.1, 72.4, -481.1, 54.5, -482.1, 52.6, -473.6, 48.1, -504.1, -9.4, -498.7, -12.3, -499.9, -14.5, -492.9, -18.1, -469.7, 25.8, -466.6, 24.2, -460.6, 35.6, -468, 39.5, -465.6, 43.9, -459.8, 40.8, -458.8, 42.7, -420.6, 22.6, -428, 8.7, -429.5, 9.5]},
  braeburn: {"n": "Braeburn House", "id": 6053, "k": "dormitory", "H": 53, "l": 18, "y": 84.88, "p": [-565.9, -23.7, -563.1, -18.4, -565.3, -17.2, -561.7, -10.5, -504.1, -40.7, -505.3, -43.1, -503, -44.4, -508.1, -53.9]},
  link: {"id": 6054, "H": 4, "y": 86.206, "p": [-516.9, -24.2, -510.5, -27.5, -514.6, -35.2, -520.9, -31.8]},
  bartlett: {"n": "Bartlett House", "id": 6056, "k": "dormitory", "H": 61.4, "l": 18, "ih": 53, "y": 84.792, "p": [-473.6, 48.1, -465.6, 43.9, -468, 39.5, -460.6, 35.6, -466.6, 24.2, -469.7, 25.8, -492.9, -18.1, -499.9, -14.5, -498.7, -12.3, -504.1, -9.4]},
};
const GRID = {
  u0: -60, v0: -80, step: 5,
  h: [
    [93.2, 93.5, 93.9, 94.2, 94.3, 94.3, 94.1, 93.8, 93.4, 93.1, 93, 93, 92.9, 92.7, 92.4, 92.1, 91.9, 91.8, 91.8, 91.7, 91.7, 91.7, 91.7, 91.7, 91.6, 91.6, 91.5, 91.4, 91.4, 91.4, 91.3],
    [93.1, 93.4, 93.8, 94.1, 94.3, 94.4, 94.2, 93.9, 93.7, 93.5, 93.4, 93.3, 93.1, 92.8, 92.5, 92.2, 91.9, 91.8, 91.8, 91.8, 91.7, 91.7, 91.6, 91.6, 91.6, 91.5, 91.4, 91.3, 91.2, 91.2, 91.2],
    [93, 93.2, 93.5, 93.9, 94.3, 94.4, 94.3, 94.1, 94, 93.9, 93.8, 93.7, 93.4, 93, 92.6, 92.2, 91.9, 91.8, 91.8, 91.8, 91.7, 91.6, 91.5, 91.5, 91.4, 91.4, 91.3, 91.2, 91.1, 91.1, 91],
    [92.6, 92.6, 92.8, 93.3, 94, 94.4, 94.4, 94.3, 94.3, 94.2, 94.2, 94, 93.6, 93.2, 92.6, 92.1, 91.8, 91.7, 91.7, 91.6, 91.5, 91.4, 91.3, 91.3, 91.2, 91.1, 91, 91, 90.9, 90.9, 90.9],
    [91.8, 91.8, 92, 92.7, 93.6, 94.3, 94.5, 94.4, 94.4, 94.3, 94.3, 94.1, 93.7, 93.1, 92.5, 91.9, 91.6, 91.4, 91.4, 91.3, 91.1, 90.9, 90.9, 90.9, 90.8, 90.7, 90.7, 90.7, 90.7, 90.7, 90.7],
    [91.2, 91.3, 91.8, 92.6, 93.5, 94, 94.2, 94.2, 94.2, 94.1, 94, 93.8, 93.5, 92.9, 92.2, 91.6, 91.2, 91, 91, 90.8, 90.6, 90.4, 90.3, 90.4, 90.3, 90.2, 90.3, 90.4, 90.5, 90.5, 90.4],
    [90.9, 91.4, 91.9, 92.5, 93.1, 93.5, 93.5, 93.5, 93.4, 93.3, 93.2, 93.1, 92.8, 92.3, 91.7, 91.2, 90.8, 90.7, 90.6, 90.4, 90.1, 89.9, 89.9, 89.8, 89.7, 89.7, 89.9, 90.1, 90.3, 90.3, 90.2],
    [90.7, 91.1, 91.6, 92, 92.3, 92.4, 92.4, 92.3, 92.2, 92.2, 92.1, 92, 91.8, 91.5, 91.1, 90.8, 90.5, 90.4, 90.3, 90.1, 89.8, 89.7, 89.6, 89.5, 89.4, 89.4, 89.6, 89.9, 90, 90, 89.8],
    [90.3, 90.5, 90.8, 91.1, 91.3, 91.3, 91.2, 91.1, 91, 91, 91, 91, 90.9, 90.8, 90.6, 90.4, 90.3, 90.1, 90, 89.8, 89.6, 89.4, 89.4, 89.3, 89.2, 89.2, 89.4, 89.6, 89.7, 89.6, 89.5],
    [89.9, 89.9, 90, 90.2, 90.3, 90.3, 90.2, 90.1, 90.1, 90.1, 90.2, 90.2, 90.3, 90.3, 90.2, 90.1, 89.9, 89.8, 89.6, 89.5, 89.3, 89.2, 89.2, 89.1, 89, 89, 89.2, 89.3, 89.4, 89.3, 89.2],
    [89.5, 89.4, 89.5, 89.5, 89.6, 89.6, 89.6, 89.5, 89.5, 89.6, 89.7, 89.8, 89.8, 89.8, 89.7, 89.6, 89.5, 89.3, 89.2, 89, 89, 88.9, 88.9, 88.8, 88.8, 88.8, 89, 89.1, 89.1, 89, 88.9],
    [89.3, 89.2, 89.2, 89.2, 89.2, 89.3, 89.3, 89.2, 89.2, 89.2, 89.3, 89.3, 89.3, 89.3, 89.2, 89, 88.9, 88.7, 88.6, 88.5, 88.5, 88.5, 88.5, 88.6, 88.6, 88.7, 88.8, 88.8, 88.7, 88.6, 88.5],
    [89.1, 89, 89, 89.1, 89.2, 89.2, 89.2, 89.1, 89, 88.9, 88.8, 88.8, 88.7, 88.7, 88.6, 88.5, 88.3, 88.2, 88, 87.9, 87.9, 88, 88.1, 88.3, 88.4, 88.5, 88.5, 88.5, 88.4, 88.3, 88.2],
    [88.8, 88.7, 88.8, 89, 89.1, 89.2, 89.1, 88.9, 88.7, 88.5, 88.3, 88.2, 88.1, 88, 87.9, 87.8, 87.7, 87.5, 87.3, 87.2, 87.2, 87.3, 87.6, 87.9, 88.1, 88.2, 88.2, 88.1, 88.1, 88, 87.8],
    [88.4, 88.3, 88.5, 88.9, 89.1, 89.1, 88.9, 88.5, 88.1, 87.8, 87.6, 87.5, 87.4, 87.3, 87.2, 87.1, 87, 86.8, 86.5, 86.3, 86.3, 86.5, 86.9, 87.4, 87.7, 87.9, 87.9, 87.9, 87.8, 87.6, 87.3],
    [87.9, 87.8, 88.2, 88.7, 89, 88.9, 88.5, 88, 87.5, 87.1, 86.9, 86.7, 86.6, 86.5, 86.4, 86.3, 86.2, 85.9, 85.6, 85.4, 85.4, 85.7, 86.1, 86.8, 87.3, 87.7, 87.8, 87.7, 87.6, 87.2, 86.8],
    [87.4, 87.3, 87.8, 88.5, 88.9, 88.7, 88.1, 87.4, 86.8, 86.4, 86.1, 86, 85.9, 85.8, 85.7, 85.6, 85.4, 85.2, 84.8, 84.6, 84.6, 84.8, 85.4, 86.1, 86.9, 87.4, 87.6, 87.5, 87.3, 86.9, 86.5],
    [86.8, 86.8, 87.4, 88.3, 88.7, 88.4, 87.7, 86.9, 86.2, 85.8, 85.5, 85.5, 85.3, 85.2, 85.1, 85, 84.8, 84.7, 84.3, 84.1, 84.1, 84.4, 84.9, 85.7, 86.6, 87.1, 87.3, 87.2, 87.1, 86.7, 86.3],
    [86.3, 86.3, 87, 88.1, 88.6, 88.3, 87.5, 86.6, 85.8, 85.4, 85.2, 85.2, 85.1, 85, 84.8, 84.7, 84.7, 84.6, 84.4, 84.2, 84.2, 84.4, 84.8, 85.6, 86.3, 86.8, 87, 87, 86.8, 86.6, 86.2],
    [85.8, 85.9, 86.7, 87.9, 88.5, 88.2, 87.4, 86.5, 85.7, 85.3, 85.1, 85.1, 85.1, 84.9, 84.8, 84.8, 84.8, 84.7, 84.7, 84.6, 84.6, 84.7, 85, 85.5, 86.1, 86.5, 86.7, 86.7, 86.6, 86.4, 86.2],
    [85.5, 85.6, 86.5, 87.7, 88.5, 88.2, 87.4, 86.5, 85.8, 85.3, 85.1, 85.1, 85.1, 85, 84.9, 84.9, 84.9, 84.9, 84.9, 84.9, 84.8, 84.9, 85.1, 85.5, 85.9, 86.2, 86.3, 86.4, 86.3, 86.2, 86.1],
    [85.2, 85.3, 86.3, 87.7, 88.3, 88, 87.2, 86.4, 85.7, 85.3, 85.1, 85.2, 85.1, 85.1, 85.1, 85, 85, 85, 85, 85, 84.9, 85, 85.1, 85.4, 85.7, 85.9, 86.1, 86.1, 86.1, 86, 85.9],
    [85.1, 85.3, 86.3, 87.6, 88.2, 87.8, 86.8, 85.9, 85.4, 85.1, 85.1, 85.2, 85.2, 85.2, 85.2, 85.1, 85.1, 85.1, 85.1, 85, 85, 85, 85.1, 85.3, 85.5, 85.7, 85.8, 85.8, 85.8, 85.8, 85.7],
    [85, 85.2, 86.2, 87.5, 88, 87.3, 86.3, 85.4, 85.1, 85, 85.1, 85.2, 85.2, 85.3, 85.3, 85.2, 85.2, 85.2, 85.1, 85.1, 85, 85, 85.1, 85.2, 85.3, 85.4, 85.5, 85.6, 85.6, 85.5, 85.6],
    [84.9, 85.2, 86.2, 87.4, 87.7, 86.9, 85.7, 85, 84.9, 85, 85.1, 85.3, 85.3, 85.3, 85.3, 85.3, 85.2, 85.2, 85.1, 85.1, 85.1, 85.1, 85.1, 85.1, 85.1, 85.2, 85.3, 85.3, 85.3, 85.3, 85.3],
    [84.7, 85, 85.9, 86.9, 86.9, 86.2, 85.4, 85, 84.9, 85.1, 85.2, 85.3, 85.3, 85.3, 85.3, 85.3, 85.2, 85.1, 85.1, 85.1, 85.1, 85.1, 85, 85, 84.9, 85, 85, 85, 85, 85, 85],
    [84.6, 84.7, 85.3, 85.9, 85.9, 85.4, 84.9, 84.9, 85, 85.1, 85.2, 85.2, 85.2, 85.2, 85.2, 85.1, 85.1, 85, 85, 84.9, 84.9, 84.9, 84.9, 84.8, 84.8, 84.7, 84.7, 84.7, 84.7, 84.6, 84.6],
    [84.3, 84.4, 84.6, 84.9, 84.9, 84.8, 84.7, 84.7, 84.8, 85, 85, 85.1, 85, 85, 85, 84.9, 84.9, 84.8, 84.8, 84.8, 84.7, 84.7, 84.7, 84.6, 84.6, 84.5, 84.5, 84.5, 84.4, 84.3, 84.2],
    [84.2, 84.2, 84.3, 84.4, 84.5, 84.4, 84.4, 84.5, 84.7, 84.8, 84.8, 84.8, 84.8, 84.8, 84.8, 84.7, 84.7, 84.6, 84.6, 84.6, 84.6, 84.5, 84.5, 84.5, 84.4, 84.4, 84.4, 84.3, 84.3, 84.2, 84.1],
    [84.1, 84.1, 84.2, 84.2, 84.3, 84.3, 84.4, 84.4, 84.5, 84.6, 84.7, 84.7, 84.7, 84.7, 84.7, 84.6, 84.6, 84.5, 84.4, 84.4, 84.4, 84.4, 84.3, 84.3, 84.2, 84.2, 84.2, 84.2, 84.1, 84.1, 84],
    [84, 84, 84.1, 84.2, 84.2, 84.3, 84.4, 84.4, 84.5, 84.6, 84.6, 84.6, 84.6, 84.6, 84.6, 84.6, 84.4, 84.3, 84.2, 84.2, 84.2, 84.2, 84.1, 84.1, 84, 84, 83.9, 83.9, 83.9, 83.8, 83.8],
  ],
};
const MAST = [-500, -10, 146.2];

/** The stand-in ground at world (x, z): GRID interpolated on Bartlett's frame o. */
export const groundOn = (o) => (x, z) => {
  const [u, v] = o.L(x, z), n = GRID.h[0].length, m = GRID.h.length;
  const fu = Math.min(n - 1.001, Math.max(0, (u - GRID.u0) / GRID.step)), fv = Math.min(m - 1.001, Math.max(0, (v - GRID.v0) / GRID.step));
  const i = Math.floor(fu), j = Math.floor(fv), a = fu - i, b = fv - j, h = GRID.h;
  return (h[j][i] * (1 - a) + h[j][i + 1] * a) * (1 - b) + (h[j + 1][i] * (1 - a) + h[j + 1][i + 1] * a) * b;
};

/** Eye and target as [u, v, height over the ground there]. */
const VIEWS = {
  west: { eye: [30, 118, 1.7], at: [28, 0, 26] },
  court: { eye: [118, 92, 45], at: [10, 4, 18] },
  aerial: { eye: [-10, 165, 85], at: [16, -4, 20] },
  east: { eye: [22, -125, 1.7], at: [25, 0, 24] },
  end: { eye: [-16, 74, 1.7], at: [-34, 48, 36] },
  roof: { eye: [-16, -28, 72], at: [1.4, -3.9, 61.4] },
};

export async function orchardShot(spec, q, size, stage, frames) {
  const [view, when = 'after'] = spec.split('@'), V = VIEWS[view], night = q.get('night') === '1';
  if (!V || !['before', 'after'].includes(when)) throw new Error('orchard=<' + Object.keys(VIEWS).join('|') + '>[@before|after]');
  const [{ planOrchard, addOrchard, frameOf }, { Avatar }, { DEFAULT_LOOK }] = await Promise.all([
    import('../src/landmarks/orchard.js'), import('../src/player/avatar.js'), import('../src/player/look.js'),
  ]);
  const recs = Object.fromEntries(Object.entries(ORCHARD).map(([k, r]) => [k, structuredClone(r)]));
  const o = frameOf(recs.bartlett.p), ground = groundOn(o);
  const scene = new THREE.Scene(), group = new THREE.Group();
  scene.add(group);
  const w = size, ht = Math.round((size * 9) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: ht, className: 'shot wide' });
  stage.append(out);
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, ht, false);
  const at = ([u, v, h]) => { const [x, z] = o.W(u, v); return new THREE.Vector3(x, ground(x, z) + h, z); };
  const eye = at(V.eye), target = at(V.at);
  let stats = {};
  if (when === 'before') {
    const { addBuildings } = await import('../src/buildings/buildings.js');
    const data = { buildings: Object.values(recs), pois: [], areas: [], roads: [], trees: [], shops: [], furniture: {}, entrances: {}, sites: [] };
    const special = { style: (b) => b.st || null, skip: (b) => !!b.skip || !!b.shell, labelHeight: (b) => b.lh || b.H };
    const shell = addBuildings({ data, group, renderer, special, lots: null });
    for (let i = 0; i < 400; i++) shell.update({ x: eye.x, z: eye.z });
  } else {
    const plan = planOrchard(recs, ground, (b) => b.y);
    addOrchard(plan, { group, M: (color, opt = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opt }) }).setGlow(night ? 1 : 0);
    const bt = plan.towers[0], [mu, mv] = bt.t.L(MAST[0], MAST[1]);
    const r2 = (v) => Math.round(v * 100) / 100;
    stats = {
      towers: plan.towers.map((t) => ({ n: t.b.n, top: r2(t.top - t.y), floors: t.floors, storey: r2(t.st), core: t.core && r2(t.core.top - t.top) })),
      podium: r2(plan.podTop - plan.podium.y), vantage: r2(plan.vTop - plan.podium.y),
      mast: { roof: r2(bt.top), onRoof: Math.abs(bt.top - MAST[2]) < 0.05, inCore: !!bt.core && mu > bt.core.l[0] && mu < bt.core.l[1] && mv > bt.core.w[0] && mv < bt.core.w[1] },
    };
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 6, 6).translate(0, 3, 0), new THREE.MeshStandardMaterial({ color: '#d0302a' }));
    mast.position.set(MAST[0], MAST[2], MAST[1]);
    scene.add(mast);
  }
  let tris = 0;
  group.traverse((m) => { if (m.isMesh) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; });
  const site = new THREE.PlaneGeometry(420, 420, 84, 84).rotateX(-Math.PI / 2), pos = site.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const [x, z] = o.W(pos.getX(i) + 15, pos.getZ(i) - 5);
    pos.setXYZ(i, x, ground(x, z) - 0.03, z);
  }
  site.computeVertexNormals();
  scene.add(new THREE.Mesh(site, new THREE.MeshStandardMaterial({ color: '#7d9a5e', roughness: 0.95 })));
  const avatar = new Avatar({ ...DEFAULT_LOOK, name: 'Me' }), dir = target.clone().sub(eye).setY(0).normalize();
  const ax = eye.x + dir.x * 7 + dir.z * 1.2, az = eye.z + dir.z * 7 - dir.x * 1.2;
  avatar.root.position.set(ax, ground(ax, az), az);
  avatar.root.rotation.y = Math.atan2(-dir.x, -dir.z);
  for (let t = 0; t < 1.5; t += 1 / 60) avatar.animate(1 / 60, 'ground', 0, { vel: new THREE.Vector3(), vy: 0 });
  avatar.tag.visible = false;
  if (V.eye[2] < 3) scene.add(avatar.root);
  const cam = new THREE.PerspectiveCamera(60, w / ht, 0.3, 5000);
  cam.position.copy(eye);
  cam.lookAt(target);
  scene.background = new THREE.Color(night ? '#141b2b' : '#a9c3e3');
  scene.fog = new THREE.Fog(night ? '#141b2b' : '#c9d6e3', 600, 3000);
  const sun = new THREE.DirectionalLight(night ? '#8ea4d6' : '#fff1dc', night ? 0.25 : 2.4);
  sun.position.set(target.x - 220, target.y + 300, target.z + 160);
  sun.target.position.copy(target);
  scene.add(new THREE.HemisphereLight(night ? '#33405e' : '#c8d4ec', '#1a1a16', night ? 0.35 : 1.2), sun, sun.target);
  scene.updateMatrixWorld(true);
  renderer.render(scene, cam);
  await frames(2);
  renderer.render(scene, cam);
  return { orchard: view, when, tris, ...stats };
}
