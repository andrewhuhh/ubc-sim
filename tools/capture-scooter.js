// A Lyme scooter's own moves (player/scoot.js) through the real Driving, Scoot and Avatar against a stand-in building
// (a real world/physics.js footprint): scooter=<wall|glance|swing|kick>. `wall` rides head-on up a 12 m wall and over
// onto the roof, `glance` carves along a tall wall on its side, `swing` throws the web at an anchor and swings, `kick`
// pushes off three times from cruising. Each draws a strip of moments from the side. Stats: per column the time, state
// (G ground, W wall, A air, R rope), height, speed, and the drawn pitch and roll; the kicks' speeds; programs compiled
// after the warm-up (0).
import * as THREE from 'three';

const DT = 1 / 60, CW = 240, CH = 300;
const SHOTS = {
  wall: { secs: 2.2, cols: [0.15, 0.32, 0.5, 0.75, 1.0, 1.2, 1.45, 2.0], speed: 20, H: 12, cam: [11, 7, -1], look: [0, 6.5, 6] },
  glance: { secs: 1.6, cols: [0.2, 0.4, 0.55, 0.7, 0.85, 1.0, 1.2, 1.5], speed: 24, a: 0.9, H: 40, wide: 120, cam: [-3, 2, -7], look: [0, 4, 0], follow: true },
  swing: { secs: 2.4, cols: [0.1, 0.35, 0.6, 0.85, 1.1, 1.4, 1.7, 2.2], speed: 15, H: 0, anchor: [0, 22, 24], cam: [12, 2, -2], look: [0, 4, 0], follow: true },
  kick: { secs: 3, cols: [0.5, 0.55, 0.62, 0.7, 0.8, 1.5, 1.6, 2.6], speed: 22, H: 0, kicks: [0.5, 1.5, 2.5], cam: [2.6, 1.4, 0.4], look: [0, 3.6, 0], follow: true },
};

export async function scooterShot(arg = 'wall', size, stage, frames) {
  const S = SHOTS[arg];
  if (!S) throw new Error('scooter=<' + Object.keys(SHOTS).join('|') + '>');
  const [{ TYPES, vehicleGeometry, seatOn }, { Driving }, { Physics }, { Avatar }, { DEFAULT_LOOK }, { warmUp }] = await Promise.all([
    import('../src/world/vehicles.js'), import('../src/player/driving.js'), import('../src/world/physics.js'), import('../src/player/avatar.js'), import('../src/player/look.js'), import('../src/core/perf.js'),
  ]);
  const T = TYPES.find((t) => t.kind === 'scooter');
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(CW, CH, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#a9c3da');
  const sun = new THREE.DirectionalLight('#fff4e2', 1.8);
  sun.position.set(20, 40, -10);
  scene.add(new THREE.HemisphereLight('#cfdcec', '#5a564c', 1.1), sun);
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(400, 0.1, 400).translate(0, -0.05, 0), new THREE.MeshStandardMaterial({ color: '#8b8f88', roughness: 0.95 })));
  const wide = S.wide ?? 20, buildings = S.H ? [{ p: [-wide / 2, 6, wide / 2, 6, wide / 2, 26, -wide / 2, 26], H: S.H, y: 0 }] : [];
  if (S.H) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(wide, S.H, 20).translate(0, S.H / 2, 16), new THREE.MeshStandardMaterial({ color: '#c9b79a', roughness: 0.9 }));
    scene.add(wall);
    for (let y = 3; y < S.H; y += 3) scene.add(new THREE.Mesh(new THREE.BoxGeometry(wide + 0.02, 0.06, 0.02).translate(0, y, 5.99), new THREE.MeshStandardMaterial({ color: '#8f7d62' })));
  }
  const g = vehicleGeometry(T, T.paints[0]), body = new THREE.Mesh(g.geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 }));
  body.matrixAutoUpdate = false;
  scene.add(body);
  const av = new Avatar({ ...DEFAULT_LOOK, name: 'Me', topColor: '#c8102e' });
  av.setVisible(true);
  av.tag.visible = false;
  scene.add(av.root);
  const rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#f4f4f4' }));
  rope.visible = false;
  scene.add(rope);
  let ring = null;
  if (S.anchor) {
    ring = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), new THREE.MeshStandardMaterial({ color: '#f2a900' }));
    ring.position.set(...S.anchor);
    scene.add(ring);
  }
  const physics = new Physics({ buildings });
  const m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
  const matrix = (it, out = m4) => out.compose(_p.set(it.x, it.y - 0.04, it.z), _q.setFromEuler(_e.set(it.pitch, it.a, it.roll, 'YXZ')), ONE);
  const P = { pos: new THREE.Vector3(), vel: new THREE.Vector3() };
  const d = new Driving({
    vehicles: { kinds: [T], items: [], solid() {}, pose() {}, seatAt: (it, s, out) => out.set(s.x, s.y + 0.04, s.z).applyMatrix4(matrix(it, new THREE.Matrix4())) },
    physics, water: () => null, tip() {}, sound: { live: () => false }, riders() {}, player: P, avatar: av, fun: () => true, doubled() {},
  });
  const it = { T, slot: 0, x: 0, y: 0, z: 0, a: S.a ?? 0, pitch: 0, roll: 0, vx: 0, vz: 0, driver: null, pax: [null], own: null };
  d.sit(it, 0);
  P.driving = d;
  d.vx = Math.sin(it.a) * S.speed;
  d.vz = Math.cos(it.a) * S.speed;
  const out = document.createElement('canvas');
  out.width = CW * S.cols.length;
  out.height = CH;
  out.className = 'shot';
  Object.assign(out.style, { width: '100vw', height: 'auto' });
  const ctx2 = out.getContext('2d');
  const cam = new THREE.PerspectiveCamera(50, CW / CH, 0.05, 600);
  const cols = [], kicks = [], A = S.anchor ? { i: 0, x: S.anchor[0], y: S.anchor[1], z: S.anchor[2] } : null;
  let next = 0, warmed = -1, compiled = 0;
  for (let i = 0, t = 0; t <= S.secs + 1e-6 && next < S.cols.length; i++, t = i * DT) {
    const kick = !!S.kicks?.some((k) => Math.abs(k - t) < DT / 2);
    const sling = !!A && i > 0 && t < 1.8;
    d.step(DT, 1, 0, false, arg !== 'kick', false, kick, sling, () => A);
    if (kick) kicks.push(+d.speed.toFixed(1));
    body.matrix.copy(matrix(it));
    seatOn(body.matrix, T.seats[0], av.root);
    av.draw(DT, 1);
    const R = d.scoot.rope;
    rope.visible = !!R;
    if (R) {
      av.root.updateMatrixWorld(true);
      av.hands[1].getWorldPosition(_p);
      rope.geometry.attributes.position.setXYZ(0, _p.x, _p.y, _p.z);
      rope.geometry.attributes.position.setXYZ(1, R.x, R.y, R.z);
      rope.geometry.attributes.position.needsUpdate = true;
    }
    if (t + 1e-6 < S.cols[next]) continue;
    if (S.follow) {
      cam.position.set(it.x + S.cam[0], it.y + S.cam[1], it.z + S.cam[2]);
      cam.lookAt(it.x, it.y + S.look[1] * 0.25, it.z);
    } else {
      cam.position.set(...S.cam);
      cam.lookAt(...S.look);
    }
    scene.updateMatrixWorld(true);
    if (warmed < 0) {
      await warmUp(renderer, scene, cam, { shadows: false });
      renderer.render(scene, cam);
      warmed = renderer.info.programs.length;
    }
    renderer.render(scene, cam);
    ctx2.drawImage(renderer.domElement, next * CW, 0);
    ctx2.fillStyle = '#10223a';
    ctx2.font = '600 13px sans-serif';
    const st = d.scoot.wall ? 'W' : d.scoot.rope ? 'R' : d.air ? 'A' : 'G';
    ctx2.fillText(t.toFixed(2) + ' s  ' + st + '  ' + (d.speed * 3.6).toFixed(0) + ' km/h', next * CW + 8, 18);
    cols.push({ t: +t.toFixed(2), st, y: +it.y.toFixed(2), v: +d.speed.toFixed(1), pitch: +it.pitch.toFixed(2), roll: +it.roll.toFixed(2), push: +d.scoot.push.toFixed(2), rope: av.ropeW > 0.5 });
    next++;
  }
  compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('the scooter shot compiled ' + compiled + ' programs after the warm-up');
  stage.classList.add('model');
  stage.append(out);
  await frames(2);
  return { cols, kicks, charges: d.scoot.charges, compiled };
}
