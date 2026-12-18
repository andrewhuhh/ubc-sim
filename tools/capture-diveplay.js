// Diving as played (player/dive.js behind DIVE_OPEN): diveplay=<fp|tp|shore|dock|touch>[@spanish|@tower]. Like dive= it
// reads data/terrain.bin (the heightfield alone) for the real sea floor and the ocean's shore texture, with the bounded
// stand-in shore of tools/capture-dive.js. The player is the game's own: the real Traverse (swimStep, move, mantle,
// headroom), the real Dive, real Physics and colliders, and main.js's own step block, read as text from `trav.aim(` to
// the water bookkeeping and run with stand-ins for the systems it touches (as talk= reads main.js), so the floor,
// ceiling and surface rules are the ones the game runs. The real CameraRig follows it in first person (fp, dock) or the
// Close third-person view (tp, shore, touch), the real Avatar takes the dive pose, a stand-in remote avatar is placed
// the way net/players.js places a peer (its root at the relayed y, 12 Hz), and the real Seabed is built by addSeabed and
// updated from the camera each frame. Scripts: fp and tp dive from the surface 25 m out (crouch held 2.5 s), swim out
// 3 s, then let go and float back to the surface swim; shore dives and swims for the beach along the floor until the
// player walks out; dock dives under a stand-in dock (a collider box whose underside is below the surface swimmer's head),
// rises into it holding jump (the head must stop at its underside), lets go and must be steered out and surface; touch does the tp dive holding the real TouchControls crouch
// and jump buttons (run with --touch; seat holds crouch and jump while seated in a craft (P.seat, as the cabin seats a
// player; main.js runs Dive.step before cabin.hold returns) and must never dive or show the keys; getout leaves the seat,
// falls into the sea, dives and surfaces; a synthetic pointer can't be captured, so the two buttons' setPointerCapture is a
// no-op). live plays it: the real PaintPost and Underwater (render/underwater.js) over the same coast, run as the game
// runs them, first runs the tp script toggling the look and the view (it must compile nothing), then hands the player
// over in requestAnimationFrame: WASD (or the touch stick) swims, mouse drag (or a touch drag) looks, the crouch and jump
// keys (or touch buttons) dive and rise, the view key toggles first and third person, L toggles the underwater look
// against the seabed alone (as before render/underwater.js: the floor's lifted ceiling, the air's fog, no lens pass or sea
// life) and R toggles reduced motion; the depth shows on screen and stats.live tracks it (lookCompiles stays 0). Fails if the script compiles a program or uploads a buffer or texture after the
// warm-up (the skinned avatars' per-frame bone matrices, which every avatar in the game sends, are counted apart as
// bonePoses), or if the depth trace misses its marks. Stats: compiled (0), uploads (0), diveMs (max Dive.step), seabedMs
// (max Seabed.update), maxDepth, the camera's lowest y under the waterline, end state, and `depths`, the trace
// [t s, feet depth under the surface swim m, camera y - waterline m, diving] every 0.5 s.
import * as THREE from 'three';
import { land } from './capture-dive.js';

const SPOTS = { spanish: { at: [1330, -1934], out: [0, -1] }, tower: { at: [-1352, -821], out: [-1, 0] } };
const SHOTS = ['fp', 'tp', 'shore', 'dock', 'touch', 'seat', 'getout', 'live'];
const UPLOADS = ['compileShader', 'linkProgram', 'bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texImage3D', 'texStorage2D', 'compressedTexImage2D'];
const DT = 1 / 60;
const STEP_FROM = '  trav.aim(cam.yaw', STEP_TO = '  if (P.grounded || P.swimming) {\n    const pool';
const PARAMS = ['BIKE', 'CAM_PITCH', 'HARD', 'MAX_MOVE', 'P', 'SWIM', 'THREE', 'WATER_LEVEL', 'bike', 'cam', 'clampInto', 'crouchHeld', 'dive', 'dt', 'fwdIn', 'heightAt', 'jumpHeld', 'jumpPressed', 'knocks', 'physics', 'playing', 'prevX', 'prevY', 'prevZ', 'props', 'rig', 'sideIn', 'slopeAt', 'slopeN', 'smash', 'sound', 'splash', 'trav', 'waterAt'];

export async function divePlayShot(arg = 'tp', size = 512, stage, frames) {
  const [shot, where = 'spanish'] = arg.split('@');
  if (!SHOTS.includes(shot) || !SPOTS[where]) throw new Error('diveplay shots: ' + SHOTS.join(', ') + ', each with @' + Object.keys(SPOTS).join(' or @'));
  const real = window.fetch;
  window.fetch = (u, ...rest) => (String(u).includes('/split/') ? Promise.resolve(new Response(null, { status: 404 })) : real(u, ...rest));
  const T = await import('../src/world/terrain.js');
  await T.loadTerrain('data/terrain.bin');
  window.fetch = real;
  const mainText = await (await real('src/main.js')).text();
  const a = mainText.indexOf(STEP_FROM), b = mainText.indexOf(STEP_TO);
  if (a < 0 || b < a) throw new Error('main.js step block not found');
  const block = new Function(...PARAMS, mainText.slice(a, b));
  const [{ oceanMaterial, updateWater, WATER }, { addSeabed, SEABED }, { PAINT, PaintPost }, { warmUp }, { Traverse, SWIM }, { Dive }, { DIVE, diveWeight }, { CameraRig, BASE_FOV }, { Avatar }, { DEFAULT_LOOK }, { Physics }, { colliders }, { groundQueries }, { HARD, clampInto }, { BIKE }, { bindings: K }, { TOUCH }, { Underwater, stillMotion }, { lookDelta }, { LOOKS }] = await Promise.all([
    import('../src/render/water.js'), import('../src/render/seabed.js'), import('../src/render/paint.js'), import('../src/core/perf.js'), import('../src/player/traverse.js'),
    import('../src/player/dive.js'), import('../src/player/divedata.js'), import('../src/player/camera.js'), import('../src/player/avatar.js'), import('../src/player/look.js'),
    import('../src/world/physics.js'), import('../src/world/colliders.js'), import('../src/world/ground.js'), import('../src/world/bounddata.js'), import('../src/player/movedata.js'),
    import('../src/core/bindings.js'), import('../src/core/quality.js'), import('../src/render/underwater.js'), import('../src/player/lookinput.js'), import('../src/render/looks.js'),
  ]);
  for (let i = 0; i < 400 && WATER.uRippleTex.value.version < 2; i++) await new Promise((r) => setTimeout(r, 25));
  PAINT.uSkyTint.value.set('#b1d7e4');
  const live = shot === 'live', WL = T.WATER_LEVEL, w = live ? innerWidth : size, h = live ? innerHeight : Math.round((size * 9) / 16);
  const renderer = new THREE.WebGLRenderer({ antialias: !live, preserveDrawingBuffer: true, logarithmicDepthBuffer: live });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  const out = renderer.domElement;
  Object.assign(out.style, { width: w + 'px', height: h + 'px', display: 'block' });
  const scene = new THREE.Scene(), horizon = new THREE.Color('#cfe2f2');
  scene.background = horizon;
  scene.fog = new THREE.Fog(horizon, 220, 1900);
  const sun = new THREE.DirectionalLight('#fff4e2', 2.2);
  sun.position.set(-300, 500, 200);
  scene.add(sun, new THREE.HemisphereLight('#d6e4f0', '#4a5a3c', 1.1));
  const { at: [sx, sz], out: [ox, oz] } = SPOTS[where];
  scene.add(land(T, sx, sz));
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000, 40, 40), oceanMaterial());
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = WL;
  scene.add(ocean);
  const post = live ? new PaintPost(renderer) : null;
  post?.setSize(w, h, 1);
  post?.fightZone(null, 0);
  if (post) for (const [k, v] of Object.entries(LOOKS.grounded.post)) post.final.uniforms[k].value = v.isVector3 ? v.clone() : v;
  if (post) [post.ssao, post.bloom] = [LOOKS.grounded.post.uAO, LOOKS.grounded.post.uBloom];
  const under = live ? new Underwater({ scene, post }) : null, seabed = under ? under.seabed : addSeabed(scene, ocean);
  const nightLook = seabed.uniforms.uNight.value;
  const paint = () => (post ? post.render(scene, camera) : renderer.render(scene, camera));
  const along = (d) => [sx + ox * d, sz + oz * d];

  const [dx, dz] = along(110), deck = { y0: WL + 0.25, y1: WL + 0.75, hx: 4, hz: 4 };
  const dock = new THREE.Mesh(new THREE.BoxGeometry(deck.hx * 2, deck.y1 - deck.y0, deck.hz * 2), new THREE.MeshStandardMaterial({ color: '#7a6248', roughness: 0.9 }));
  dock.position.set(dx, (deck.y0 + deck.y1) / 2, dz);
  if (shot === 'dock') scene.add(dock);
  const physics = new Physics({ buildings: [] });
  if (shot === 'dock') colliders.box(dx, dz, deck.hx, deck.hz, deck.y0, deck.y1);
  const { waterAt } = groundQueries({ areas: [] }, physics);

  const camera = new THREE.PerspectiveCamera(70, w / h, 0.1, 7000);
  const fp = shot === 'fp' || shot === 'dock';
  const VIEWS = [{ name: 'Close', dist: 4.2, side: 0.55 }, { name: 'Wide', dist: 8.5, side: 0.2 }, { name: 'Drone', dist: 32, side: 0, minPitch: 0.75 }, { name: 'First person', fp: true }];
  const start = along(shot === 'dock' ? 101 : shot === 'shore' ? 70 : 120);
  const yaw0 = Math.atan2(-ox, -oz);
  const P = { pos: new THREE.Vector3(start[0], SWIM.y, start[1]), vel: new THREE.Vector3(), heading: yaw0 + Math.PI, grounded: false, crouch: 0, slide: 0, riding: false, climbing: false, climbSide: 0, wallrun: 0, swimming: true, air: 0, groundY: 0, onTerrain: false, kind: 'water', water: WL, vis: 0, dip: 0, dipV: 0, splashClock: 0, posed: null };
  const cam = { yaw: yaw0, pitch: fp ? -0.1 : 0.28, view: fp ? 3 : 0, shoulder: 1, fpView: false, ads: 0, lastMouse: 0 };
  const avatar = new Avatar({ ...DEFAULT_LOOK, name: '', topColor: '#c8102e' });
  const peer = new Avatar({ ...DEFAULT_LOOK, name: '', topColor: '#1c6fb8' });
  scene.add(avatar.root, peer.root);
  for (const it of [avatar, peer]) if (it.tag) it.tag.visible = false;
  const settings = { fun: false, shake: false, shakeAmt: 0, fov: BASE_FOV, speedFx: 'off' };
  const trav = Object.assign(Object.create(Traverse.prototype), {
    ctx: { settings, keys: new Set(), state: () => 'play', outfit: () => null, statFree: () => true, deck: () => false, physics, indoors: () => false, interiors: { open: new Map() } },
    P, jumps: 1, hang: 0, kickT: 9, dblT: 9, wallAt: 9, wallN: { x: 0, z: 0 }, stun: 0, crouched: false, run: null, rope: null, slide: null, mantle: null, lip: null, regrab: 0, runAgain: 0,
    free: false, cut: false, slingWas: false, kind: null, flip: 0, tuck: 0, fwdIn: 0, sideIn: 0, surge: 0, felt: null, wasClimbing: false, aimYaw: 0, aimUp: 0, landT: 9, landV: null, buffer: 0, soft: 0, sinceSlide: 9, held: false,
  });
  trav.tumble = { kick() {}, pitch: 0, roll: 0, pack: () => 0 };
  trav.reset = () => {};
  trav.playMantle = () => {};
  const tipsShown = [];
  const dive = new Dive({ player: P, physics, trav, tips: { show: (id) => tipsShown.includes(id) || tipsShown.push(id) }, indoors: () => false, playing: () => true });
  const rig = new CameraRig({
    camera, cam, speedFov: () => 0, views: VIEWS, player: P, bike: { speed: 0 }, avatar, vehicles: { view() {}, cockpit() {} }, physics, interiors: { inside: null }, clubGear: { aiming: false, zoomed: false, active: false },
    fight: { active: false }, knockcam: { active: false }, settings, baseFov: BASE_FOV, state: () => 'play', selfie: () => null, drone: () => null, focus: () => null, held: () => null,
    flip: () => 0, rolling: () => false, tumble: () => null, speed: () => 0, surge: () => 0, fpArms: () => false,
  });
  const keys = new Set();
  addEventListener('keydown', (e) => keys.add(e.code));
  addEventListener('keyup', (e) => keys.delete(e.code));
  let touch = null;
  const html = await (await real('index.html')).text();
  const hud = new DOMParser().parseFromString(html, 'text/html').getElementById('hud');
  hud.hidden = false;
  document.body.append(hud);
  for (const el of hud.children) el.style.display = 'none';
  let lookOn = true, lookCompiles = 0, toggles = 0;
  const away = new THREE.PerspectiveCamera();
  away.position.set(0, 1e4, 0);
  const sea = (c) => {
    if (!under) return seabed.update(c);
    if (lookOn) return under.update(DT, c);
    under.update(0, away);
    return seabed.update(c);
  };
  const setLook = (on) => {
    if (!under || on === lookOn) return;
    const n = renderer.info.programs.length;
    lookOn = on;
    seabed.uniforms.uLift.value = on ? 0 : SEABED.lift;
    seabed.uniforms.uLensOn.value = on ? 1 : 0;
    seabed.uniforms.uNight.value = on ? nightLook : 0.04;
    sea(camera);
    paint();
    toggles++;
    lookCompiles += renderer.info.programs.length - n;
  };
  const setView = (first) => {
    cam.view = first ? 3 : 0;
    cam.pitch = first ? -0.1 : 0.28;
  };
  const turn = (dx, dy, k) => {
    const { yaw, pitch } = lookDelta(dx, dy, k);
    cam.yaw -= yaw;
    cam.pitch = Math.max(VIEWS[cam.view].fp ? -1.35 : -0.45, Math.min(1.35, cam.pitch + pitch));
    cam.lastMouse = performance.now();
  };
  if (shot === 'touch' || (live && TOUCH)) {
    if (!TOUCH) throw new Error('diveplay=touch needs --touch');
    document.documentElement.classList.add('touch');
    document.body.classList.add('touch');
    const { TouchControls } = await import('../src/ui/touch.js');
    const none = () => false;
    touch = new TouchControls({
      state: () => 'play', fight: { active: false }, fishing: { equipped: false }, sports: { ready: none }, fun: none, driving: none, bikeCallable: none, chatty: none, sea: () => dive.sea, sound: { start() {} },
      clubGear: { active: false, ads: false, list: [], weapon: { name: 'Paint' } }, look: live ? turn : () => {}, openMap() {}, phoneOut: none, putAway() {},
    });
    if (!live) for (const k of ['crouch', 'jump']) touch.btns[k].setPointerCapture = () => {};
  }
  const bike = { speed: 0, pos: new THREE.Vector3(), heading: 0, lean: 0 }, splash = { burst() {}, update() {} }, sound = { land() {} };
  const props = { brush: () => 1, contact: () => null };
  const slopeN = new THREE.Vector3();

  const press = (btn, on) => {
    const el = touch.btns[btn], r = el.getBoundingClientRect();
    el.dispatchEvent(new PointerEvent(on ? 'pointerdown' : 'pointerup', { pointerId: btn === 'jump' ? 7 : 8, bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerType: 'touch', isPrimary: true }));
  };
  const hold = { crouch: false, jump: false };
  const setHold = (name, on) => {
    if (hold[name] === on) return;
    hold[name] = on;
    if (touch && !live) press(name, on);
    else dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: K.code(name), key: K.code(name) }));
  };

  let t = 0, tracing = true, diveMs = 0, seabedMs = 0, maxDepth = 0, camLow = Infinity, camHigh = -Infinity, sinceTrace = 0, frame = 0, net = 0, labels = null, legend = null;
  const depths = [], peerAt = new THREE.Vector3().copy(P.pos), peerLast = new THREE.Vector3().copy(P.pos), peerVel = new THREE.Vector3();
  const tick = (fwd, draw, side = 0) => {
    const prevX = P.pos.x, prevY = P.pos.y, prevZ = P.pos.z, playing = true;
    const crouchHeld = K.held(keys, 'crouch'), jumpHeld = K.held(keys, 'jump');
    const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
    const wx = -sy * fwd + cy * side, wz = -cy * fwd - sy * side, len = Math.hypot(wx, wz);
    trav.posture(DT, false, crouchHeld);
    const d0 = performance.now();
    dive.step(DT, crouchHeld, jumpHeld, fwd !== 0 || side !== 0);
    if (t > 0.2) diveMs = Math.max(diveMs, performance.now() - d0);
    if (!P.seat) {
      if (P.swimming) trav.swimStep(DT, len ? wx / len : 0, len ? wz / len : 0, Math.min(1, len), false);
      else trav.groundStep(DT, wx * trav.gait.walk, wz * trav.gait.walk, 14, trav.gait.walk * Math.min(1, len), false);
      if (len > 0) P.heading = VIEWS[cam.view].fp ? cam.yaw + Math.PI : Math.atan2(wx, wz);
      block(BIKE, 0.28, HARD, 0.3, P, SWIM, THREE, WL, bike, cam, clampInto, crouchHeld, dive, DT, fwd, T.heightAt, jumpHeld, false, () => {}, physics, playing, prevX, prevY, prevZ, props, rig, side, T.slopeAt, slopeN, () => {}, sound, splash, trav, waterAt);
    }
    t += DT;
    avatar.root.position.copy(P.pos);
    avatar.root.rotation.set(0, P.heading, 0);
    const hs = Math.hypot(P.vel.x, P.vel.z), mode = trav.mantle ? 'climb' : P.swimming ? 'swim' : !P.grounded && P.air > 0.12 ? 'air' : hs > 0.3 ? 'walk' : 'idle';
    avatar.animate(DT, mode, hs, { vy: P.vel.y, vel: P.vel, crouch: P.crouch, mantle: trav.mantle ? Math.max(0.01, trav.mantle.k) : 0, dive: dive.pose });
    net += DT;
    if (net >= 1 / 12) {
      net = 0;
      peerLast.copy(peerAt);
      peerAt.set(P.pos.x + Math.cos(P.heading) * 1.6, P.pos.y, P.pos.z - Math.sin(P.heading) * 1.6);
    }
    peerVel.lerp(new THREE.Vector3().subVectors(peerAt, peer.root.position).divideScalar(DT), 1 - Math.exp(-10 * DT));
    peer.root.position.copy(peerAt);
    peer.root.rotation.set(0, P.heading, 0);
    peer.animate(DT, mode, hs, { vy: peerVel.y, vel: peerVel, dive: mode === 'swim' ? diveWeight(peerAt.y) : 0 });
    touch?.update();
    if (!TOUCH && dive.sea && !legend) {
      const el = document.getElementById('dive-legend');
      legend = el && { shown: !el.hidden && getComputedStyle(el).display !== 'none', text: el.textContent.replace(/\s+/g, ' ').trim() };
    }
    if (touch && dive.sea && !labels) labels = { crouch: touch.btns.crouch.getAttribute('aria-label'), jump: touch.btns.jump.getAttribute('aria-label') };
    rig.update(DT);
    if (live) avatar.tag.visible = false;
    camera.updateMatrixWorld();
    const s0 = performance.now();
    sea(camera);
    if (t > 0.2) seabedMs = Math.max(seabedMs, performance.now() - s0);
    updateWater(DT, t, 'clear');
    if (post) post.final.uniforms.uTime.value = t;
    const depth = Math.max(0, SWIM.y - P.pos.y);
    maxDepth = Math.max(maxDepth, depth);
    camLow = Math.min(camLow, camera.position.y - WL);
    camHigh = Math.max(camHigh, camera.position.y - WL);
    sinceTrace += DT;
    if (tracing && sinceTrace >= 0.5) {
      sinceTrace = 0;
      depths.push([+t.toFixed(1), +depth.toFixed(2), +(camera.position.y - WL).toFixed(2), P.diving ? 1 : 0]);
    }
    if (draw ?? ++frame % 6 === 0) paint();
  };
  const run = (sec, fwd = 0, until = null) => {
    for (let i = 0; i < sec / DT; i++) {
      tick(fwd);
      if (until?.()) return true;
    }
    return false;
  };

  rig.update(DT);
  camera.updateMatrixWorld();
  sea(camera);
  scene.updateMatrixWorld(true);
  const screen = post && { scene: post.quadScene, camera: post.quadCam, toneMappings: [THREE.ACESFilmicToneMapping], glow: [post.down, post.blur].map((m) => new THREE.Mesh(post.quad.geometry, m)), glowTarget: post.a };
  await warmUp(renderer, scene, camera, { shadows: false, screen, sceneTarget: post?.scene });
  paint();
  const warmed = renderer.info.programs.length, gl = renderer.getContext(), calls = {}, saved = {};
  const bones = new Set();
  scene.traverse((o) => o.isSkinnedMesh && o.skeleton.boneTexture && bones.add(o.skeleton.boneTexture.image.data));
  let posed = 0;
  for (const k of UPLOADS) {
    if (!gl[k]) continue;
    saved[k] = gl[k];
    gl[k] = (...x) => {
      if (k === 'texSubImage2D' && bones.has(x.at(-1))) posed++;
      else calls[k] = (calls[k] || 0) + 1;
      return saved[k].apply(gl, x);
    };
  }
  renderer.setSize(w / 4, h / 4, false);
  post?.setSize(w, h, 0.25);
  const marks = {};
  run(0.5);
  if (shot === 'shore') {
    setHold('crouch', true);
    run(1.6);
    setHold('crouch', false);
    cam.yaw = yaw0 + Math.PI;
    P.heading = yaw0;
    marks.walkedOut = run(40, 1, () => !P.swimming && P.grounded && P.pos.y > WL);
    marks.diving = P.diving;
    run(1, 1);
    marks.onShore = !P.swimming && P.pos.y > WL;
  } else if (shot === 'dock') {
    cam.yaw = yaw0;
    setHold('crouch', true);
    run(1.4);
    marks.underDock = run(6, 1, () => Math.abs(P.pos.x - dx) < 1 && Math.abs(P.pos.z - dz) < 1);
    setHold('crouch', false);
    setHold('jump', true);
    run(4, 0.001);
    setHold('jump', false);
    marks.headUnderDeck = +(deck.y0 - (P.pos.y + trav.height())).toFixed(3);
    marks.pinnedDepth = +(SWIM.y - P.pos.y).toFixed(2);
    const from = P.pos.clone();
    marks.surfaced = run(20, 0, () => !P.diving && SWIM.y - P.pos.y < 0.05);
    marks.steeredOut = +Math.hypot(P.pos.x - from.x, P.pos.z - from.z).toFixed(2);
    marks.outside = Math.abs(P.pos.x - dx) > deck.hx || Math.abs(P.pos.z - dz) > deck.hz;
    marks.escapeS = +t.toFixed(1);
  } else if (shot === 'seat') {
    P.seat = { craft: 0, seat: 1 };
    P.swimming = false;
    P.pos.y = WL + 0.6;
    setHold('crouch', true);
    setHold('jump', true);
    let dove = false, shown = false;
    run(3, 0, () => { dove ||= !!P.diving || dive.sea; shown ||= !document.getElementById('dive-legend')?.hidden && !!document.getElementById('dive-legend'); return false; });
    setHold('crouch', false);
    setHold('jump', false);
    marks.seatedDove = dove;
    marks.seatedLegend = shown;
    marks.seatedY = +(P.pos.y - WL).toFixed(2);
    marks.poseWhileSeated = dive.pose;
  } else if (shot === 'getout') {
    P.seat = { craft: 0, seat: 1 };
    P.swimming = false;
    P.pos.y = WL + 0.6;
    run(0.5);
    P.seat = null;
    P.grounded = false;
    P.vel.set(ox * 1.5, 2, oz * 1.5);
    marks.fellIn = run(4, 0, () => P.swimming);
    run(0.5);
    setHold('crouch', true);
    run(2);
    marks.downAt = +(SWIM.y - P.pos.y).toFixed(2);
    setHold('crouch', false);
    marks.surfaced = run(15, 0, () => !P.diving && SWIM.y - P.pos.y < 0.05);
    marks.surfaceS = +t.toFixed(1);
  } else if (live) {
    setHold('crouch', true);
    run(2.5);
    marks.downAt = +(SWIM.y - P.pos.y).toFixed(2);
    setLook(false);
    run(1, 1);
    setView(true);
    run(1, 1);
    setLook(true);
    run(1, 1);
    setView(false);
    setHold('crouch', false);
    setHold('jump', true);
    run(0.6);
    setHold('jump', false);
    marks.surfaced = run(15, 0, () => !P.diving && SWIM.y - P.pos.y < 0.05);
    marks.surfaceS = +t.toFixed(1);
    setLook(false);
    run(0.5);
    setLook(true);
    marks.lookToggles = toggles;
    marks.lookCompiles = lookCompiles;
  } else {
    setHold('crouch', true);
    run(2.5);
    marks.downAt = +(SWIM.y - P.pos.y).toFixed(2);
    run(3, 1);
    setHold('crouch', false);
    setHold('jump', true);
    run(0.6);
    setHold('jump', false);
    marks.surfaced = run(15, 0, () => !P.diving && SWIM.y - P.pos.y < 0.05);
    marks.surfaceS = +t.toFixed(1);
  }
  run(0.5);
  gl.finish();
  if (!live) for (const k in saved) gl[k] = saved[k];
  renderer.setSize(w, h, false);
  post?.setSize(w, h, 1);
  const compiled = renderer.info.programs.length - warmed, uploads = Object.values(calls).reduce((x, y) => x + y, 0);
  if (compiled || uploads) throw new Error('the dive compiled ' + compiled + ' programs and made ' + uploads + ' GPU uploads after the warm-up: ' + JSON.stringify(calls));
  const fails = [];
  if (shot === 'shore') { if (!marks.walkedOut || !marks.onShore) fails.push('never walked out onto the shore'); }
  else if (shot === 'dock') { if (!marks.underDock) fails.push('never reached under the dock'); if (!marks.surfaced || !marks.outside) fails.push('stayed trapped under the dock'); if (marks.headUnderDeck < -0.01 || marks.pinnedDepth < 0.2) fails.push('rose through the dock'); }
  else if (shot === 'seat') { if (marks.seatedDove || marks.seatedLegend || marks.seatedY !== 0.6 || marks.poseWhileSeated) fails.push('a seated player dove or saw the dive keys'); }
  else {
    if (shot === 'getout' && !marks.fellIn) fails.push('never fell into the sea from the seat');
    if (marks.downAt < 2) fails.push('dove only ' + marks.downAt + ' m');
    if (!marks.surfaced) fails.push('never floated back to the surface');
    if (camLow > -0.5) fails.push('the camera never went under the waterline');
    if (live && (lookCompiles || toggles < 4)) fails.push('the look toggle compiled ' + lookCompiles + ' programs over ' + toggles + ' toggles');
  }
  if (!TOUCH && shot !== 'seat' && !(legend?.shown && legend.text === K.text('crouch') + 'Dive' + K.text('jump') + 'Rise')) fails.push('no Dive and Rise keys shown at sea: ' + JSON.stringify(legend));
  if (touch && !(labels?.crouch === 'Dive (hold)' && labels?.jump === 'Rise (hold)')) fails.push('touch buttons not labelled Dive and Rise at sea: ' + JSON.stringify(labels));
  if (fails.length) throw new Error(fails.join('; ') + ' ' + JSON.stringify({ marks, depths, floor: [0, 20, 40, 60, 80, 100, 120, 150, 190].map((d) => [d, +(WL - T.heightAt(...along(d))).toFixed(2)]) }));

  // The still: replay the dive's look (fp/tp/touch: 2.5 m down, the shore: halfway in, dock: under the deck) from the trace's state.
  // live: the player takes over from the surface where the script started, the look on and third person.
  const playLive = (stats) => {
    tracing = false;
    P.pos.set(start[0], SWIM.y, start[1]);
    P.vel.set(0, 0, 0);
    cam.yaw = yaw0;
    setView(false);
    for (const k in calls) delete calls[k];
    const handed = renderer.info.programs.length, L = (stats.live = { depth: 0, maxDepth: 0, state: 'over', look: true, view: 'third', reduced: stillMotion(), frames: 0, swum: 0, toggles: 0, lookCompiles: 0, compiled: 0, uploads: 0 });
    toggles = lookCompiles = 0;
    out.className = 'shot wide';
    Object.assign(out.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', touchAction: 'none' });
    stage.append(out);
    const bar = document.createElement('div');
    bar.id = 'dive-live';
    bar.style.cssText = 'position:fixed;top:var(--ui-s3);left:var(--ui-s3);z-index:var(--ui-z-top);display:flex;flex-wrap:wrap;gap:var(--ui-s2);align-items:center;font:600 var(--ui-t-sm) var(--ui-font);color:#fff';
    const keycap = (code) => (TOUCH ? '' : '<kbd class="ui-key sm">' + code + '</kbd> ');
    bar.innerHTML = '<output class="ui-btn" id="dl-depth"></output><button type="button" class="ui-btn" id="dl-look"></button><button type="button" class="ui-btn" id="dl-view"></button><button type="button" class="ui-btn" id="dl-motion"></button>';
    document.body.append(bar);
    const el = (id) => bar.querySelector('#' + id);
    const sync = () => {
      L.look = lookOn;
      L.view = VIEWS[cam.view].fp ? 'first' : 'third';
      L.reduced = under.reduced ?? stillMotion();
      el('dl-look').innerHTML = keycap('L') + (lookOn ? 'Look on' : 'Look off');
      el('dl-view').innerHTML = keycap(K.text('view')) + (L.view === 'first' ? 'First person' : 'Third person');
      el('dl-motion').innerHTML = keycap('R') + (L.reduced ? 'Reduced motion' : 'Full motion');
    };
    const act = { look: () => setLook(!lookOn), view: () => setView(!VIEWS[cam.view].fp), motion: () => { under.reduced = !(under.reduced ?? stillMotion()); } };
    const run = (id) => {
      act[id]();
      L.toggles = toggles;
      L.lookCompiles = lookCompiles;
      sync();
    };
    for (const id of Object.keys(act)) el('dl-' + id).addEventListener('click', (e) => { e.currentTarget.blur(); run(id); });
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (K.is(e, 'view')) run('view');
      else if (e.code === 'KeyL') run('look');
      else if (e.code === 'KeyR') run('motion');
    });
    let drag = null;
    out.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') drag = { x: e.clientX, y: e.clientY }; });
    addEventListener('pointerup', () => { drag = null; });
    addEventListener('pointermove', (e) => {
      if (!drag) return;
      turn(e.clientX - drag.x, e.clientY - drag.y, 0.0024);
      drag = { x: e.clientX, y: e.clientY };
    });
    addEventListener('resize', () => {
      renderer.setSize(innerWidth, innerHeight, false);
      post.setSize(innerWidth, innerHeight, 1);
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
    });
    sync();
    let last = performance.now(), acc = 0;
    const on = (id) => (K.held(keys, id) ? 1 : 0), unit = (v) => Math.max(-1, Math.min(1, v));
    const loop = (now) => {
      acc = Math.min(acc + (now - last) / 1000, DT * 8);
      last = now;
      const stick = touch ? touch.move : { x: 0, y: 0 };
      const fwd = unit(on('forward') - on('back') + stick.y), side = unit(on('right') - on('left') + stick.x);
      const x0 = P.pos.x, z0 = P.pos.z;
      for (; acc >= DT; acc -= DT) tick(fwd, false, side);
      L.swum = +(L.swum + Math.hypot(P.pos.x - x0, P.pos.z - z0)).toFixed(2);
      paint();
      L.frames++;
      L.depth = +Math.max(0, SWIM.y - P.pos.y).toFixed(2);
      L.maxDepth = Math.max(L.maxDepth, L.depth);
      L.state = lookOn ? under.state : seabed.under ? 'under' : 'over';
      L.camY = +(camera.position.y - WL).toFixed(2);
      L.compiled = renderer.info.programs.length - handed;
      L.uploads = Object.values(calls).reduce((x, y) => x + y, 0);
      const text = L.depth.toFixed(1) + ' m · ' + L.state;
      if (el('dl-depth').textContent !== text) el('dl-depth').textContent = text;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    return stats;
  };
  const stats = { spot: where, shot, compiled, uploads, bonePoses: posed, diveMs: +diveMs.toFixed(3), seabedMs: +seabedMs.toFixed(3), maxDepth: +maxDepth.toFixed(2), camLow: +camLow.toFixed(2), camHigh: +camHigh.toFixed(2), ...marks, tips: tipsShown, ...(labels ? { touchLabels: labels } : {}), ...(legend ? { legend } : {}), depths };
  if (live) return playLive(stats);
  stage.classList.add('model');
  stage.append(out);
  tracing = false;
  if (shot === 'dock') {
    P.pos.set(dx + ox * 2, SWIM.y - 2, dz + oz * 2);
    P.vel.set(0, 0, 0);
    setHold('crouch', true);
    run(0.5);
    cam.pitch = 0.35;
  } else if (shot === 'shore') {
    const [hx, hz] = along(14);
    P.pos.set(hx, Math.max(T.heightAt(hx, hz), SWIM.y - 1.2), hz);
    setHold('crouch', true);
    run(0.4, 1);
  } else if (shot !== 'seat') {
    const [hx, hz] = along(60);
    P.pos.set(hx, SWIM.y - 2.5, hz);
    P.vel.set(0, 0, 0);
    setHold('crouch', true);
    run(0.6, 1);
    if (!fp) cam.pitch = 0.05;
  }
  setHold('crouch', false);
  for (let i = 0; i < 20; i++) { rig.update(DT); camera.updateMatrixWorld(); }
  seabed.update(camera);
  renderer.render(scene, camera);
  stats.stillDepth = +Math.max(0, SWIM.y - P.pos.y).toFixed(2);
  stats.stillCamY = +(camera.position.y - WL).toFixed(2);
  stats.lensUnderSea = seabed.under;
  const still = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot wide' });
  still.getContext('2d').drawImage(out, 0, 0);
  out.replaceWith(still);
  renderer.dispose();
  renderer.forceContextLoss();
  await frames(2);
  return stats;
}
