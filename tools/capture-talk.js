// The Homecoming conversation (activities/quests/talk.js through quests.js): talk=<meet|me|deliver|again|skip|after|live>
// [&scene=light|dark][&step=0|1|2][&touch=1]. The real Quests at the nest-door spot on a stand-in floor, its giver's real E
// target acted on, the server's answer stood in for, and a stand-in for main.js's part: the CameraRig's focus blend
// (the same lines as player/camera.js), the E dispatcher, the play keys, mouse and drag look, and the Quests ctx
// (release, lock, interrupts read from window.game: held, knock, state). meet: meeting the giver (the server moves the
// player onto the fish step), its first line; me: its second (the player's portrait and name); deliver: fish handed in
// (onto the Courier step), its last line; again: talking while on the Courier step; skip: Skip pressed on the deliver
// conversation's first line; after: the meet conversation finished, the follow camera back. live: left to real input
// (tools/talk-test.mjs drives it through window.talk) with a frame loop, live touch controls and the tips surface.
// stats: the panel's line, the step, quest posts, the tracker, whether the camera is back (restored) and compiled (0).
import * as THREE from 'three';

const DT = 1 / 60;
const MODES = ['meet', 'me', 'deliver', 'again', 'skip', 'after', 'live'];
const SCENES = { light: { sky: '#e8eef4', floor: '#d9d5cc', hemi: 1.35, sun: 1.9 }, dark: { sky: '#0f1b2c', floor: '#2b2e33', hemi: 0.45, sun: 0.55 } };
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export async function talkShot(arg = 'meet', SIZE, stage, frames) {
  if (!MODES.includes(arg)) throw new Error('talk=<' + MODES.join('|') + '>');
  const [{ Quests }, { QUEST }, { SPOTS }, { Avatar }, { DEFAULT_LOOK }, { warmUp }, { TOUCH }, { bindings: K }, { QuestTracker }] = await Promise.all([
    import('../src/activities/quests/quests.js'), import('../src/activities/quests/questdata.js'), import('../src/activities/quests/spots.js'), import('../src/player/avatar.js'),
    import('../src/player/look.js'), import('../src/core/perf.js'), import('../src/core/quality.js'), import('../src/core/bindings.js'), import('../src/ui/tracker.js'),
  ]);
  const { stackPrompt } = await import('../src/core/interact.js');
  const q = new URLSearchParams(location.search), Q = QUEST.homecoming;
  const step = q.has('step') ? +q.get('step') : { meet: 0, me: 0, after: 0, deliver: 1, skip: 1, again: 2 }[arg] ?? 0;
  const moves = arg !== 'again' && q.get('moves') !== '0';
  const sc = SCENES[q.get('scene')] || { sky: '#9fbcd8', floor: '#8d8a82', hemi: 1.1, sun: 1.6 };
  const w = innerWidth * devicePixelRatio, h = innerHeight * devicePixelRatio, portrait = w < h;
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h });
  Object.assign(out.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh' });
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(sc.sky);
  const spot = SPOTS['nest-door'];
  const sun = new THREE.DirectionalLight('#fff4e2', sc.sun);
  sun.position.set(spot.x - 6, 12, spot.z + 8);
  sun.target.position.set(spot.x, 0, spot.z);
  scene.add(new THREE.HemisphereLight('#cfdcec', '#4a5a3a', sc.hemi), sun, sun.target);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(40, 0.1, 40).translate(0, -0.05, 0), new THREE.MeshStandardMaterial({ color: sc.floor, roughness: 1 }));
  floor.position.set(spot.x, 0, spot.z);
  scene.add(floor);

  if (!document.getElementById('hud')) {
    const html = await fetch('index.html').then((r) => r.text());
    const hud = new DOMParser().parseFromString(html, 'text/html').getElementById('hud');
    hud.hidden = false;
    document.body.append(hud);
  }
  let posts = 0, at = step;
  const real = fetch;
  window.fetch = (url, o) => {
    const path = new URL(url, location.href).pathname;
    if (!path.startsWith('/api/quests')) return real(url, o);
    if (o?.method === 'POST') {
      posts++;
      if (window.game.delay && !o.delayed) { posts--; return new Promise((r) => setTimeout(r, window.game.delay)).then(() => window.fetch(url, { ...o, delayed: true })); }
      const from = at;
      if (moves && window.game.moves) at = Math.min(Q.steps.length, at + 1);
      return Promise.resolve(Response.json({ id: Q.id, step: at, done: at >= Q.steps.length, ...(at !== from ? { passed: from } : {}) }));
    }
    return Promise.resolve(Response.json({ quests: [{ id: Q.id, step: at, done: false }] }));
  };
  const me = new Avatar({ ...DEFAULT_LOOK, name: '', topColor: '#c8102e' });
  me.setVisible(true);
  if (me.tag) me.tag.visible = false;
  scene.add(me.root);
  const player = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), riding: false, driving: null, swimming: false };
  const cam = new THREE.PerspectiveCamera(portrait ? 60 : 50, w / h, 0.05, 300);
  const keys = new Set();
  let tc = null, state = 'play', toggles = 0, crouches = 0, turned = 0;
  const game = (window.game = { held: { active: null }, knock: false, moves: true, keys, look: { yaw: 0, pitch: 0 }, played: [], chat: false, feedback: false, voice: false, delay: 0 });
  const tracker = new QuestTracker();
  // main.js's own source for its part, run with stand-in systems (fx): the Quests ctx's release and interrupts, focused(),
  // the look listeners and the whole key block (the chat key, held objects, the E dispatcher, dismiss, the play keys and
  // keyup/blur). An identifier fx has resolves to it; anything else must be a real global, so a name main.js adds
  // there fails here until it has a stand-in.
  const MAIN = await fetch('src/main.js').then((r) => r.text());
  const cut = (from, to) => {
    const a = MAIN.indexOf(from), b = a < 0 ? -1 : MAIN.indexOf(to, a + from.length);
    if (a < 0 || b < 0) throw new Error('main.js no longer has ' + JSON.stringify(from) + ' .. ' + JSON.stringify(to));
    return MAIN.slice(a, b);
  };
  const ctxOf = (key) => MAIN.match(new RegExp('new Quests\\(\\{[^\\n]*?\\b' + key + ': (\\([^)]*\\) => (?:\\{[^}]*\\}|[^\\n]*?))(?=, [a-z]+:| \\}, interiors)'))?.[1];
  const [{ PressHold }, { opensChat, chatText }, { norm }] = await Promise.all([import('../src/core/interact.js'), import('../src/core/chatkey.js'), import('../src/core/bindings.js')]);
  const off = () => false, none = () => {};
  const fx = {
    K, PressHold, opensChat, chatText, norm, keys, canvas: out, settings: { lookSens: 1, fun: false, fps: 0 }, VIEWS: [], cam: { view: 0, shoulder: 1 },
    get state() { return state; }, get target() { return target; }, get quests() { return quests; },
    get touch() { return tc; }, get held() { return heldFx; }, get knockcam() { return { active: game.knock }; },
    set jumpPressed(v) {}, get jumpPressed() { return false; }, set crouchPressed(v) { if (v) crouches++; }, get crouchPressed() { return false; },
    engaged: new Proxy({}, { get: (t, k) => (k === 'feedback' ? () => game.feedback : off) }), mp: { chat: { get isOpen() { return game.chat; } }, openChat: () => (game.chat = true) }, phone: { app: null, screen: 'home' },
    busStops: { open: false, act: off, prompt: null }, posters: { viewing: null }, lobbies: { open: false }, fishing: { busy: false, equipped: false, state: null, board: { open: false }, refuseJump: none },
    study: { active: false }, quick: { free: false, relock: none }, turnCamera: () => { turned++; game.look.yaw += 0.01; },
    notices: { onKey: off }, dismiss: off, dismissedAt: () => 0, tips: { dismiss: off }, openGuide: none, openPhone: () => game.played.push('phone'),
    P: player, drive: { press: () => toggles++, swap: none, ride: none, horn: none }, vehicleFirst: off, bikeDist: () => 99, toggleBike: () => toggles++,
    interiors: { act: off }, shops: { act: off }, farming: { act: off, plantSeed: none }, seats: { sitting: false }, clubs: { busy: false, table: null }, clubGear: { active: false }, fight: { active: false },
    garage: { down: none, up: none }, rig: { indoors: false }, toast: none, meets: { locked: false }, setOption: none, nextView: none, raceMode: { set: off }, voice: { press: () => (game.voice = true), release: () => (game.voice = false) },
    openMap: none, minimap: {}, store: { set: none }, devPanel: {}, trav: { unstuck: none }, flashlight: { lights: off, toggle: none }, carry: { toggle: none }, toggleReady: off, setState: none,
    lockPointer: none, physics: { segmentBlocked: () => 1 }, partyHud: { onKey: off },
  };
  const heldFx = { get active() { return game.held.active; }, free: true, objs: new Map(), keydown: off, open: off, close: none };
  const run = (src) => new Function('fx', 'with (fx) { return (() => {\n' + src + '\n})(); }')(new Proxy(fx, { has: (t, k) => k in t }));
  const expr = (src) => run('return ' + src + ';');
  const release = ctxOf('release'), interrupts = ctxOf('interrupts'), sees = ctxOf('sees'), busy = ctxOf('busy');
  if (!release || !interrupts || !sees || !busy) throw new Error('main.js\'s Quests ctx has no release, interrupts, sees or busy');
  let quests = null;
  quests = new Quests({
    scene, camera: cam, player, toast() {}, tips: window.talkTips, tracker, job: () => null, inside: () => false, state: () => state,
    hud: document.getElementById('hud'), touch: TOUCH, look: () => ({ ...DEFAULT_LOOK, topColor: '#c8102e' }), lock() {},
    release: expr(release), interrupts: expr(interrupts), sees: expr(sees), busy: expr(busy),
  }, { riders: [] });
  fx.focused = expr(cut('const focused = () => ', ';\n').slice('const focused = '.length));
  const focused = fx.focused;
  quests.set(step);
  const [cast, giver] = quests.npcs['nest-door'];

  const ahead = 1.9, face = spot.face;
  player.pos.set(spot.x + Math.sin(face) * ahead, 0, spot.z + Math.cos(face) * ahead);
  me.root.position.copy(player.pos);
  me.root.rotation.set(0, face + Math.PI, 0);
  const fwd = new THREE.Vector3(-Math.sin(face), 0, -Math.cos(face));
  const back = portrait ? 5.2 : 4.4, up = portrait ? 2.6 : 2.1;
  const follow = () => {
    const f = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), game.look.yaw);
    cam.position.copy(player.pos).addScaledVector(f, -back).setY(up + game.look.pitch);
    cam.lookAt(player.pos.x + f.x * 2, 1.4, player.pos.z + f.z * 2);
  };
  const rig = () => {
    follow();
    const focus = quests.focus;
    if (focus) {
      const e = ease(focus.k), qq = cam.quaternion.clone();
      cam.position.lerp(focus.eye, e);
      cam.lookAt(focus.at);
      cam.quaternion.copy(qq.slerp(cam.quaternion, e));
    }
    cam.updateMatrixWorld(true);
  };
  rig();
  const rest = { pos: cam.position.clone(), quat: cam.quaternion.clone() };
  const restored = () => cam.position.distanceTo(rest.pos) < 1e-4 && cam.quaternion.angleTo(rest.quat) < 1e-4;
  let target = null;
  const tick = (n) => {
    for (let i = 0; i < n; i++) {
      me.animate(DT, 'idle', 0, { vel: new THREE.Vector3(), vy: 0 });
      quests.update(DT);
      target = state === 'play' && !focused() ? quests.target(K.hint('interact')) : null;
      document.body.classList.toggle('focus-view', focused());
      rig();
    }
    scene.updateMatrixWorld(true);
  };

  // main.js's listeners, registered after Quests as main.js registers them: drag and mouse look, then every key handler.
  run(cut('canvas.addEventListener(\'click\'', 'function droneInput('));
  run(cut('const isTyping = (e) =>', 'function right(h)'));
  addEventListener('keydown', (e) => { if (!isTyping(e)) game.played.push(e.code); });
  const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);
  tick(2);
  quests.out.bodies.people.frustumCulled = false;
  await warmUp(renderer, scene, cam, { shadows: false, materials: quests.materials });
  renderer.render(scene, cam);
  const warmed = renderer.info.programs.length;
  tick(30);
  if (!target) throw new Error('no giver target at nest-door');
  stage.append(out);
  if (TOUCH) {
    document.documentElement.classList.add('touch');
    document.body.classList.add('touch');
    const { TouchControls } = await import('../src/ui/touch.js');
    const none = () => false;
    tc = new TouchControls({
      state: () => state, fight: { active: false, toggle() {}, swing() {} }, fishing: { equipped: false, touchRod() {} }, sports: { ready: none, press() {}, release() {} }, fun: none, driving: none, bikeCallable: () => true, chatty: () => true, sound: { start() {} },
      clubGear: { active: false, ads: false, list: [], weapon: { name: 'Paint' }, releaseFire() {}, select() {} }, look() { game.look.yaw += 0.1; }, openMap() {}, phoneOut: none, putAway() {},
    });
    addEventListener('keydown', (e) => { if (e.touch && K.is(e, 'crouch')) game.crouchTaps = (game.crouchTaps || 0) + 1; });
  }
  const rect = (sel, face) => {
    const el = document.querySelector(sel);
    if (!el || el.hidden || !el.getClientRects().length) return null;
    const r = el.getBoundingClientRect(), f = face && el.querySelector('.face')?.getBoundingClientRect(), w = face && el.querySelector('.talk-who')?.getBoundingClientRect();
    return { left: r.left, right: r.right, top: Math.min(r.top, f?.top ?? r.top, w?.top ?? r.top), bottom: r.bottom };
  };
  const heads = () => [[giver, 1.6], [player.pos, 1.5]].map(([p, y]) => {
    const v = new THREE.Vector3(p.x, (p.y ?? 0) + y, p.z).project(cam);
    return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
  });
  const view = () => {
    const panel = document.querySelector('.talk-panel'), t = quests.talk;
    return {
      active: t.active, guarded: t.guarded, line: t.active ? t.i : null, of: t.active ? t.lines.length : null, text: t.active ? panel.querySelector('.talk-who').textContent + ': ' + panel.querySelector('.talk-line').textContent : null,
      said: giver.bubble && performance.now() < giver.until ? giver.bubble : null, reason: quests.ended ?? null, restored: restored(), focus: !!quests.focus,
      step: quests.step, posts, tracker: tracker.el && !tracker.el.hidden ? tracker.el.innerText.replace(/\s+/g, ' ').trim() : document.getElementById('tracker')?.hidden === false ? document.getElementById('tracker').innerText.replace(/\s+/g, ' ').trim() : null,
      skip: document.querySelector('.talk-skip') ? getComputedStyle(document.querySelector('.talk-skip')).visibility : null, hud: getComputedStyle(document.getElementById('minimap')).visibility,
      keys: [...keys], played: game.played.slice(-4), toggles, crouches, turned, yaw: game.look.yaw, voice: game.voice, chat: game.chat,
      panel: rect('.talk-panel', true), trackerBox: rect('#tracker'), heads: heads(), target: !!target,
    };
  };
  const press = async () => {
    target.act();
    for (let i = 0; i < 50 && !quests.talking; i++) await new Promise((r) => setTimeout(r, 10));
  };

  if (arg === 'live') {
    let last = performance.now();
    const loop = (now) => {
      tick(Math.max(1, Math.min(4, Math.round((now - last) / 16.7))));
      last = now;
      const p = document.getElementById('prompt'), html = target ? stackPrompt(target.prompt) : '';
      if (p.dataset.html !== html) {
        p.dataset.html = html;
        p.innerHTML = html;
        p.hidden = !html;
      }
      tc?.update();
      if (!window.talk.still) renderer.render(scene, cam);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    window.talk = {
      quests, view, rest: () => { rest.pos.copy(cam.position); rest.quat.copy(cam.quaternion); },
      setState: (s) => { state = s; }, step: (n) => { at = n; quests.set(n); }, walk: (m) => { player.pos.addScaledVector(fwd, -m); }, reset: () => { quests.ended = null; game.played.length = 0; toggles = crouches = 0; game.crouchTaps = 0; },
    };
  } else {
    await press();
    if (!quests.talking) throw new Error('the conversation did not start');
    tick(40);
    if (arg === 'me') quests.talk.next();
    if (arg === 'deliver') { quests.talk.next(); quests.talk.next(); }
    if (arg === 'skip') quests.talk.skip();
    if (arg === 'after') { while (quests.talking) { quests.talk.hold = 0; quests.talk.next(); } }
    tick(10);
  }
  tick(1);
  renderer.render(scene, cam);
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('the talk compiled ' + compiled + ' programs the warm-up missed');
  quests.out.hud(true);
  tc?.update();
  await frames(3);
  const v = view();
  return { text: v.text, line: v.line, of: v.of, step: v.step, posts: v.posts, tracker: v.tracker, skip: v.skip, said: v.said, active: v.active, reason: v.reason, restored: v.restored, compiled };
}
