// Isolated capture harness (docs/DEVELOPMENT.md, Testing): mounts one UI component on a blank page with the kit
// tokens (?ui=<name>) or renders one model in an empty scene under the studio lights (?model=<kind>:<id>), importing
// only what that target needs. Never the world build, campus data or terrain: tools/capture.mjs fails the capture if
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
  /** The phone open on Near me (no arg, a busy room), your profile (me), a stranger's (other) or a friend's (friend), Friends (friends) or the home screen (home), with stand-in players. A profile arg ending .stats scrolls to its Stats. */
  async phone(arg) {
    localStorage.clear();
    const [{ Phone }, { nearApp }, { profileApp }, { starterLook }, { account }, { friendsApp }, { ICONS }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/near.js'),
      import('../src/ui/phone/profile.js'), import('../src/player/look.js'), import('../src/net/account.js'), import('../src/ui/phone/friends.js'), import('../src/ui/phone/icons.js')]);
    let seed = 7;
    const rng = () => ((seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296;
    const NAMES = ['Thunderbird_22', 'maya.k', 'Koerner Ghost', 'Arjun', 'wreckbeach', 'Sophie L', 'nitobe_fan', 'Jordan', 'Bus 99 Survivor', 'Priya', 'Owen', 'Lena', 'Kai', 'Imogen', 'Dev', 'Aiyana', 'Mateo', 'Hana', 'Tomas', 'Rin'];
    const players = NAMES.map((name, i) => ({ code: 'CODE' + String(i).padStart(3, '0'), name, look: starterLook(name, rng), x: (i < 8 ? 6 : 140) + i * 9, z: 4, mode: ['walk', 'sit', 'ride', 'swim'][i % 4] }));
    const friendSet = new Set(players.slice(0, 3).map((p) => p.code));
    const me = { ...starterLook('Andrew', rng), name: 'Andrew' };
    const card = { code: 'ME7Q4KX', races: [['grandloop', 361230]], fish: [['spanish', 'big', 'sculpin', 1.42, false]], peak: 184250, worth: 172040, flip: 2500, wallet: 9120,
      stats: { fish: [412, 168, 57, 14, 2, 0], rod: 'surf', spot: 'spanish', sling: 48210, races: [23, 17, 6],
        casino: [['bj', 64, 29, 18450, 12000], ['roulette', 41, 12, -9200, 7000], ['flip', 7, 4, 2500, 2500], ['liars', 3, 1, -400, 1200]] } };
    const listeners = [];
    const social = {
      code: 'ME7Q4KX', ready: true, friends: new Map(players.filter((p) => friendSet.has(p.code)).map((p) => [p.code, { ...p, since: Date.UTC(2026, 10, 3) }])),
      online: new Map(players.filter((p) => friendSet.has(p.code)).map((p) => [p.code, { room: 'ubc', x: p.x, z: p.z }])), incoming: [], outgoing: [], blocked: [],
      isFriend: (c) => friendSet.has(c),
      relation: (c) => (c === 'ME7Q4KX' ? 'self' : friendSet.has(c) ? 'friend' : c === 'CODE005' ? 'outgoing' : null),
      name: (c) => players.find((p) => p.code === c)?.name || null,
      listen: (t, fn) => listeners.push(fn),
      player: async (c) => (c === 'ME7Q4KX' ? card : { code: c, races: [['grandloop', 372810]], fish: [], peak: 40210, ...(friendSet.has(c) ? { wallet: 3120, worth: 52000, flip: 0 } : {}),
        stats: { fish: [96, 31, 8, 1, 0, 0], rod: 'starter', spot: 'nitobe', sling: 640, races: [5, 4, 1], ...(friendSet.has(c) ? { casino: [['dice', 12, 5, 800, 600], ['flip', 2, 0, -400, 0]] } : {}) } }),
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
    phone.addApp({ id: 'me', name: 'My profile', icon: ICONS.me, color: '#5e5ce6', onOpen: () => { profile.show({ self: true }); phone.openApp('profile'); } });
    for (const fn of listeners) fn();
    root.classList.add('held-in');
    const [view, at] = String(arg).split('.');
    if (view === 'home') phone.home();
    else phone.openApp(view === 'friends' ? 'friends' : 'near');
    if (view === 'me' || view === 'other' || view === 'friend') {
      await frames(2);
      root.querySelector(view === 'me' ? '.nm-me' : '[data-act="profile"][data-code="' + (view === 'friend' ? players[0].code : 'CODE004') + '"]').click();
      await new Promise((r) => setTimeout(r, 50));
      if (at === 'stats') root.querySelector('.pst')?.previousElementSibling.scrollIntoView({ block: 'start' });
    }
    for (let i = 0; i < 40 && root.querySelector('canvas[data-face]:not([data-thumb])'); i++) await frames(4);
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
};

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
  else throw new Error('pass ?ui=<' + Object.keys(UI).join('|') + '> or ?model=<' + Object.keys(MODEL).join('|') + '>:<id>');
  window.capture = { ok: true };
} catch (e) {
  document.body.insertAdjacentHTML('beforeend', '<pre id="err"></pre>');
  document.getElementById('err').textContent = e.stack || String(e);
  window.capture = { ok: false, error: String(e.stack || e) };
}
