// The Thunderbird Homecoming giver (activities/quests/quests.js): quest=<meet|next|deliver>[&touch=1].
// The real Quests with a stand-in quest state on a stand-in floor at the nest-door spot: meet, the giver with its name
// tag, the E prompt and the first step's line; next, the line said after the first step passes (no toast: the host
// says it) and the quest tracker showing that step; deliver, talking during the Courier step with no job open, the
// tracker saying where to take one; with &pin=job the job is taken and the real Marks tracks its sender (Courier.track),
// with &pin=other the player tracks an unrelated waypoint instead; &checking, just after a confirmed drop with the server's answer still on its way; &after shoots once the line has ended. Materials are warmed first, and the shot
// fails if a frame afterwards compiles a program. stats: the prompt, the line said, the toast and compiled (0).
import * as THREE from 'three';

const DT = 1 / 60;

export async function questShot(arg = 'meet', SIZE, stage, frames) {
  if (!['meet', 'next', 'deliver'].includes(arg)) throw new Error('quest=<meet|next|deliver>');
  const [{ Quests }, { QUEST }, { SPOTS }, { Avatar }, { DEFAULT_LOOK }, { warmUp }, { stackPrompt }, { TOUCH }, { fillToast }, { TrackOffer }] = await Promise.all([
    import('../src/activities/quests/quests.js'), import('../src/activities/quests/questdata.js'), import('../src/activities/quests/spots.js'), import('../src/player/avatar.js'),
    import('../src/player/look.js'), import('../src/core/perf.js'), import('../src/core/interact.js'), import('../src/core/quality.js'), import('../src/ui/toast.js'), import('../src/ui/marks/track.js'),
  ]);
  const { QuestTracker } = await import('../src/ui/tracker.js');
  const Q = QUEST.homecoming;
  const w = innerWidth * devicePixelRatio, h = innerHeight * devicePixelRatio;
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h });
  Object.assign(out.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh' });
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fbcd8');
  const spot = SPOTS['nest-door'];
  const sun = new THREE.DirectionalLight('#fff4e2', 1.6);
  sun.position.set(spot.x - 6, 12, spot.z + 8);
  sun.target.position.set(spot.x, 0, spot.z);
  scene.add(new THREE.HemisphereLight('#cfdcec', '#4a5a3a', 1.1), sun, sun.target);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(30, 0.1, 30).translate(0, -0.05, 0), new THREE.MeshStandardMaterial({ color: '#8d8a82', roughness: 1 }));
  floor.position.set(spot.x, 0, spot.z);
  scene.add(floor);

  if (!document.getElementById('hud')) {
    const html = await fetch('index.html').then((r) => r.text());
    const hud = new DOMParser().parseFromString(html, 'text/html').getElementById('hud');
    hud.hidden = false;
    document.body.append(hud);
  }
  const step = arg === 'deliver' ? 2 : 0;
  const real = fetch;
  window.fetch = (url, o) => {
    const path = new URL(url, location.href).pathname;
    if (path.startsWith('/api/quests') && o?.method === 'POST' && new URLSearchParams(location.search).has('checking')) return new Promise(() => {});
    if (path.startsWith('/api/quests')) return Promise.resolve(new Response(JSON.stringify(o?.method === 'POST' ? { id: Q.id, step: step + 1, done: step + 1 >= Q.steps.length, passed: step } : { quests: [{ id: Q.id, step, done: false }] }), { headers: { 'Content-Type': 'application/json' } }));
    return real(url, o);
  };
  const toastEl = document.getElementById('toast');
  const marks = { ctx: { can: () => true }, tracked: null, untrack() {}, track() {} };
  const offer = new TrackOffer({ marks, resolve: (t) => t, ready: () => true });
  let toasted = null;
  const toast = (text, ms, intent, track) => {
    toasted = text;
    fillToast(toastEl, text, intent);
    if (track) offer.attach(toastEl, track, () => {});
    toastEl.hidden = false;
  };
  const me = new Avatar({ ...DEFAULT_LOOK, name: '', topColor: '#c8102e' });
  me.setVisible(true);
  me.tag.visible = false;
  scene.add(me.root);
  const player = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), riding: false, driving: null, swimming: false };
  const cam = new THREE.PerspectiveCamera(42, w / h, 0.05, 300);
  const tracker = new QuestTracker();
  const pin = new URLSearchParams(location.search).get('pin');
  const job = pin ? { id: '1.near.0', state: 'taken', from: 'bluechip', to: 'totem' } : null;
  let waypoints = null;
  if (pin) {
    const [{ Marks }, { handOf, STOPS }] = await Promise.all([import('../src/ui/marks/marks.js'), import('../src/activities/courier/courierdata.js')]);
    const noop = () => {};
    waypoints = new Marks({ tracker, scene, camera: cam, player, ground: () => 0, physics: { buildingAt: () => null, nearestNamed: () => null, contains: () => false }, sound: { chime: noop }, toast: noop, party: { listen: noop, id: null }, zone: () => null, snap: null, trace: () => null, labels: document.getElementById('labels'), hud: document.getElementById('hud'), load: [], save: noop, can: () => true });
    if (pin === 'job') {
      const h = handOf('bluechip');
      waypoints.track({ name: STOPS.bluechip.name, x: h.x, z: h.z });
    } else waypoints.add(spot.x + 520, spot.z - 380, { name: 'Rose Garden', quiet: true });
  }
  const quests = new Quests({ scene, camera: cam, player, toast, tips: { show() {} }, tracker, job: () => job, inside: () => false, state: () => 'play' }, { riders: [] });
  quests.set(step);
  if (arg === 'deliver' && new URLSearchParams(location.search).has('checking')) quests.delivered();

  const ahead = 1.7, face = spot.face;
  player.pos.set(spot.x + Math.sin(face) * ahead, 0, spot.z + Math.cos(face) * ahead);
  me.root.position.copy(player.pos);
  me.root.rotation.set(0, face + Math.PI, 0);
  const side = new THREE.Vector3(Math.cos(face), 0, -Math.sin(face));
  const mid = new THREE.Vector3(spot.x, 0, spot.z).lerp(player.pos, 0.5);
  cam.position.copy(mid).addScaledVector(side, -3.4).add(new THREE.Vector3(Math.sin(face) * 3, 1.7, Math.cos(face) * 3));
  if (w < h) cam.position.lerp(mid, -0.9).setY(2.2);
  cam.lookAt(mid.x, 1.35, mid.z);
  cam.updateMatrixWorld(true);

  const tick = (n) => {
    for (let i = 0; i < n; i++) {
      me.animate(DT, 'idle', 0, { vel: new THREE.Vector3(), vy: 0 });
      quests.update(DT);
      waypoints?.update(true);
    }
    scene.updateMatrixWorld(true);
  };
  tick(2);
  quests.out.bodies.people.frustumCulled = false;
  await warmUp(renderer, scene, cam, { shadows: false, materials: [...quests.materials, ...(waypoints?.materials || [])] });
  renderer.render(scene, cam);
  const warmed = renderer.info.programs.length;
  tick(30);
  const t = quests.target('<kbd>E</kbd>');
  if (!t) throw new Error('no giver target at nest-door');
  if (arg === 'meet') quests.out.talk(t.key);
  else if (arg === 'deliver') quests.out.talk(t.key);
  else await t.act();
  for (let i = 0; i < 20 && quests.busy; i++) await new Promise((r) => setTimeout(r, 20));
  tick(1);
  renderer.render(scene, cam);
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('the giver compiled ' + compiled + ' programs the warm-up missed');
  stage.append(out);
  quests.out.hud(true);
  const p = document.getElementById('prompt');
  p.innerHTML = stackPrompt(t.prompt);
  p.hidden = false;
  if (TOUCH) {
    document.documentElement.classList.add('touch');
    document.body.classList.add('touch');
    const { TouchControls } = await import('../src/ui/touch.js');
    const none = () => false;
    const tc = new TouchControls({
      state: () => 'play', fight: { active: false }, fishing: { equipped: false }, sports: { ready: none }, fun: none, driving: none, bikeCallable: () => true, chatty: () => true,
      clubGear: { active: false, ads: false, list: [], weapon: { name: 'Paint' } }, look() {}, openMap() {}, phoneOut: none, putAway() {},
    });
    tc.update();
  }
  await frames(1);
  quests.out.hud(true);
  await frames(3);
  if (new URLSearchParams(location.search).has('after')) {
    t.key.until = 0;
    quests.out.hud(true);
    await frames(2);
  }
  const arrow = document.querySelector('#waypoints .pin-arrow.waypoint');
  return { prompt: t.prompt, said: t.key.bubble, toast: toasted, arrow: arrow ? arrow.style.visibility || 'shown' : null, tracker: document.getElementById('tracker').hidden ? null : document.getElementById('tracker').innerText.replace(/\s+/g, ' ').trim(), compiled };
}
