// Isolated capture harness (docs/DEVELOPMENT.md, Testing): mounts one UI component on a blank page with the kit
// tokens (?ui=<name>), renders one model in an empty scene under the studio lights (?model=<kind>:<id>) or your own
// avatar through the first-person camera (?fp=<shot>), importing only what that target needs. Never the world build, campus data or terrain: tools/capture.mjs fails the capture if
// the page requests them. window.capture is { ok, error } once the target is on screen.
import * as THREE from 'three';
import { draw, frame, LightRig, LIGHTS } from '../src/render/dressroom.js';

const q = new URLSearchParams(location.search), stage = document.getElementById('stage');
const SIZE = Math.min(2048, +q.get('size') || 512);

/** UI targets: (arg) => mounts into stage. Seed localStorage before the first import that reads it. */
const UI = {
  async inventory() {
    localStorage.clear();
    const bag = [['catch', 'coho'], ['catch', 'herring'], ['catch', 'rockfish', 1], ['fungi', 'oyster'], ['box', 'tidewater'], ['catch', 'compass']]
      .map(([k, id, shiny], i) => ({ k, id, ...(shiny ? { shiny: 1 } : {}), u: i + 1, at: i, ...(id === 'compass' ? { bal: 315 } : {}) }));
    const [{ fresh }, { store }] = await Promise.all([import('../src/economy/actions.js'), import('../src/core/store.js')]);
    store.set('ledger.base', { ...fresh(), wallet: { cents: 4250, owned: [] }, backpack: { ...fresh().backpack, next: bag.length + 1, items: bag } });
    const [{ Inventory }, { bagItemModel }] = await Promise.all([import('../src/ui/inventory/inventory.js'), import('../src/ui/inventory/itemmodel.js')]);
    const inv = new Inventory({ model: (e) => bagItemModel(e, null), close() {} });
    document.body.append(inv.root);
    inv.root.hidden = false;
    inv.show(true);
    await frames(4);
  },
  async feedback(kind) {
    const [{ Feedback }, { TOUCH }] = await Promise.all([import('../src/ui/feedback.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="touch.css">');
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    const fb = new Feedback({ can: () => true, context: () => ({}), opened() {}, closed() {}, toast() {} });
    fb.show();
    if (kind) fb.pick(kind);
    await new Promise((done) => setTimeout(done, 400));
    await frames(4);
  },
  /** The phone open on Nearby (no arg, a busy room), your profile (me), its editor (edit), a stranger's (other) or a friend's (friend), Friends (friends) or the home screen (home), with stand-in players. A profile arg ending .stats scrolls to its Stats. */
  async phone(arg) {
    localStorage.clear();
    const [{ fresh }, { store }] = await Promise.all([import('../src/economy/actions.js'), import('../src/core/store.js')]);
    const pieces = [['thunderbird.l.mascot'], ['thunderbird.x.aurora'], ['thunderbird.e.crest'], ['thunderbird.e.frosh'], ['tidewater.windbreaker.solid.kelp']].map(([id], i) => ({ u: 'piece00' + i, id, w: 0.08, s: 1, at: i }));
    const bag = [{ k: 'catch', id: 'lingcod', kg: 6.2, u: 1, at: 1 }, { k: 'catch', id: 'chinook', kg: 9.4, shiny: true, u: 2, at: 2 }];
    store.set('ledger.base', { ...fresh(), wallet: { cents: 9120, owned: [] }, closet: { v: 2, pieces }, backpack: { ...fresh().backpack, next: 3, items: bag } });
    const [{ Phone }, { nearApp }, { profileApp }, { starterLook }, { account }, { friendsApp }, { ICONS }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/near.js'),
      import('../src/ui/phone/profile.js'), import('../src/player/look.js'), import('../src/net/account.js'), import('../src/ui/phone/friends.js'), import('../src/ui/phone/icons.js')]);
    let seed = 7;
    const rng = () => ((seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296;
    const NAMES = ['Thunderbird_22', 'maya.k', 'Koerner Ghost', 'Arjun', 'wreckbeach', 'Sophie L', 'nitobe_fan', 'Jordan', 'Bus 99 Survivor', 'Priya', 'Owen', 'Lena', 'Kai', 'Imogen', 'Dev', 'Aiyana', 'Mateo', 'Hana', 'Tomas', 'Rin'];
    const players = NAMES.map((name, i) => ({ code: 'CODE' + String(i).padStart(3, '0'), name, look: starterLook(name, rng), x: (i < 8 ? 6 : 140) + i * 9, z: 4, mode: ['walk', 'sit', 'ride', 'swim'][i % 4] }));
    const friendSet = new Set(players.slice(0, 3).map((p) => p.code));
    const me = { ...starterLook('Andrew', rng), name: 'Andrew' };
    const card = { code: 'ME7Q4KX', races: [['grandloop', 361230]], fish: [['spanish', 'big', 'sculpin', 1.42, false]], peak: 184250, worth: 172040, flip: 2500, wallet: 9120,
      bio: 'Koerner at 3am, Wreck Beach by noon', tint: 'thunderbird', showcase: { k: 'piece', u: 'piece000', id: 'thunderbird.l.mascot', w: 0.08 },
      stats: { fish: [412, 168, 57, 14, 2, 0], rod: 'surf', spot: 'spanish', races: [23, 17, 6],
        casino: [['bj', 64, 29, 18450, 12000], ['roulette', 41, 12, -9200, 7000], ['flip', 7, 4, 2500, 2500], ['liars', 3, 1, -400, 1200]] } };
    const other = { bio: 'Fishing the Spanish Banks every weekend', tint: 'tidewater', showcase: { k: 'catch', u: 4, id: 'chinook', kg: 9.4, shiny: true } };
    const listeners = [];
    const social = {
      code: 'ME7Q4KX', ready: true, friends: new Map(players.filter((p) => friendSet.has(p.code)).map((p) => [p.code, { ...p, since: Date.UTC(2026, 10, 3) }])),
      online: new Map(players.filter((p) => friendSet.has(p.code)).map((p) => [p.code, { room: 'ubc', x: p.x, z: p.z }])), incoming: [], outgoing: [], blocked: [],
      isFriend: (c) => friendSet.has(c),
      relation: (c) => (c === 'ME7Q4KX' ? 'self' : friendSet.has(c) ? 'friend' : c === 'CODE005' ? 'outgoing' : null),
      name: (c) => players.find((p) => p.code === c)?.name || null,
      listen: (t, fn) => listeners.push(fn),
      player: async (c) => (c === 'ME7Q4KX' ? card : { code: c, ...other, races: [['grandloop', 372810]], fish: [], peak: 40210, ...(friendSet.has(c) ? { wallet: 3120, worth: 52000, flip: 0 } : {}),
        stats: { fish: [96, 31, 8, 1, 0, 0], rod: 'starter', spot: 'nitobe', races: [5, 4, 1], ...(friendSet.has(c) ? { casino: [['dice', 12, 5, 800, 600], ['flip', 2, 0, -400, 0]] } : {}) } }),
    };
    account.staff = new Set(['ME7Q4KX']);
    const peers = new Map(players.slice(0, 8).map((p, i) => [i, { code: p.code, name: p.name, look: p.look, state: { x: p.x, z: p.z, mode: p.mode } }]));
    const rows = new Map(players.slice(8).map((p, i) => [i, { tid: i, code: p.code, name: p.name, look: p.look, x: p.x, z: p.z }]));
    const mp = { code: null, net: { peers, status: 'live', population: players.length + 1 } };
    const list = { rows, summary: null, live: true, fresh: true, listen() {}, watch() {} };
    const find = (c) => { const p = players.find((q) => q.code === c); return p && { ...p, d: Math.hypot(p.x, p.z), here: true, where: null }; };
    const people = { dist: (x, z) => Math.hypot(x, z), find, peer: () => null };
    const root = Object.assign(document.createElement('div'), { id: 'phone' });
    document.body.append(root);
    const phone = new Phone({ root, place: 'UBC', name: () => me.name, look: () => me, isOut: () => true, putAway() {}, buzz() {}, play() {} });
    const profile = profileApp({ social, safety: { isMuted: () => false, reported: new Set() }, flip: { busy: false }, people, message() {}, call() {}, marks: { pinned: () => false }, ping() {}, toast() {}, done() {}, open: (id) => phone.openApp(id), me: () => me });
    phone.addApp(profile);
    phone.addApp(nearApp({ mp, social, list, people, profile: (code, from) => { profile.show(code ? { code } : { self: true }, from); phone.openApp('profile'); }, message() {}, toast() {}, me: () => me }));
    phone.addApp(friendsApp({ social, me: () => me, marks: { pinned: () => false }, message() {}, toast() {}, where: () => ({ room: 'ubc', x: 0, z: 0 }), ping() {}, call() {}, profile: (code, from) => { profile.show(code ? { code } : { self: true }, from); phone.openApp('profile'); } }));
    phone.addApp({ id: 'me', name: 'My profile', icon: ICONS.me, onOpen: () => { profile.show({ self: true }); phone.openApp('profile'); } });
    for (const fn of listeners) fn();
    root.classList.add('held-in');
    const [view, at] = String(arg).split('.');
    if (view === 'home') phone.home();
    else phone.openApp(view === 'friends' ? 'friends' : 'near');
    if (view === 'me' || view === 'edit' || view === 'other' || view === 'friend') {
      await frames(2);
      root.querySelector(view === 'me' || view === 'edit' ? '.nm-me' : '[data-act="profile"][data-code="' + (view === 'friend' ? players[0].code : 'CODE004') + '"]').click();
      await new Promise((r) => setTimeout(r, 50));
      if (view === 'edit') {
        root.querySelector('[data-act="edit"]').click();
        root.querySelector('.pf-bio-in')?.blur();
      }
      if (at === 'stats') root.querySelector('.pst')?.previousElementSibling.scrollIntoView({ block: 'start' });
    }
    for (let i = 0; i < 40 && root.querySelector('canvas[data-face]:not([data-thumb]), canvas[data-cell]:not([data-thumb])'); i++) await frames(4);
    await new Promise((r) => setTimeout(r, 400));
    await frames(4);
  },
  /** A course's starting grid (arg: course id, grandloop by default) from data alone: top-down, world x right and z down, for 1, 2, 6 and 12 entrants; the start line in white, the heading to the first checkpoint in gold, each slot as its racer's footprint. */
  async racegrid(arg) {
    const [{ COURSES }, { gridSlots, startLine, GRID }] = await Promise.all([import('../src/activities/races/coursedata.js'), import('../src/activities/races/grid.js')]);
    const def = COURSES.find((c) => c.id === (arg || 'grandloop'));
    if (!def) throw new Error('no course ' + arg);
    const G = GRID[def.kind], L = startLine(def), FOOT = { car: [1.9, 4.6], bike: [0.6, 1.8] }[def.kind] || [0.7, 0.7];
    const counts = [1, 2, 6, 12], W = 300, H = 380, cv = Object.assign(document.createElement('canvas'), { width: W * counts.length, height: H });
    cv.style.cssText = 'display:block;background:#1d2126';
    stage.append(cv);
    const g = cv.getContext('2d'), all = gridSlots(def.id, 12);
    const fx = Math.sin(L.heading), fz = Math.cos(L.heading), span = Math.max(...all.map(([x, z]) => Math.hypot(x - L.x, z - L.z))) + 4;
    const pts = [...all, [L.x + fx * span * 0.6, L.z + fz * span * 0.6]], xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const k = Math.min((W - 40) / (Math.max(...xs) - Math.min(...xs) + 8), (H - 80) / (Math.max(...zs) - Math.min(...zs) + 8));
    counts.forEach((n, p) => {
      const ox = p * W + W / 2, oy = H / 2 + 12, to = (x, z) => [ox + (x - cx) * k, oy + (z - cz) * k];
      g.save();
      g.beginPath();
      g.rect(p * W, 0, W, H);
      g.clip();
      g.strokeStyle = '#2c3239';
      g.lineWidth = 1;
      for (let m = -60; m <= 60; m += 5) {
        g.beginPath(); g.moveTo(...to(L.x + m, L.z - 200)); g.lineTo(...to(L.x + m, L.z + 200)); g.stroke();
        g.beginPath(); g.moveTo(...to(L.x - 200, L.z + m)); g.lineTo(...to(L.x + 200, L.z + m)); g.stroke();
      }
      const half = ((G.row - 1) / 2) * G.across + 3;
      g.strokeStyle = '#fff';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(...to(L.x + fz * half, L.z - fx * half)); g.lineTo(...to(L.x - fz * half, L.z + fx * half)); g.stroke();
      g.strokeStyle = '#f2a900';
      g.lineWidth = 2;
      const tip = to(L.x + fx * span * 0.6, L.z + fz * span * 0.6);
      g.beginPath(); g.moveTo(...to(L.x, L.z)); g.lineTo(...tip); g.stroke();
      g.beginPath(); g.arc(...tip, 4, 0, Math.PI * 2); g.fillStyle = '#f2a900'; g.fill();
      gridSlots(def.id, n).forEach(([x, z, h], i) => {
        g.save();
        g.translate(...to(x, z));
        g.rotate(-h);
        g.fillStyle = i ? '#5aa9e6' : '#7bd88f';
        g.fillRect((-FOOT[0] / 2) * k, (-FOOT[1] / 2) * k, FOOT[0] * k, FOOT[1] * k);
        g.restore();
      });
      g.restore();
      g.fillStyle = '#e8e3d6';
      g.font = '600 15px system-ui, sans-serif';
      g.fillText(def.name + ' · ' + n, p * W + 12, 22);
      g.fillStyle = '#3a4048';
      g.fillRect(p * W + W - 1, 0, 1, H);
    });
    g.fillStyle = '#e8e3d6';
    g.fillRect(12, H - 14, 5 * k, 3);
    g.font = '12px system-ui, sans-serif';
    g.fillText('5 m', 16 + 5 * k, H - 9);
  },
  /** The phone's home grid with every app tile (home), or the Posters app with stock (4 of 4 up) and three drafts (posters). */
  async apps(arg = 'home') {
    localStorage.clear();
    const [{ Phone }, { ICONS }, { icon }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/icons.js'), import('../src/ui/kit/icons.js')]);
    const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
    document.body.append(root);
    const noop = () => {};
    const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, rename: async () => true, setFun: noop, pov: () => false, setPov: noop, spawn: () => '', dressRandom: noop, play: noop, openBag: noop, isOut: () => true, putAway: noop, buzz: noop });
    const now = Date.now();
    const apps = {
      posters: async () => (await import('../src/ui/phone/posters.js')).postersApp({
        posters: { mine: { left: 3, live: 4, next: now + 2 * 86400e3 + 5 * 3600e3, verified: true }, blocked: () => 'max_live', refresh: async () => {}, make: noop, place: noop },
        phone, close: noop, open: noop,
      }),
    };
    const HOME = [['camera', 'Camera'], ['settings', 'Settings'], ['map', 'Map'], ['friends', 'Friends'], ['me', 'My profile'], ['look', 'Closet'], ['near', 'Nearby'], ['messages', 'Messages'], ['party', 'Party'],
      ['bank', 'Bank'], ['photos', 'Photos'], ['study', 'Study'], ['decor', 'Decor', 'armchair'], ['posters', 'Posters'], ['tips', 'Tips'], ['about', 'About']];
    for (const [id, name, glyph] of HOME) phone.addApp(apps[id] && id === arg ? await apps[id]() : { id, name, icon: ICONS[id] || icon(glyph) });
    if (arg === 'posters') {
      document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'src/ui/posters/posterview.css' }));
      const { saveDraft } = await import('../src/ui/posters/drafts.js');
      const sheet = (bg, ink) => {
        const c = Object.assign(document.createElement('canvas'), { width: 384, height: 512 }), g = c.getContext('2d');
        g.fillStyle = bg; g.fillRect(0, 0, 384, 512); g.fillStyle = ink; g.fillRect(40, 60, 304, 90); g.beginPath(); g.arc(192, 330, 110, 0, 7); g.fill();
        return new Promise((done) => c.toBlob(done));
      };
      for (const [bg, ink] of [['#f4ead2', '#b83b2b'], ['#1f3a5f', '#f2a900'], ['#2e7d4f', '#fbf7ee']]) await saveDraft('guest', { image: await sheet(bg, ink) });
    }
    if (arg === 'home') phone.home();
    else phone.openApp(arg);
    await new Promise((done) => setTimeout(done, 300));
    await frames(4);
  },
};

/** Model targets: (id) => { object, view? } for dressroom.frame. */
const MODEL = {
  async piece(id) {
    const [{ PIECE }, { pieceModel }, { pieceView }] = await Promise.all([import('../src/player/cosmeticdata.js'), import('../src/player/garments.js'), import('../src/ui/parcels/pieceshot.js')]);
    const [pid, c] = id.split('@'), p = PIECE[pid];
    if (!p) throw new Error('no piece ' + pid);
    return { object: pieceModel(p, { c: c == null ? null : +c, w: 0.05, s: 0 }), view: pieceView(p) };
  },
  async item(id) {
    const [{ bagItemModel, ITEM_VIEW }, { LootModels }, { BY_ID }] = await Promise.all([import('../src/ui/inventory/itemmodel.js'), import('../src/activities/fishing/fishmodels.js'), import('../src/activities/fishing/fishloot.js')]);
    const [k, rest = ''] = id.split(':'), shiny = rest.endsWith('*');
    const fish = new LootModels(new THREE.WebGLRenderer(), BY_ID);
    return { object: bagItemModel({ k, id: rest.replace('*', ''), shiny }, fish), view: ITEM_VIEW };
  },
  async prop(id) {
    const make = PROPS[id];
    if (!make) throw new Error('no prop ' + id);
    return make();
  },
};

/** World props: builders run against a stand-in for their world context, then re-centred on the origin. */
const PROPS = {
  async ubcsign() {
    const [{ addUbcSign, UBC_SIGN }, { Merge, T }] = await Promise.all([import('../src/landmarks/ubcsign.js'), import('../src/landmarks/shapes.js')]);
    const merges = new Map(), group = new THREE.Group();
    const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
    addUbcSign({ M, T, merge: (mat) => merges.get(mat) || merges.set(mat, new Merge()).get(mat) });
    for (const [mat, m] of merges) group.add(new THREE.Mesh(m.geometry(), mat));
    const c = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
    group.position.set(-c.x, 0, -c.z);
    return { object: group, view: { yaw: Math.atan2(UBC_SIGN.face[0], UBC_SIGN.face[1]) + 0.35, elev: 0.12, pad: 1.1 } };
  },
  /** Night-market beachgoers (activities/venues/festival.js): swimwear and underwear looks lying, sitting and standing on towels, one clothed patron for comparison. */
  async beach() {
    const { Cast, castLook, beachLook } = await import('../src/npc/cast.js');
    const group = new THREE.Group();
    const cast = new Cast({ scene: group, player: { pos: new THREE.Vector3(0, 0, 99) } }, 8);
    const people = [
      [-2.4, 'lie', beachLook(71, '#1f8a8a', '#1f8a8a'), '#e86a33'],
      [-1.2, 'sit', beachLook(72, null, '#c8102e'), '#f2a900'],
      [0, 'sit', beachLook(79, '#2b2b30', '#2b2b30'), '#c8102e'],
      [1.2, 'lie', beachLook(78, null, '#f1ece2'), '#9fb8d6'],
      [2.4, 'stand', castLook(47, '#e86a33', '#1d2430'), null],
    ];
    for (const [x, act, look, towel] of people) {
      cast.add({ x, z: 0, heading: 0, act, look, seat: 0.12 });
      if (towel) group.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.025, 1.9).translate(x, 0, act === 'lie' ? -0.85 : 0.15), new THREE.MeshStandardMaterial({ color: towel, roughness: 0.9 })));
    }
    cast.update(1 / 60, true);
    cast.bodies.people.frustumCulled = false;
    group.add(new THREE.Mesh(new THREE.BoxGeometry(6, 1.8, 2), new THREE.MeshBasicMaterial({ visible: false })).translateY(0.9));
    return { object: group, view: { yaw: 0.5, elev: 0.35, pad: 1.05 } };
  },
};

/**
 * First-person shots (?fp=<shot>[@<look>]): your own avatar alone in an empty scene, animated in the shot's pose and
 * seen through the CameraRig's first-person eye, hide mask and near plane at the default fov. pitch > 0 looks down;
 * yaw turns the view off the body's heading; sun puts the key light behind (radians) with shadows on.
 */
const FP = {
  ahead: { mode: 'ground', speed: 0, pitch: 0 },
  down: { mode: 'ground', speed: 0, pitch: 1.35 },
  sprint: { mode: 'ground', speed: 14, pitch: 0.35, t: 1.37 },
  sprintdown: { mode: 'ground', speed: 14, pitch: 1.2, t: 1.37 },
  ride: { mode: 'ride', speed: 13, pitch: 0.5, riding: true },
  rideside: { mode: 'ride', speed: 13, pitch: 1.05, yaw: 1.2, riding: true },
  sit: { mode: 'sit', speed: 0, pitch: 1.1 },
  swim: { mode: 'swim', speed: 4, pitch: 0.3, t: 1.23, swimming: true },
  shadow: { mode: 'ground', speed: 0, pitch: 0.8, sun: Math.PI },
};
/** Looks for first-person shots: the default look, or a high collar, a scarf, a wide hat and a backpack. */
const FP_LOOK = {
  plain: {},
  dressed: { fit: { top: ['curio.zip.solid.claret'], acc: ['understory.scarf.solid.moss'], head: ['harvest.sunhat.solid.wheat'], bag: ['understory.backpack.solid.moss'] } },
};

async function firstPerson(spec) {
  const [id, lookId = 'plain'] = spec.split('@'), shot = FP[id];
  if (!shot) throw new Error('fp shots: ' + Object.keys(FP).join(', '));
  if (!FP_LOOK[lookId]) throw new Error('fp looks: ' + Object.keys(FP_LOOK).join(', '));
  const [{ Avatar }, { DEFAULT_LOOK }, { CameraRig }, { stage: room }] = await Promise.all([import('../src/player/avatar.js'), import('../src/player/look.js'), import('../src/player/camera.js'), import('../src/render/dressroom.js')]);
  const avatar = new Avatar({ ...DEFAULT_LOOK, name: 'Me', ...FP_LOOK[lookId] });
  const scene = new THREE.Scene(), lights = new LightRig();
  lights.set(LIGHTS.day);
  lights.aim(shot.sun ?? 0.7);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#9aa58a', roughness: 1 }));
  const grid = new THREE.GridHelper(60, 60, '#6d7760', '#7f8a70');
  grid.position.y = 0.002;
  scene.add(lights.group, floor, grid, avatar.root);
  if (shot.sun != null) {
    room().renderer.shadowMap.enabled = true;
    Object.assign(lights.key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
    lights.key.shadow.mapSize.set(2048, 2048);
    lights.key.castShadow = floor.receiveShadow = true;
  }
  const vel = new THREE.Vector3(0, 0, shot.speed);
  const P = { pos: new THREE.Vector3(), vel, heading: 0, riding: !!shot.riding, swimming: !!shot.swimming };
  const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.1, 7000);
  const cam = { yaw: Math.PI + (shot.yaw || 0), pitch: shot.pitch, view: 0, fpView: true };
  const rig = new CameraRig({
    camera, cam, player: P, avatar, baseFov: 65, views: [{ fp: true }],
    physics: { solidAt: () => false }, interiors: { inside: false, open: new Map() }, rolling: () => false, flip: () => 0,
  });
  const dt = 1 / 60;
  for (let t = 0; t < (shot.t ?? 1.5); t += dt) {
    P.pos.addScaledVector(vel, dt);
    avatar.root.position.copy(P.pos);
    avatar.animate(dt, shot.mode, shot.speed, { vel, vy: 0 });
    avatar.root.updateMatrixWorld(true);
    rig.follow(dt, P.pos.y + (P.riding ? 1.75 : P.swimming ? 1.5 : 1.55) + 0.12, 0.5);
  }
  avatar.setVisible(true);
  avatar.hide(1);
  avatar.tag.visible = false;
  rig.clip(true);
  const q = -cam.pitch;
  camera.position.copy(rig.eye);
  camera.lookAt(rig.look.set(-Math.sin(cam.yaw) * Math.cos(q), Math.sin(q), -Math.cos(cam.yaw) * Math.cos(q)).add(camera.position));
  const out = Object.assign(document.createElement('canvas'), { width: Math.round((SIZE * 16) / 9), height: SIZE, className: 'shot wide' });
  stage.classList.add('model');
  stage.append(out);
  await draw(out, scene, camera, LIGHTS.day);
}

const frames = (n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step(); });

async function model(spec) {
  const at = spec.indexOf(':'), kind = at < 0 ? spec : spec.slice(0, at), id = at < 0 ? '' : spec.slice(at + 1);
  if (!MODEL[kind]) throw new Error('model kinds: ' + Object.keys(MODEL).join(', '));
  const shot = await MODEL[kind](id);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.01, 50), lights = new LightRig();
  lights.set(LIGHTS.studio);
  lights.aim(0.7);
  scene.add(lights.group, shot.object);
  shot.object.updateMatrixWorld(true);
  frame(cam, new THREE.Box3().setFromObject(shot.object), shot.view);
  const out = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE, className: 'shot' });
  stage.classList.add('model');
  stage.append(out);
  await draw(out, scene, cam, LIGHTS.studio);
}

window.capture = null;
try {
  if (q.has('ui')) {
    if (!UI[q.get('ui')]) throw new Error('ui targets: ' + Object.keys(UI).join(', '));
    await UI[q.get('ui')](q.get('arg'));
  } else if (q.has('model')) await model(q.get('model'));
  else if (q.has('fp')) await firstPerson(q.get('fp'));
  else throw new Error('pass ?ui=<' + Object.keys(UI).join('|') + '>, ?model=<' + Object.keys(MODEL).join('|') + '>:<id> or ?fp=<' + Object.keys(FP).join('|') + '>');
  window.capture = { ok: true };
} catch (e) {
  document.body.insertAdjacentHTML('beforeend', '<pre id="err"></pre>');
  document.getElementById('err').textContent = e.stack || String(e);
  window.capture = { ok: false, error: String(e.stack || e) };
}
