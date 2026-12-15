// PROTOTYPE captures (AGA-581): the Thunderbird's conversation today and with the speaker-framed camera
// (activities/quests/talkfocus.js). talk=<now-meet|now-deliver|meet|me|deliver|skip|move|live>[&touch=1].
// now-*: today's talk, the game's follow camera behind the player and the step's one line in the giver's bubble.
// meet: the prototype's first line (the Thunderbird speaking); me: its second (the player speaking: the panel's face and
// name switch); deliver: the Courier instructions (the deliver step's last line). The panel replaces the bubble. skip:
// Skip pressed on the deliver step's first line, fast-forwarded to its last (stats: step and quest posts unchanged). move: a move input mid-line,
// snapped back. live: the conversation started and left to real input (tools/talk-input.mjs drives it through
// window.talk), with live touch controls and the tips surface. &panel=fill|none|subtle picks the panel treatment and
// &layout=inline|portrait the panel layout, &scene=light|dark the scenery (default: the plain mid scene), for side-by-side comparisons. Both end shots must show the follow camera exactly as before the talk (stats: restored, reason).
import * as THREE from 'three';

const DT = 1 / 60;
const MODES = ['now-meet', 'now-deliver', 'meet', 'me', 'deliver', 'skip', 'move', 'live'];

export async function talkShot(arg = 'meet', SIZE, stage, frames) {
  if (!MODES.includes(arg)) throw new Error('talk=<' + MODES.join('|') + '>');
  const [{ Quests }, { QUEST }, { SPOTS }, { Avatar }, { DEFAULT_LOOK }, { warmUp }, { stackPrompt }, { TOUCH }, { TalkFocus, TALK_CSS }, { TALKS }] = await Promise.all([
    import('../src/activities/quests/quests.js'), import('../src/activities/quests/questdata.js'), import('../src/activities/quests/spots.js'), import('../src/player/avatar.js'),
    import('../src/player/look.js'), import('../src/core/perf.js'), import('../src/core/interact.js'), import('../src/core/quality.js'),
    import('../src/activities/quests/talkfocus.js'), import('../src/activities/quests/talkdata.js'),
  ]);
  const Q = QUEST.homecoming, step = arg.endsWith('deliver') || arg === 'skip' || new URLSearchParams(location.search).get('step') === 'deliver' ? 2 : 0;
  const qs = new URLSearchParams(location.search), look = qs.get('scene'), style = qs.get('panel') || 'fill', layout = qs.get('layout') || 'inline';
  const SCENES = { light: { sky: '#e8eef4', floor: '#d9d5cc', hemi: 1.35, sun: 1.9 }, dark: { sky: '#0f1b2c', floor: '#2b2e33', hemi: 0.45, sun: 0.55 } };
  const sc = SCENES[look] || { sky: '#9fbcd8', floor: '#8d8a82', hemi: 1.1, sun: 1.6 };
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
  document.head.append(Object.assign(document.createElement('style'), { textContent: TALK_CSS }));
  const real = fetch;
  let posts = 0;
  window.fetch = (url, o) => {
    const path = new URL(url, location.href).pathname;
    if (path.startsWith('/api/quests') && o?.method === 'POST') posts++;
    if (path.startsWith('/api/quests')) return Promise.resolve(new Response(JSON.stringify(o?.method === 'POST' ? { id: Q.id, step, done: false } : { quests: [{ id: Q.id, step, done: false }] }), { headers: { 'Content-Type': 'application/json' } }));
    return real(url, o);
  };
  const me = new Avatar({ ...DEFAULT_LOOK, name: '', topColor: '#c8102e' });
  me.setVisible(true);
  if (me.tag) me.tag.visible = false;
  scene.add(me.root);
  const player = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), riding: false, driving: null, swimming: false };
  const cam = new THREE.PerspectiveCamera(portrait ? 60 : 50, w / h, 0.05, 300);
  const { QuestTracker } = await import('../src/ui/tracker.js');
  const quests = new Quests({ scene, camera: cam, player, toast() {}, tips: { show() {} }, tracker: new QuestTracker(), job: () => null, inside: () => false, state: () => 'play' }, { riders: [] });
  quests.set(step);

  const ahead = 1.9, face = spot.face;
  player.pos.set(spot.x + Math.sin(face) * ahead, 0, spot.z + Math.cos(face) * ahead);
  me.root.position.copy(player.pos);
  me.root.rotation.set(0, face + Math.PI, 0);
  const fwd = new THREE.Vector3(-Math.sin(face), 0, -Math.cos(face));
  const back = portrait ? 5.2 : 4.4, up = portrait ? 2.6 : 2.1;
  cam.position.copy(player.pos).addScaledVector(fwd, -back).setY(up);
  cam.lookAt(player.pos.x + fwd.x * 2, 1.4, player.pos.z + fwd.z * 2);
  cam.updateMatrixWorld(true);
  const follow = { pos: cam.position.clone(), quat: cam.quaternion.clone() };

  const tick = (n, focus) => {
    for (let i = 0; i < n; i++) {
      me.animate(DT, 'idle', 0, { vel: new THREE.Vector3(), vy: 0 });
      quests.update(DT);
      focus?.update(DT);
    }
    scene.updateMatrixWorld(true);
  };
  tick(2);
  quests.out.bodies.people.frustumCulled = false;
  await warmUp(renderer, scene, cam, { shadows: false, materials: quests.materials });
  renderer.render(scene, cam);
  const warmed = renderer.info.programs.length;
  tick(30);
  const t = quests.target('<kbd>E</kbd>');
  if (!t) throw new Error('no giver target at nest-door');
  const [cast, giver] = quests.npcs['nest-door'];
  const hud = document.getElementById('hud');
  let tc = null;
  if (TOUCH) {
    document.documentElement.classList.add('touch');
    document.body.classList.add('touch');
    const { TouchControls } = await import('../src/ui/touch.js');
    const none = () => false;
    tc = new TouchControls({
      state: () => 'play', fight: { active: false, toggle() {}, swing() {} }, fishing: { equipped: false, touchRod() {} }, sports: { ready: none, press() {}, release() {} }, fun: none, driving: none, bikeCallable: () => true, chatty: () => true, sound: { start() {} },
      clubGear: { active: false, ads: false, list: [], weapon: { name: 'Paint' }, releaseFire() {}, select() {} }, look() {}, openMap() {}, phoneOut: none, putAway() {},
    });
  }
  if (!document.getElementById('tip-stack')) document.body.append(Object.assign(document.createElement('div'), { id: 'tip-stack' }));
  const { Tips } = await import('../src/ui/tips.js');
  const tips = new Tips(() => {});
  let focus = null, ended = null, prompt = t.prompt;
  if (arg.startsWith('now-')) {
    cast.talk(giver);
  } else {
    focus = new TalkFocus({ camera: cam, host: hud, touch: TOUCH, style, layout, portrait: () => portrait, hush: (n) => cast.say(n, '', 0), release: () => tc?.reset(), speakers: { giver: { name: Q.giver.name, look: Q.giver.look }, me: { name: 'You', look: { ...DEFAULT_LOOK, topColor: '#c8102e' } } } });
    const lines = TALKS[Q.steps[step].id];
    focus.start(giver, player.pos, lines, (reason) => (ended = reason));
    tick(40, focus);
    const ahead = { me: 1, deliver: 2, move: 1 }[arg] || 0;
    for (let i = 0; i < ahead; i++) focus.next();
    tick(10, focus);
    prompt = null;
    if (arg === 'live') {
      const view = () => ({ active: focus.active, guarded: focus.guarded, line: focus.i, said: giver.bubble || null, reason: ended, locks: focus.locks, restored: cam.position.distanceTo(follow.pos) < 1e-4 && cam.quaternion.angleTo(follow.quat) < 1e-4, hud: getComputedStyle(document.getElementById('minimap')).visibility, tip: tips.active, tipShown: !!tips.el && getComputedStyle(document.getElementById('tip-stack')).visibility === 'visible' });
      window.talk = { focus, tips, view, quest: () => ({ step: quests.step, posts, tracker: document.getElementById('tracker').hidden ? null : document.getElementById('tracker').innerText.replace(/\s+/g, ' ').trim() }), tick: (n) => (tick(n, focus), renderer.render(scene, cam)), restart: () => (ended = null, focus.start(giver, player.pos, lines, (r) => (ended = r))) };
    }
    if (arg === 'skip') {
      focus.skip();
      tick(10, focus);
    } else if (arg === 'move') {
      focus.interrupt('move');
      tick(1, focus);
    }
  }
  tick(1);
  renderer.render(scene, cam);
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('the talk compiled ' + compiled + ' programs the warm-up missed');
  stage.append(out);
  quests.out.hud(true);
  const p = document.getElementById('prompt');
  const showPrompt = prompt && !focus;
  p.innerHTML = showPrompt ? stackPrompt(prompt) : '';
  p.hidden = !showPrompt && !(focus && !focus.active);
  if (focus && !focus.active) p.innerHTML = stackPrompt(t.prompt);
  tc?.update();
  await frames(3);
  const restored = cam.position.distanceTo(follow.pos) < 1e-4 && cam.quaternion.angleTo(follow.quat) < 1e-4;
  const panel = document.querySelector('.talk-panel');
  return { bubble: giver.bubble || null, panel: focus?.active ? panel.querySelector('.talk-who').textContent + ': ' + panel.querySelector('.talk-line').textContent : null, mapKey: getComputedStyle(document.getElementById('map-key')).visibility, active: !!focus?.active, locks: focus?.locks ?? null, reason: ended, restored: focus ? restored : null, line: focus?.i ?? null, step: quests.step, posts, skip: document.querySelector('.talk-skip')?.classList.contains('gone') ? 'hidden' : 'shown', compiled };
}
