// The hidden aircraft's models, cockpits, cabins and seated bodies (world/craftmodels.js, player/craftpose.js):
// craft=<float|heli>@<ext|rear|fp|fpfull|cabin|cut|chase<seat>[w|d]>. Builds both craft on the real materials after a warm-up with the
// materials they share with the game (the charters' paint, the wake's glass) and reports triangles, draw calls,
// programs compiled after the warm-up, the bake's cost, the pilot's hand and foot reach errors, and how close each
// seated body comes to the headliner and the cabin walls. chase<seat> is the third-person view of a player in that seat
// as the game's CameraRig places it (Close; w Wide, d Drone) through Cabin.view, the craft's real hull test
// (Crafts.prototype.blocked) standing in for the world's physics. slope is the helicopter resting on its skids (craftfly
// support) on a 0.2 slope across its heading, with each foot's height over the ground. Nothing loads the world.
import * as THREE from 'three';

const VIEWS = ['ext', 'rear', 'fp', 'fpfull', 'cabin', 'cut', 'slope'];
const LOOKS = [
  { name: 'Pilot', topColor: '#c8102e' },
  { name: 'Mina', topColor: '#1f8a8a', hair: 'long', build: 'slim' },
  { name: 'Ade', topColor: '#e0b13a' },
  { name: 'Rio', topColor: '#5b4bb0', hair: 'long' },
  { name: 'Kai', topColor: '#2f6d3a', build: 'slim' },
  { name: 'Lou', topColor: '#d36a8e' },
];
const NEUTRAL = { c0: 0, c1: 0, c2: 0, throttle: 0.3 }, FULL = { c0: 1, c1: 1, c2: 1, throttle: 1 };

export async function craftShot(arg, SIZE, stage, frames) {
  const [which, view = 'ext'] = (arg || 'float@ext').split('@');
  const chase = /^chase(\d)([wd]?)$/.exec(view);
  if (!['float', 'heli'].includes(which) || !(VIEWS.includes(view) || chase) || (view === 'slope' && which !== 'heli')) throw new Error('craft=<float|heli>@<' + VIEWS.join('|') + '|chase<seat>[w|d]>');
  const [D, CM, CP, { Avatar }, { DEFAULT_LOOK }, { paintMaterial }] = await Promise.all([
    import('../src/world/craftdata.js'), import('../src/world/craftmodels.js'), import('../src/player/craftpose.js'),
    import('../src/player/avatar.js'), import('../src/player/look.js'), import('../src/render/paint.js'),
  ]);
  const kind = which === 'float' ? D.FLOAT : D.HELI, S = D.SHAPE[kind];
  const w = Math.min(1280, SIZE), h = Math.round((w * 10) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot' });
  out.style.width = w + 'px';
  out.style.height = h + 'px';
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#a9c3da');
  const sun = new THREE.DirectionalLight('#fff4e2', 1.7);
  sun.position.set(-30, 50, 25);
  scene.add(new THREE.HemisphereLight('#cfdcec', '#4a5a4c', 1.15), sun);
  const cam = new THREE.PerspectiveCamera(42, w / h, 0.05, 3000);
  cam.position.set(10, 5, 10);
  cam.lookAt(0, 1, 0);

  // Warm-up: the game's charter paint material, the wake's glass program and an avatar, as main.js warms them.
  const warm = [
    new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true, side: THREE.DoubleSide }))),
    new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#f4f8fa', vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
  ];
  warm[0].geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(warm[0].geometry.attributes.position.count * 3).fill(1), 3));
  warm[1].geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(warm[1].geometry.attributes.position.count * 3).fill(1), 3));
  const avs = LOOKS.slice(0, S.seats.length).map((L) => {
    const a = new Avatar({ ...DEFAULT_LOOK, ...L });
    a.setVisible(true);
    a.tag.visible = false;
    return a;
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: kind === D.FLOAT ? '#2f5f78' : '#55703f', roughness: kind === D.FLOAT ? 0.35 : 0.95 }));
  ground.position.y = kind === D.FLOAT ? -0.02 : 0;
  for (const m of warm) scene.add(m);
  scene.add(avs[0].root, ground);
  renderer.render(scene, cam);
  for (const m of warm) scene.remove(m);
  const warmed = renderer.info.programs.length;

  const t0 = performance.now(), mats = CM.craftMaterials(), models = [CM.buildCraft(D.FLOAT, mats), CM.buildCraft(D.HELI, mats)], built = performance.now() - t0;
  const model = models[kind];
  scene.add(model.group);

  const full = view === 'fpfull', ctl = { ...(full ? FULL : NEUTRAL), spin: view === 'rear' ? 1 : view === 'ext' ? 0 : 0.2, angle: 0.37 };
  CM.setControls(model.parts, ctl);
  // Bake cost: a frame's worth of setControls over moving controls and a spinning rotor.
  const b0 = performance.now();
  for (let i = 0; i < 200; i++) CM.setControls(models[i & 1].parts, { c0: Math.sin(i), c1: Math.cos(i * 0.7), c2: Math.sin(i * 0.3), throttle: 0.5 + 0.5 * Math.sin(i), spin: 0.5, dt: 1 / 60 });
  const bakeMs = (performance.now() - b0) / 200;
  for (const m of models) CM.setControls(m.parts, m === model ? ctl : NEUTRAL);
  model.group.updateMatrixWorld(true);

  // Seated bodies: the pilot on the live controls, passengers in each posture.
  const seated = [];
  const floor = (kind === D.FLOAT ? 1.86 : 0.72);
  avs.forEach((a, i) => {
    const s = S.seats[i];
    CP.seatRoot(kind, i, a.root.position);
    a.root.rotation.set(0, s.yaw || 0, 0);
    model.group.add(a.root);
    const o = { floor: floor - a.root.position.y, craft: CP.craftSit(model.parts, i, { posture: (i + 1) % 4, ...ctl }) };
    if ((s.pilot && view.startsWith('fp')) || (view === 'cabin' && i === (kind === D.FLOAT ? 4 : 3))) a.hide(1);
    for (let k = 0; k < 90; k++) a.animate(1 / 60, 'sit', 0, o);
    seated.push({ a, s, o });
  });
  model.group.updateMatrixWorld(true);

  // Reach: the hand's grip point and the ankle against their targets (craft-local m).
  const grips = CM.pilotGrips(model.parts), pilot = seated.find((x) => x.s.pilot).a, v = new THREE.Vector3();
  const reach = {
    hands: pilot.hands.map((b, i) => +b.localToWorld(v.set(0, -0.055, 0)).sub(grips.hands[i]).length().toFixed(3)),
    feet: pilot.feet.map((b, i) => +b.getWorldPosition(v).sub(grips.feet[i]).length().toFixed(3)),
  };
  // Clearance: each body's skinned vertices against the headliner, the cabin's inner walls and the panel.
  // Headliner bottom, inner wall, the panel's face and bottom, the firewall or nose the toes stop at.
  const liner = kind === D.FLOAT ? 3.225 : 2.18, wall = kind === D.FLOAT ? 0.64 : 0.8, panel = kind === D.FLOAT ? 2.62 : 2.02, under = kind === D.FLOAT ? 2.42 : 1.4, nose = kind === D.FLOAT ? 2.68 : 2.3;
  const clear = seated.map(({ a, s }) => {
    const m = a.mesh, p = m.geometry.attributes.position;
    let top = -Infinity, side = 0, knee = -Infinity, toe = -Infinity;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      m.applyBoneTransform(i, v);
      v.applyMatrix4(m.matrixWorld);
      top = Math.max(top, v.y);
      side = Math.max(side, Math.abs(v.x));
      if (v.y > under) knee = Math.max(knee, v.z);
      toe = Math.max(toe, v.z);
    }
    return { seat: S.seats.indexOf(s), head: +(liner - top).toFixed(3), wall: +(wall - side).toFixed(3), panel: +(panel - knee).toFixed(3), toes: +(nose - toe).toFixed(3) };
  });

  // Draw calls and programs: the exterior alone, then everything.
  for (const c of scene.children) c.visible = c === model.group || !!c.isLight;
  for (const c of model.group.children) c.visible = c === model.exterior;
  renderer.render(scene, cam);
  const extCalls = renderer.info.render.calls;
  for (const c of model.group.children) c.visible = c === model.cockpit;
  renderer.render(scene, cam);
  const cockCalls = renderer.info.render.calls;
  for (const c of scene.children) c.visible = true;
  for (const c of model.group.children) c.visible = true;
  renderer.render(scene, cam);
  const compiled = renderer.info.programs.length - warmed;
  const fresh = renderer.info.programs.slice(warmed).map((p) => p.name);

  // The view.
  const at = (x, y, z) => new THREE.Vector3(x, y, z);
  let chaseStats = null, slopeStats = null;
  if (view === 'slope') {
    const [{ support }] = await Promise.all([import('../src/world/craftfly.js')]);
    const g = 0.2, dir = 0.6, gx = g * Math.sin(dir), gz = g * Math.cos(dir), env = { surface: (x, z) => ({ h: gx * x + gz * z, water: false }) };
    const i = D.CRAFTS.findIndex((c) => c.kind === kind), a = -0.5, sup = support(i, 0, 0, a, env), pose = { x: 0, y: sup.y, z: 0, a, pitch: sup.pitch, roll: sup.roll };
    model.group.rotation.order = 'YXZ';
    model.group.position.set(0, sup.y, 0);
    model.group.rotation.set(sup.pitch, a, sup.roll);
    model.group.updateMatrixWorld(true);
    ground.geometry = new THREE.BoxGeometry(7, 0.4, 6).translate(0, -0.2, 0);
    ground.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-gx, 1, -gz).normalize());
    slopeStats = { slope: g, ok: sup.ok, pitch: +sup.pitch.toFixed(3), roll: +sup.roll.toFixed(3), feet: (S.feet || []).map(([lx, lz]) => { const w = D.toWorld(pose, lx, 0, lz); return +(w[1] - env.surface(w[0], w[2]).h).toFixed(3); }) };
    cam.fov = 40;
    cam.position.set(-8.5, env.surface(-8.5, 1).h + 0.45, 1);
    cam.lookAt(0, sup.y + 0.5, -0.4);
  } else if (view === 'ext') {
    cam.fov = 40;
    cam.position.copy(kind === D.FLOAT ? at(11, 6, 13) : at(9, 5.5, 10));
    cam.lookAt(kind === D.FLOAT ? at(0, 1.9, 0) : at(0, 1.4, -2.2));
  } else if (view === 'rear') {
    cam.fov = 40;
    cam.position.copy(kind === D.FLOAT ? at(-10, 4.5, -12) : at(-9, 6, -11));
    cam.lookAt(kind === D.FLOAT ? at(0, 2.2, 0) : at(0, 1.8, -2));
  } else if (view === 'fp' || view === 'fpfull') {
    cam.fov = 77;
    cam.near = 0.05;
    const e = CP.seatEye(kind, S.seats.indexOf(seated.find((x) => x.s.pilot).s));
    cam.position.copy(e);
    cam.rotation.set(kind === D.FLOAT ? -0.3 : -0.5, Math.PI + (kind === D.FLOAT ? 0 : 0.15), 0, 'YXZ');
  } else if (view === 'cabin') {
    cam.fov = 77;
    const i = kind === D.FLOAT ? 4 : 3, e = CP.seatEye(kind, i);
    cam.position.copy(e);
    cam.rotation.set(-0.12, Math.PI + (kind === D.FLOAT ? -0.12 : 0), 0, 'YXZ');
  } else if (chase) {
    const [{ Crafts }, { Cabin }, { CameraRig }] = await Promise.all([import('../src/world/crafts.js'), import('../src/player/cabin.js'), import('../src/player/camera.js')]);
    const seat = +chase[1], pose = { x: 0, y: 0, z: 0, a: 0, pitch: 0, roll: 0 }, poses = [{ ...pose, x: 5000 }, { ...pose, x: 5000 }];
    poses[kind] = pose;
    const crafts = { poses, models: models.map((m) => ({ ...m, root: m.group })), speed: [0, 0], recs: [null, null], own: -1, blocked: Crafts.prototype.blocked };
    const P = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: 0, grounded: true, air: 0, seat: null, deck: null };
    const pilot = { on: null, s: pose, shown: { c0: 0, c1: 0, c2: 0 }, start() {}, stop() {}, resting: () => true, tick() {} };
    const cabin = new Cabin({ crafts, world: null, pilot, player: P, avatar: { root: new THREE.Object3D(), queue() {} }, net: { tid: 0 }, clock: () => 0, hint: () => 'E', swapHint: () => 'U' });
    cabin.take(kind, seat, null, 0);
    const views = [{ name: 'Close', dist: 4.2, side: 0.55 }, { name: 'Wide', dist: 8.5, side: 0.2 }, { name: 'Drone', dist: 32, side: 0, minPitch: 0.75 }, { name: 'First person', fp: true }];
    const rcam = { view: chase[2] === 'w' ? 1 : chase[2] === 'd' ? 2 : 0, yaw: Math.PI + 0.5, pitch: 0.2, lastMouse: 0, shoulder: 1, ads: 0, fpView: false };
    const floorY = ground.position.y, physics = { solidAt: (x, y, z) => y < floorY || crafts.blocked(x, y, z), groundAt: () => floorY, terrainAt: () => floorY };
    const body = { root: new THREE.Object3D(), head: new THREE.Object3D(), w: { ground: 1, climb: 0, swim: 0, wallrun: 0 }, land: 0, tag: {}, setVisible() {}, hide() {}, show() {} };
    cam.fov = 77;
    const rig = new CameraRig({
      camera: cam, cam: rcam, views, player: P, bike: { speed: 0 }, avatar: body, vehicles: { cockpit() {}, view() {} }, physics, interiors: { inside: false }, clubGear: {}, knockcam: {},
      settings: { shake: false, fov: 77, speedFx: 0 }, baseFov: 77, state: () => 'play', selfie: () => null, drone: () => null, focus: () => null, held: () => null,
      flip: () => 0, rolling: () => false, tumble: () => null, speed: () => 0, surge: () => 0, speedFov: () => 0, fpArms: () => false, craft: () => cabin.view(),
    });
    for (let f = 0; f < 90; f++) {
      cabin.hold(0, 0, false, false, false);
      rig.update(1 / 60);
    }
    const v = cabin.view();
    chaseStats = { seat, view: views[rcam.view].name, arm: +cam.position.distanceTo(new THREE.Vector3(v.x, v.y + v.camH, v.z)).toFixed(2), want: rcam.view ? Math.max(views[rcam.view].dist, v.camDist * 1.6) : v.camDist, own: crafts.own };
  } else {
    renderer.localClippingEnabled = true;
    const cut = [new THREE.Plane(new THREE.Vector3(1, 0, 0), kind === D.FLOAT ? 0.6 : 0.76)];
    for (const m of mats.list) m.clippingPlanes = cut;
    cam.fov = 34;
    cam.position.copy(kind === D.FLOAT ? at(-9.5, 3.2, 0.6) : at(-8, 1.9, 0.6));
    cam.lookAt(kind === D.FLOAT ? at(0, 2.5, 0.6) : at(0, 1.3, 0.6));
  }
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  renderer.render(scene, cam);
  stage.classList.add('model');
  stage.append(out);
  await frames(2);
  return {
    tris: Object.fromEntries(models.map((m, i) => [i ? 'heli' : 'float', m.tris])), calls: { exterior: extCalls, cockpit: cockCalls }, compiled, warmed,
    fresh, buildMs: +built.toFixed(1), bakeMs: +bakeMs.toFixed(3), reach, clear, chase: chaseStats, slope: slopeStats,
  };
}
