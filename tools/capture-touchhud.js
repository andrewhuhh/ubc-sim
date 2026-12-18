// The touch play HUD as the game lays it out (touch.css, ui/touch.js): the real #hud from index.html, TouchControls,
// the minimap (ui/map.js Minimap over the baked map, data/map/ubc) with the wallet as its bottom edge, the quest tracker,
// the Notebook dock, a notice with answers (ui/notices.js friendNote), the party card, chat lines and the prompt, over
// a third-person view of Orchard Commons on its stand-in site (tools/capture-orchard.js) with the real avatar from
// behind. No world build, campus data, terrain or tiles. tools/touchhud-test.mjs drives it with real touch sequences.
// arg: idle | busy | timed | ride | room (busy: a party, a tracked waypoint, chat lines, Talk to Kenji and a friend request;
// timed: busy with a Courier clock instead of the waypoint; ride: busy on your own bike with lights and a home, so Bike, Lights and
// Home show at once; room: busy in your own room, Bike and Decorate). Phone insets are emulated (portrait: 40 top, 24 bottom;
// landscape: 40 left, 20 bottom).
import * as THREE from 'three';

const frames = (n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step(); });
const SCENE = { x: -600, z: -580, yaw: 0.35 };

/** The view behind the HUD; returns where the player's body lands on screen. */
async function paintScene(canvas, w, h, dpr) {
  const [{ ORCHARD, groundOn }, { planOrchard, addOrchard, frameOf }, { Avatar }, { DEFAULT_LOOK }] = await Promise.all([
    import('./capture-orchard.js'), import('../src/landmarks/orchard.js'), import('../src/player/avatar.js'), import('../src/player/look.js')]);
  const recs = Object.fromEntries(Object.entries(ORCHARD).map(([k, r]) => [k, structuredClone(r)]));
  const o = frameOf(recs.bartlett.p), ground = groundOn(o);
  const scene = new THREE.Scene(), group = new THREE.Group();
  scene.add(group);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  const at = ([u, v, hh]) => { const [x, z] = o.W(u, v); return new THREE.Vector3(x, ground(x, z) + hh, z); };
  addOrchard(planOrchard(recs, ground, (b) => b.y), { group, M: (color, opt = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opt }) }).setGlow(0);
  const site = new THREE.PlaneGeometry(420, 420, 84, 84).rotateX(-Math.PI / 2), pos = site.attributes.position;
  for (let i = 0; i < pos.count; i++) { const [x, z] = o.W(pos.getX(i) + 15, pos.getZ(i) - 5); pos.setXYZ(i, x, ground(x, z) - 0.03, z); }
  site.computeVertexNormals();
  scene.add(new THREE.Mesh(site, new THREE.MeshStandardMaterial({ color: '#7d9a5e', roughness: 0.95 })));
  const eye0 = at([30, 128, 0]), dir = at([28, 10, 0]).sub(eye0).setY(0).normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(4, 160).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#b9b3a6', roughness: 1 }));
  path.position.copy(eye0.clone().add(dir.clone().multiplyScalar(70)));
  path.position.y = ground(path.position.x, path.position.z) + 0.02;
  path.rotation.y = Math.atan2(dir.x, dir.z);
  scene.add(path);
  const place = (av, along, across, face) => {
    const p = eye0.clone().add(dir.clone().multiplyScalar(along)).add(side.clone().multiplyScalar(across));
    av.root.position.set(p.x, ground(p.x, p.z), p.z);
    av.root.rotation.y = face;
    for (let t = 0; t < 1.5; t += 1 / 60) av.animate(1 / 60, 'ground', 0, { vel: new THREE.Vector3(), vy: 0 });
    scene.add(av.root);
  };
  const me = new Avatar({ ...DEFAULT_LOOK, name: 'Me' });
  me.tag.visible = false;
  place(me, 6, 0, Math.atan2(dir.x, dir.z));
  place(new Avatar({ ...DEFAULT_LOOK, name: 'Kenji', topColor: '#2e7d4f', skin: '#8d5a3b', hairColor: '#1b1410' }), 11, 2.6, Math.atan2(-dir.x, -dir.z) + 0.5);
  const cam = new THREE.PerspectiveCamera(h > w ? 72 : 55, w / h, 0.3, 5000), camPos = eye0.clone().add(new THREE.Vector3(0, 2.7, 0));
  cam.position.copy(camPos);
  cam.lookAt(eye0.clone().add(dir.clone().multiplyScalar(26)).setY(camPos.y - 1.2));
  scene.background = new THREE.Color('#a9c3e3');
  scene.fog = new THREE.Fog('#c9d6e3', 600, 3000);
  const target = at([28, 0, 26]), sun = new THREE.DirectionalLight('#fff1dc', 2.4);
  sun.position.set(target.x - 220, target.y + 300, target.z + 160);
  sun.target.position.copy(target);
  scene.add(new THREE.HemisphereLight('#c8d4ec', '#1a1a16', 1.2), sun, sun.target);
  scene.updateMatrixWorld(true);
  renderer.render(scene, cam);
  const box = new THREE.Box3().setFromObject(me.root), pts = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push(new THREE.Vector3(x, y, z).project(cam));
  const xs = pts.map((p) => ((p.x + 1) / 2) * w), ys = pts.map((p) => ((1 - p.y) / 2) * h);
  return [Math.round(Math.min(...xs)), Math.round(Math.min(...ys)), Math.round(Math.max(...xs)), Math.round(Math.max(...ys))];
}

const markers = (busy) => ({
  player: { x: SCENE.x, z: SCENE.z, heading: Math.PI + SCENE.yaw },
  players: [
    { x: -545, z: -625, name: 'Jun', color: '#c8102e', friend: true },
    { x: -655, z: -540, name: 'Rio', color: '#3f6fb5' },
    { x: -330, z: -940, name: 'Maya', color: '#7a4ac8', friend: true, pinned: true },
  ],
  waypoints: busy ? [{ x: -832, z: -652 }] : [],
  home: { x: -612, z: -300 },
  pings: busy ? [{ x: -520, z: -548, kind: 'look', fade: 0.85, mine: false }] : [],
  checkpoints: [],
});

export async function touchhud(arg = 'busy') {
  localStorage.clear();
  const ride = arg === 'ride', room = arg === 'room', timed = arg === 'timed', busy = arg === 'busy' || timed || ride || room, root = document.documentElement, W = innerWidth, H = innerHeight, portrait = H > W;
  const ins = portrait ? [40, 12, 24, 12] : [8, 12, 20, 40];
  for (const [i, side] of ['t', 'r', 'b', 'l'].entries()) root.style.setProperty('--ui-safe-' + side, ins[i] + 'px');
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh';
  document.getElementById('stage').append(canvas);
  const sceneP = paintScene(canvas, W, H, Math.min(devicePixelRatio, 2));
  const [{ TOUCH }, { refresh, bindings }, { QuestTracker }, { Notebook }, { QuestBook }, { Notices, friendNote }, { fillToast }, { MapTiles, loadMap }, { Minimap }, { icon }, { cash }, { TouchControls }, html] = await Promise.all([
    import('../src/core/quality.js'), import('../src/core/bindings.js'), import('../src/ui/tracker.js'), import('../src/ui/notebook/notebook.js'),
    import('../src/activities/quests/questbook.js'), import('../src/ui/notices.js'), import('../src/ui/toast.js'), import('../src/ui/maptiles.js'),
    import('../src/ui/map.js'), import('../src/ui/kit/icons.js'), import('../src/ui/cash.js'), import('../src/ui/touch.js'), fetch('index.html').then((r) => r.text())]);
  if (!TOUCH) throw new Error('run with --touch');
  const baked = await loadMap('data/map/ubc/');
  if (!baked) throw new Error('no baked map: run node tools/bake-map.mjs');
  const hud = new DOMParser().parseFromString(html, 'text/html').getElementById('hud');
  hud.hidden = false;
  hud.style.zIndex = 1;
  document.body.append(hud);
  const none = () => false;
  const tc = new TouchControls({
    state: () => 'play', fight: { active: false }, fishing: { equipped: false }, sports: { ready: none, release() {} }, fun: none, driving: none, bikeCallable: () => true, chatty: () => true,
    lights: { mine: ride, lit: false }, recall: { unit: ride || room ? 'u1' : null, going: false, channeling: false }, recallHidden: () => room, furnish: { shown: room, ctx: { decor: { editing: false } } },
    emotes: { touchReady: () => true, open: false, dismiss() {}, bindTouch() {} }, clubGear: { active: false, ads: false, list: [], weapon: {}, releaseFire() {} }, sound: { start() {} },
    look(dx, dy) { window.looks = (window.looks || 0) + Math.abs(dx) + Math.abs(dy); }, openMap() { window.mapOpened = (window.mapOpened || 0) + 1; }, phoneOut: none, putAway() {},
  });
  const tracker = new QuestTracker();
  if (busy) {
    const party = hud.querySelector('#party-hud');
    party.hidden = false;
    party.innerHTML = [['Maya', 'lead'], ['Jun', 'talk'], ['Sam', 'me']].map(([n, k]) => '<p class="pt-row' + (k === 'talk' ? ' talk' : '') + (k === 'me' ? ' me' : '') + '"><i class="pt-dot"></i><span>' + n + '</span>' + (k === 'lead' ? icon('crown', 'sm') : '') + icon('mic', 'sm pt-mic') + '</p>').join('');
    if (timed) tracker.show('courier', { name: 'Totem Park', text: 'Due in', value: '1:42' });
    else tracker.show('track', { name: 'Koerner Library', value: '240 m', dir: -1.2 });
    hud.querySelector('#chat-log').innerHTML = '<li class="peer party lv" data-ch="party"><span class="ui-badge inline scope party">Party</span><b class="who" style="color:#e98aa0">Jun</b> meet at the pond?</li><li class="system">Maya caught a <b>Coho Salmon</b></li>';
    const prompt = hud.querySelector('#prompt');
    prompt.innerHTML = timed ? '<kbd>E</kbd> Hand over order' : '<kbd>E</kbd> Talk to Kenji';
    prompt.hidden = false;
  }
  tracker.show('quest', { name: 'Thunderbird Homecoming', step: 'Catch a fish', detail: 'Any fish', at: 'Spanish Banks' });
  bindings.context(() => ({}));
  const nb = new Notebook({ quests: new QuestBook(), player: { pos: { x: 0, z: 0 } }, bike: {}, sound: null, close() {}, name: () => 'Sam', look: () => null, photo: () => null });
  tracker.onQuest = (el) => nb.dock?.(el);
  nb.dock?.(tracker.quest);
  nb.update(0, true);
  if (busy) {
    const el = hud.querySelector('#toast');
    new Notices({ phone: { ctx: {}, notify() {}, renderNotes() {} }, el, toast: (t) => { fillToast(el, t); el.hidden = false; }, out: none, ready: () => true, hudFree: () => true })
      .show(friendNote({ act: async () => null, relation: () => 'incoming', isFriend: none }, { name: 'Kai', code: 'K4I' }));
  }
  hud.querySelector('#cash').innerHTML = '<b>' + icon('wallet', 'sm') + '<span>' + cash(128450) + '</span></b><i hidden></i>';
  const tiles = new MapTiles({ baked }), mini = new Minimap(hud.querySelector('#minimap'), tiles);
  tc.update();
  refresh(hud);
  for (let i = 0; i < 4; i++) { tc.update(); await frames(1); }
  const draw = () => mini.draw(markers(busy), SCENE.yaw);
  for (let i = 0; i < 90 && (tiles.wanted?.length || i < 3); i++) { draw(); await frames(2); }
  draw();
  const player = await sceneP;
  await frames(3);
  window.touchHud = { tc, measure: () => measure(player) };
  return measure(player);
}

/** Every visible HUD box and tap target, overlaps between them, the safe area, the centre zone and the camera-drag space. */
function measure(player) {
  const W = innerWidth, H = innerHeight, box = (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
  const vis = (el) => el && el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 0;
  const info = {}, taps = {}, round = new Set();
  for (const id of ['minimap', 'cash', 'location', 'party-hud', 'tracker', 'toast', 'chat-log', 't-chips']) {
    const el = document.getElementById(id);
    if (vis(el) && (id !== 'chat-log' || el.children.length) && (id !== 't-chips' || el.querySelector(':scope > :not([hidden])'))) info[id] = box(el);
  }
  for (const el of document.querySelectorAll('#hud-btns > button, #touch .t-btn, #touch .t-pill, #toast .note-act')) {
    if (!vis(el)) continue;
    const name = el.id || el.dataset.act || (el.classList.contains('note-act') ? 'note:' + el.textContent : 'pill:' + el.textContent);
    taps[name] = box(el);
    const r = el.getBoundingClientRect();
    if (parseFloat(getComputedStyle(el).borderTopLeftRadius) >= Math.min(r.width, r.height) / 2 - 1) round.add('t:' + name);
  }
  const rect = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const circ = (a) => [(a[0] + a[2]) / 2, (a[1] + a[3]) / 2, (a[2] - a[0]) / 2];
  const crHit = (c, b) => Math.hypot(Math.max(b[0] - c[0], 0, c[0] - b[2]), Math.max(b[1] - c[1], 0, c[1] - b[3])) < c[2];
  const hitK = (ka, a, kb, b) => {
    if (!rect(a, b)) return false;
    const ra = round.has(ka), rb = round.has(kb);
    if (ra && rb) { const p = circ(a), q = circ(b); return Math.hypot(p[0] - q[0], p[1] - q[1]) < p[2] + q[2]; }
    if (ra) return crHit(circ(a), b);
    if (rb) return crHit(circ(b), a);
    return true;
  };
  const all = { ...Object.fromEntries(Object.entries(info).map(([k, v]) => ['i:' + k, v])), ...Object.fromEntries(Object.entries(taps).map(([k, v]) => ['t:' + k, v])) };
  const nested = (a, b) => [a, b].includes('i:toast') && [a, b].some((k) => k.startsWith('t:note:'));
  const overlaps = [], keys = Object.keys(all);
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) if (!nested(keys[i], keys[j]) && hitK(keys[i], all[keys[i]], keys[j], all[keys[j]])) overlaps.push(keys[i] + ' / ' + keys[j]);
  const cs = getComputedStyle(document.documentElement), sv = (n) => parseFloat(cs.getPropertyValue(n)) || 0;
  const safe = [sv('--ui-safe-l'), sv('--ui-safe-t'), W - sv('--ui-safe-r'), H - sv('--ui-safe-b')];
  const unsafe = Object.entries(all).filter(([, b]) => b[0] < safe[0] || b[1] < safe[1] || b[2] > safe[2] || b[3] > safe[3]).map(([k]) => k);
  const por = H > W, centre = [Math.round(W * 0.25), Math.round(H * (por ? 0.3 : 0.25)), Math.round(W * 0.75), Math.round(H * (por ? 0.7 : 0.75))];
  const cover = new Set();
  for (const b of Object.values(all)) for (let y = Math.max(b[1], centre[1]); y < Math.min(b[3], centre[3]); y++) for (let x = Math.max(b[0], centre[0]); x < Math.min(b[2], centre[2]); x++) cover.add(y * W + x);
  let free = 0, tot = 0, stickFree = 0, stickTot = 0;
  for (let y = 2; y < H; y += 4) for (let x = 2; x < W; x += 4) {
    const el = document.elementFromPoint(x, y), ok = !!el?.classList.contains('t-zone');
    if (x >= W / 2) { tot++; if (ok) free++; } else { stickTot++; if (ok) stickFree++; }
  }
  return { viewport: [W, H], info, taps, overlaps, unsafe, centre, player, centrePct: +((100 * cover.size) / ((centre[2] - centre[0]) * (centre[3] - centre[1]))).toFixed(1),
    onPlayer: Object.entries(all).filter(([, b]) => rect(b, player)).map(([k]) => k), lookFreePct: +((100 * free) / tot).toFixed(1), stickFreePct: +((100 * stickFree) / stickTot).toFixed(1) };
}
