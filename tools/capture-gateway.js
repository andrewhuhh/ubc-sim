// The MacIsaac Health Building (Gateway Health, landmarks/gateway.js) on flat ground with its generic shell, from the
// spots of the two reference photos: model=gateway:<photo|sign|north|before>. photo: UBC's January 2026 photo from the
// Wesbrook crossing (the camera solved from the footprint's corners); sign: the UBC letters from the median's east nose
// (the comparison view in captures/accuracy); north: from the north-west; before: the photo view with the record as the
// bake left it (36 m, no landmark). No campus or terrain fetch: the ground is flat at 0.
import * as THREE from 'three';
import '../src/render/instancecolor.js';
import { addLandmarks } from '../src/landmarks/landmarks.js';
import { paintMaterial, PAINT } from '../src/render/paint.js';
import { updateGlass } from '../src/render/glass.js';
import { QUALITY } from '../src/core/quality.js';

const FOOT = [-134.6, -656.6, -138.9, -662.9, -131.1, -667.9, -128.6, -663.1, -104.7, -667.6, -142.8, -737.3, -159.1, -721.1, -158.8, -720.6, -166.5, -716.7, -168.9, -718.8, -188.6, -711.1, -151.3, -645.5];
const RECORD = { p: FOOT, H: 36, id: 9147, n: 'MacIsaac Health Building', ad: '5955 University Boulevard', alt: 'Gateway Health', ih: 24.5, y: 0 };
const hd = (deg, d = 100) => [Math.sin((deg * Math.PI) / 180) * d, -Math.cos((deg * Math.PI) / 180) * d];
/** Eye [x, y, z], heading (degrees from north), pitch (degrees, up positive), vertical fov. */
const VIEWS = {
  photo: [[-68.4, 1.6, -627.1], 300, 9, 45],
  sign: [[-82.5, 1.6, -637], 292, 7, 50],
  north: [[-215, 1.6, -775], 130, 10, 50],
};
VIEWS.before = VIEWS.photo;

export async function gatewayShot(view, size, stage) {
  if (!Object.hasOwn(VIEWS, view)) throw new Error('model=gateway:' + Object.keys(VIEWS).join('|'));
  const map = document.createElement('script');
  map.type = 'importmap';
  map.text = JSON.stringify({ scopes: { './src/world/trees.js': { './src/world/chunks.js': "data:text/javascript,export function bakedTrees(){throw Error('isolated building requested baked trees')}" } } });
  document.head.append(map);
  const { addBuildings } = await import('../src/buildings/buildings.js');
  const building = { ...RECORD, p: FOOT.slice() };
  const data = { buildings: [building], pois: [], areas: [], roads: [], trees: [] };
  const special = view === 'before' ? { style: () => null, skip: () => false, labelHeight: (b) => b.H } : addLandmarks.prepare(data);
  const w = size, h = Math.round((w * 9) / 16);
  const out = Object.assign(document.createElement('canvas'), { className: 'shot wide', width: w, height: h });
  stage.append(out);
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(w, h, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), landmarks = new THREE.Group(), shell = new THREE.Group();
  if (view !== 'before') addLandmarks({ data, group: landmarks, paint: (m, opt) => paintMaterial(m, { ...opt, far: true }) });
  landmarks.traverse((m) => {
    if (!m.isMesh) return;
    m.geometry.computeBoundingBox();
    const c = m.geometry.boundingBox.getCenter(new THREE.Vector3());
    if (m.isInstancedMesh || Math.hypot(c.x + 146, c.z + 691) > 120) m.visible = false;
  });
  const gen = addBuildings({ data: { ...data, buildings: [building] }, group: shell, renderer, special });
  const focus = new THREE.Vector3(-146, 0, -691);
  for (let i = 0; i < 40 && !gen.meshed.has(building); i++) gen.update(focus);
  if (!gen.meshed.has(building)) throw new Error('the shell did not finish building');
  scene.add(landmarks, shell);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#9d9a92', roughness: 1 }));
  ground.position.set(-146, -0.01, -691);
  ground.receiveShadow = true;
  scene.add(ground);
  scene.background = new THREE.Color('#9fc3e6');
  const sun = new THREE.DirectionalLight('#fff1dc', 2.4);
  renderer.shadowMap.enabled = !!QUALITY.shadows;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 400 });
  sun.position.set(-146 + 90, 160, -691 + 150);
  sun.target.position.set(-146, 10, -691);
  scene.add(new THREE.HemisphereLight('#e2f0ff', '#aaa092', 1.5), sun, sun.target);
  const [eye, heading, pitch, fov] = VIEWS[view], cam = new THREE.PerspectiveCamera(fov, w / h, 0.25, 900);
  const [dx, dz] = hd(heading), up = Math.tan((pitch * Math.PI) / 180) * 100;
  cam.position.set(...eye);
  cam.lookAt(eye[0] + dx, eye[1] + up, eye[2] + dz);
  PAINT.uFocus.value.copy(cam.position);
  PAINT.uSkyTint.value.set('#bbd5e7');
  updateGlass(0.35);
  renderer.render(scene, cam);
  return { view, H: building.H, st: building.st, eye, heading, fov, draws: renderer.info.render.calls, triangles: renderer.info.render.triangles };
}
