// Courier handoffs (activities/courier/courierfolk.js, courierbag.js): courier=<sender|recipient|arrive|bag>[&touch=1].
// The real Courier on a stand-in lawn at the stop's handoff spot, with a stand-in job from Blue Chip Cafe to Totem Park:
// sender: the job taken, the sender waiting with the bag and the player beside them, the handoff prompt and the name tag;
// recipient: the order picked up, the player carrying the bag to the recipient, the prompt, tag and the line said on a
// press; arrive: the same end of the leg reached the way a player reaches it, the job taken far from the sender and
// picked up there, then walked to the recipient (no target: the shot shows what is there, and stats say so); bag: the player and another player (through the 'cbag' message) walking with the bag, from the front and side.
// The page carries the real prompt line (the touch action pill under touch). Materials are warmed first (Courier
// .materials, the avatars'), and the shot fails if a frame afterwards compiles a program. stats: the prompt, the handoff
// target's name, the line said and compiled (0). &quest=1 adds the quest tracker on Homecoming's Courier step (the real
// Quests and QuestTracker following this job), with the tracker's text in stats.
// The walk-up order and receipt (courier.js, couriertalk.js) in Courier's panel, on a quoted stand-in board:
// offer: the first walk-up (E on the sender at Blue Chip Cafe, the line and View order; &cut=1 has the pay limit cut its quote); repeat: a device that has seen a
// delivery through (the terms at once); requote: Take & collect answered with a lower quote (the new terms, Pay updated);
// receipt: a Silver drop with part of the pay pending and no open offer left; next: a Gold drop with the nearest open
// offer to take next. &tier=mid|far makes that offer an Across campus or Far route from Blue Chip Cafe. stats add the panel's line and buttons.
import * as THREE from 'three';

const DT = 1 / 60;

export async function courierShot(arg = 'sender', SIZE, stage, frames) {
  const MODES = ['sender', 'recipient', 'arrive', 'bag', 'offer', 'repeat', 'requote', 'receipt', 'next'];
  if (!MODES.includes(arg)) throw new Error('courier=<' + MODES.join('|') + '>');
  const walk = ['offer', 'repeat', 'requote'].includes(arg), receipt = arg === 'receipt' || arg === 'next';
  const [{ Courier }, { handOf, distOf, parOf }, { Avatar }, { DEFAULT_LOOK }, { warmUp }, { stackPrompt }, { TOUCH }, { QuestTracker }, { courierPay, courierFare, COURIER, COURIER_SPEED }] = await Promise.all([
    import('../src/activities/courier/courier.js'), import('../src/activities/courier/courierdata.js'), import('../src/player/avatar.js'), import('../src/player/look.js'),
    import('../src/core/perf.js'), import('../src/core/interact.js'), import('../src/core/quality.js'), import('../src/ui/tracker.js'), import('../src/economy/prices.js'),
  ]);
  const w = innerWidth * devicePixelRatio, h = innerHeight * devicePixelRatio;
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h });
  Object.assign(out.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh' });
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fbcd8');
  const sun = new THREE.DirectionalLight('#fff4e2', 1.6);
  const spot = handOf(arg === 'sender' || walk ? 'bluechip' : 'totem');
  sun.position.set(spot.x - 6, 12, spot.z + 8);
  sun.target.position.set(spot.x, 0, spot.z);
  scene.add(new THREE.HemisphereLight('#cfdcec', '#4a5a3a', 1.1), sun, sun.target);
  const lawn = new THREE.Mesh(new THREE.BoxGeometry(30, 0.1, 30).translate(0, -0.05, 0), new THREE.MeshStandardMaterial({ color: '#8d8a82', roughness: 1 }));
  lawn.position.set(spot.x, 0, spot.z);
  scene.add(lawn);

  if (!document.getElementById('hud')) {
    const html = await fetch('index.html').then((r) => r.text());
    const hud = new DOMParser().parseFromString(html, 'text/html').getElementById('hud');
    hud.hidden = false;
    document.body.append(hud);
  }
  const handlers = {}, net = { on: (k, fn) => (handlers[k] = fn), send() {} };
  const me = new Avatar({ ...DEFAULT_LOOK, name: '', topColor: '#c8102e' });
  const peer = new Avatar({ ...DEFAULT_LOOK, name: 'Peer', topColor: '#1f8a8a', hair: 'long' });
  for (const av of [me, peer]) {
    av.setVisible(true);
    scene.add(av.root);
  }
  me.tag.visible = false;
  const player = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), riding: false, driving: null, swimming: false };
  const cam = new THREE.PerspectiveCamera(42, w / h, 0.05, 300);
  const noop = () => {};
  const tracker = new QuestTracker(), params = new URLSearchParams(location.search);
  const courier = new Courier({
    player, tracker, marks: { list: [], track: noop, remove: noop }, toast: noop, tips: { show: noop }, sync: noop, mark: noop,
    scene, camera: cam, avatar: me, net, players: { entries: new Map([['peer', { avatar: peer }]]) }, stowed: () => false, play: () => true,
    hud: document.getElementById('hud'), touch: TOUCH, lock: noop, busy: () => false,
  });
  let quests = null;
  if (params.has('quest')) {
    const { Quests } = await import('../src/activities/quests/quests.js');
    window.fetch = ((real) => (url, o) => (new URL(url, location.href).pathname.startsWith('/api/quests') ? Promise.resolve(new Response('{"quests":[]}', { headers: { 'Content-Type': 'application/json' } })) : real(url, o)))(window.fetch);
    quests = new Quests({ scene, camera: cam, player, toast: noop, tips: { show: noop }, tracker, job: () => courier.job, inside: () => false, state: () => 'play' }, { riders: [] });
    quests.set(2);
  }
  const dist = distOf('bluechip', 'totem'), par = parOf('mid', dist), took = Date.now() - 210e3;
  const picked = arg === 'recipient' || arg === 'bag' || receipt ? Date.now() - (params.has('late') ? par + 20e3 : 45e3) : null;
  courier.job = { id: '1996304.mid.0', tier: 'mid', from: 'bluechip', to: 'totem', dist, pay: courierPay('mid', dist), par, state: picked ? 'picked' : 'taken', took, picked };
  const [{ medalsOf }, { store }, { DONE }] = await Promise.all([import('../src/activities/courier/courierdata.js'), import('../src/core/store.js'), import('../src/activities/courier/courier.js')]);
  const quoteOf = (tier, from, to) => {
    const on = courierFare(tier, distOf(from, to)), p = parOf(tier, distOf(from, to));
    return { on, silver: Math.round(on * (1 + COURIER_SPEED.silver)), gold: Math.round(on * (1 + COURIER_SPEED.gold)), late: Math.round(on * COURIER.late), tip: Math.floor(on * COURIER.tip), ...medalsOf(p) };
  };
  const offer = (id, from, to, tier = 'near') => ({ id, tier, from, to, dist: distOf(from, to), pay: courierPay(tier, distOf(from, to)), par: parOf(tier, distOf(from, to)), quote: quoteOf(tier, from, to) });
  const first = { mid: ['1996304.mid.1', 'bluechip', 'moa', 'mid'], far: ['1996304.far.0', 'bluechip', 'wesbrook', 'far'] }[params.get('tier')] || ['1996304.near.0', 'bluechip', 'gage'];
  const rows = arg === 'receipt' ? [] : [offer(...first), offer('1996304.near.1', 'noodle', 'fountain')];
  if (walk) {
    courier.job = null;
    courier.data = { board: rows, job: null, today: 0, cool: {}, next: Date.now() + 600e3 };
    if (arg === 'offer') store.del(DONE);
    else store.set(DONE, 1);
    if (params.has('cut')) rows[0].quote = { ...rows[0].quote, on: 150, silver: 150, gold: 150, late: 75, tip: 0, full: rows[0].quote.on, wait: 300e3 };
    if (arg === 'requote') {
      window.fetch = ((real) => (url, o) => (new URL(url, location.href).pathname.startsWith('/api/courier') && o?.method === 'POST'
        ? Promise.resolve(new Response(JSON.stringify({ error: 'requote', quote: { ...rows[0].quote, on: rows[0].quote.on - 40, silver: rows[0].quote.silver - 50, gold: rows[0].quote.gold - 60, late: rows[0].quote.late - 20 } }), { status: 409, headers: { 'Content-Type': 'application/json' } }))
        : real(url, o)))(window.fetch);
    }
  }
  if (params.has('pin')) tracker.show('track', { name: courier.next.name, icon: 'target', value: '125 m', dir: -0.4 });

  let heading = 0, walking = false;
  if (arg === 'bag') {
    handlers.cbag(1, 'peer');
    const x = spot.x + 8, z = spot.z;
    player.pos.set(x - 0.9, 0, z);
    peer.root.position.set(x + 0.9, 0, z + 0.4);
    walking = true;
    cam.position.set(x - 2.4, 1.45, z + 3.6);
    cam.lookAt(x, 0.9, z);
  } else {
    const ahead = 1.7;
    player.pos.set(spot.x + Math.sin(spot.heading) * ahead, 0, spot.z + Math.cos(spot.heading) * ahead);
    heading = spot.heading + Math.PI;
    peer.root.position.set(spot.x, -50, spot.z);
    const side = new THREE.Vector3(Math.cos(spot.heading), 0, -Math.sin(spot.heading));
    const mid = new THREE.Vector3(spot.x, 0, spot.z).lerp(player.pos, 0.5);
    cam.position.copy(mid).addScaledVector(side, -2.6).add(new THREE.Vector3(Math.sin(spot.heading) * 2.2, 1.7, Math.cos(spot.heading) * 2.2));
    if (w < h) cam.position.lerp(mid, -0.9).setY(2.2);
    cam.lookAt(mid.x, 1.05, mid.z);
  }
  me.root.position.copy(player.pos);
  me.root.rotation.set(0, heading, 0);
  peer.root.rotation.set(0, 0, 0);
  cam.updateMatrixWorld(true);

  const step = (n) => {
    for (let i = 0; i < n; i++) {
      for (const av of [me, peer]) av.animate(DT, walking ? 'walk' : 'idle', walking ? 1.4 : 0, { vel: new THREE.Vector3(0, 0, walking ? 1.4 : 0), vy: 0 });
      courier.update(DT);
      quests?.update(DT);
    }
    scene.updateMatrixWorld(true);
  };
  let threw = null;
  if (arg === 'arrive') {
    const at = player.pos.clone(), s = handOf('bluechip');
    player.pos.set(s.x + 1.2, 0, s.z);
    step(4);
    courier.job = { ...courier.job, state: 'picked', picked: Date.now() };
    try { step(2); } catch (e) { threw = e.message; }
    player.pos.copy(at);
  }
  step(2);
  courier.folk.cast.bodies.people.frustumCulled = false;
  await warmUp(renderer, scene, cam, { shadows: false, materials: [...courier.materials, ...(quests?.materials || [])] });
  renderer.render(scene, cam);
  const warmed = renderer.info.programs.length;
  step(arg === 'bag' ? 38 : 30);
  const t = walk || receipt ? null : courier.target('<kbd>E</kbd>');
  if (!walk && !receipt && arg !== 'bag' && arg !== 'arrive' && !t) throw new Error('no handoff target beside the ' + arg);
  if (walk) {
    const w = courier.target('<kbd>E</kbd>');
    if (!w) throw new Error('no walk-up sender beside the player');
    w.act();
    if (arg === 'requote') {
      courier.talk.guard = 0;
      courier.talk.press('interact');
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  if (receipt) {
    const j = courier.job;
    courier.job = null;
    courier.data = { board: rows, job: null, today: 1, cool: {}, next: Date.now() + 600e3 };
    const d = arg === 'next' ? { pay: 549, paid: 549, pending: 0, tip: 0, medal: 'gold', late: false } : { pay: 458, paid: 200, pending: 258, tip: 0, medal: 'silver', late: false };
    courier.showReceipt(d, j, courier.folk.recipient, arg === 'next' ? 38e3 : 52e3);
  }
  let said = null;
  if (t && (arg === 'recipient' || arg === 'arrive')) {
    courier.folk.say(t.key, 'Is that my order?');
    said = t.key.bubble;
  }
  step(1);
  renderer.render(scene, cam);
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('the handoff compiled ' + compiled + ' programs the warm-up missed');
  stage.append(out);
  courier.folk.cast.hud(true);
  if (t) {
    const p = document.getElementById('prompt');
    p.innerHTML = stackPrompt(t.prompt);
    p.hidden = false;
  }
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
  courier.folk.cast.hud(true);
  await frames(3);
  courier.folk.cast.hud(true);
  await frames(2);
  const tk = document.getElementById('tracker');
  const panel = courier.talk?.active ? { line: courier.talk.view.line, body: document.querySelector('.ctalk .ct-body')?.innerText.replace(/\s+/g, ' ').trim(), buttons: [...document.querySelectorAll('.ctalk .talk-btn')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()) } : null;
  return { panel, tracker: !tk.hidden ? tk.innerText.replace(/\s+/g, ' ').trim() : null, prompt: t?.prompt ?? null, person: t?.key.name ?? null, said, threw, bag: courier.bag.self.visible, peerBag: !!courier.bag.remote.get('peer')?.visible, compiled };
}
