import * as THREE from 'three';
import { buildWorld, centroid, GROUND, WATER_LEVEL } from './world.js';
import { Physics, pointInRing } from './physics.js';
import { Avatar, makeBike, DEFAULT_LOOK, SWATCHES, randomLook } from './avatar.js';
import { Sky, fetchWeather, WEATHER_LABELS } from './sky.js';
import { drawMap, Minimap, FullMap } from './map.js';
import { loadTerrain, heightAt, slopeAt } from './terrain.js';
import { Surface, SURFACES } from './surface.js';
import { Splash } from './splash.js';
import { PAINT, PaintPost } from './paint.js';
import { applyLook, setTextures, lookScreen, lookName } from './looks.js';
import { bakeTextures } from './bake.js';
import { Quality, warmUp } from './perf.js';
import { Soundscape } from './audio.js';
import { CLOCK } from './landmarks.js';
import { Paintball } from './paintball.js';
import { Multiplayer } from './multiplayer.js';
import { Interiors, INTERIORS } from './interiors.js';
import { randomName } from './names.js';
import { CameraRig } from './camera.js';
import { Hud } from './hud.js';
import { Fishing } from './fishing.js';
import { Fungi } from './fungi.js';
import { Farming } from './farming.js';
import { Clubs } from './clubs.js';
import { CLUB_PLACES, inArcheryLanes } from './clubdata.js';
import { VENUE_PLACES } from './venuedata.js';
import { Farm, prepareFarm } from './farm.js';
import { TimeTrials } from './timetrials.js';
import { TRIAL_PLACES } from './trialroutes.js';
import { REC_PLACES } from './recdata.js';
import { FESTIVAL_PLACES } from './festival.js';
import { TOUCH, QUALITY, pixelRatio } from './quality.js';
import { TouchControls } from './touch.js';
import { Traverse, CROUCH_SPEED } from './traverse.js';
import { SHOP_LABELS } from './storefronts.js';
import { setProgress, fetchJSON, takeResume, guardContext } from './loading.js';
import { Seats } from './furniture.js';
import { Driving } from './driving.js';
import { bindings as K, norm, refresh as refreshKeys } from './bindings.js';
import { dismissable, dismiss, dismissedAt } from './ui.js';
import { ControlsPanel } from './controls.js';
import { Wildlife } from './wildlife.js';
import { onWallet, money } from './wallet.js';
import { Shops } from './shops.js';
import { Handbook } from './handbook.js';
import { Killcam } from './killcam.js';
import { Waypoints } from './waypoints.js';
import { PERSON, RIDER, boxContact, impulse } from './impact.js';
import { district, DISTRICT } from './district.js';
import { Transit } from './transit.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem('ubcsim.' + k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try { localStorage.setItem('ubcsim.' + k, JSON.stringify(v)); } catch {}
  },
};

const settings = { time: 'live', weather: 'live', fun: false, shadows: true, paint: true, sound: true, fps: false, multiplayer: true, chat: true, fov: 65, aim: 'hold', killcam: true, music: 40, sfx: 100, ...QUALITY.defaults, ...store.get('settings', {}) };
settings.fov = Math.max(60, Math.min(110, Math.round(Number(settings.fov)) || 65));
settings.aim = settings.aim === 'toggle' ? 'toggle' : 'hold';
settings.resolution ??= 'auto';
settings.look = lookName(settings.look ?? (settings.paint === false ? 'clean' : 'ink'));
const sound = new Soundscape();
sound.enabled = settings.sound;
sound.setVolumes(settings.music / 100, settings.sfx / 100);
addEventListener('keydown', () => sound.start());
addEventListener('pointerdown', () => sound.start());
const playBtn = $('play');
const setStatus = (t) => { playBtn.textContent = t; };

const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: QUALITY.antialias, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.info.autoReset = false;
const post = new PaintPost(renderer);
const resizePost = () => {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  post.setSize(size.x, size.y, renderer.getPixelRatio() / pixelRatio());
};
const quality = new Quality(renderer, resizePost, settings.resolution);
resizePost();
setTextures(bakeTextures(renderer), post);
applyLook(settings.look, renderer, post);
const scene = new THREE.Scene();
const BASE_FOV = 65;
const camera = new THREE.PerspectiveCamera(BASE_FOV, innerWidth / innerHeight, 0.1, 7000);

setStatus('Loading campus…');
setProgress(0.03);
const [data] = await Promise.all([fetchJSON(district.data, 0.03, 0.7), loadTerrain(district.terrain)]);
setStatus('Building campus…');
setProgress(0.75);
await new Promise((r) => setTimeout(r, 30));

data.trees = data.trees.filter((t) => !inArcheryLanes(t[0], t[1]));
const UBC = DISTRICT === 'ubc';
const farmPlan = UBC ? prepareFarm(data) : null;
const world = buildWorld(data, renderer);
scene.add(world.group);
const physics = new Physics(data);
if (world.fountain) physics.extra.push(world.fountain);
const surface = new Surface(data);
const splash = new Splash(scene);
const interiors = new Interiors(data, world, physics, scene);
const sky = new Sky(scene);
const mapImage = drawMap(data, 0.7);
const minimap = new Minimap($('minimap'), mapImage);
minimap.northUp = store.get('northUp', false);
const [minX, minZ, maxX, maxZ] = data.bounds;

const places = [];
const seen = new Set();
const addPlace = (p) => {
  if (!p.name || seen.has(p.name)) return;
  seen.add(p.name);
  places.push(p);
};
for (const p of farmPlan?.places || []) addPlace(p);
for (const l of world.labels) addPlace({ name: l.name, x: l.x, z: l.z, kind: 'building', size: l.size });
for (const p of data.pois) addPlace({ name: p.n, x: p.x, z: p.z, kind: p.t });
for (const a of data.areas) if (a.n) { const [x, z] = centroid(a.p); addPlace({ name: a.n, x, z, kind: a.t, poly: a.p }); }
if (UBC) for (const p of CLUB_PLACES) addPlace(p);
if (UBC && INTERIORS) for (const p of VENUE_PLACES) addPlace(p);
if (UBC) for (const p of TRIAL_PLACES) addPlace(p);
if (UBC) for (const p of REC_PLACES) addPlace(p);
if (UBC) for (const p of FESTIVAL_PLACES) addPlace(p);
const shopCount = new Map();
for (const f of world.storefronts.fronts) shopCount.set(f.shop.n, (shopCount.get(f.shop.n) || 0) + 1);
for (const f of world.storefronts.fronts) {
  const where = shopCount.get(f.shop.n) > 1 ? f.b.n || physics.nearestNamed(f.x, f.z, 80)?.name : null;
  addPlace({ name: f.shop.n + (where ? ' (' + where + ')' : ''), x: f.x + f.nx * 2.5, z: f.z + f.nz * 2.5, kind: 'shop', cat: f.shop.t });
}
places.sort((a, b) => a.name.localeCompare(b.name));
const findPlace = (name) => places.find((p) => p.name === name);

const HOP = [
  ['Martha Piper Fountain', 'Martha Piper Fountain'],
  ['UBC River', 'UBC River'],
  ['Frank E. Buck', 'Frank E. Buck Fountain'],
  ['Classical Toy Boat', 'Rose Garden Fountain'],
  ['Yosef Wosk Reflecting Pool', 'MOA Reflecting Pool'],
].map(([key, label]) => ({ ...findPlace(key), label })).filter((c) => c.x != null);

const SPAWNS = [
  ['Martha Piper Fountain', 'Martha Piper Fountain'],
  ['Ladner Clock Tower', 'Main Mall'],
  ['Nest Outdoor Basketball Court', 'the Nest'],
  ['Walter C. Koerner Library', 'Koerner Library'],
  ['Rose Garden', 'the Rose Garden'],
  ['Museum of Anthropology', 'MOA'],
  ['Brock Commons - Tallwood House', 'Brock Commons'],
  ['War Memorial Gym', 'War Memorial Gym'],
].map(([key, label]) => ({ ...findPlace(key), label })).filter((s) => s.x != null);

const wetAreas = data.areas.filter((a) => a.t === 'water' || a.t === 'pool').map((a) => {
  let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
  for (let i = 0; i < a.p.length; i += 2) {
    minx = Math.min(minx, a.p[i]); maxx = Math.max(maxx, a.p[i]);
    minz = Math.min(minz, a.p[i + 1]); maxz = Math.max(maxz, a.p[i + 1]);
  }
  return { rings: [a.p, ...(a.h || [])], minx, minz, maxx, maxz };
});
const probe = new THREE.Vector3();
function inWater(x, z) {
  if (heightAt(x, z) < WATER_LEVEL + 0.1 || physics.waterAt(x, z) != null) return true;
  for (const a of wetAreas) {
    if (x < a.minx || x > a.maxx || z < a.minz || z > a.maxz) continue;
    let ins = false;
    for (const ring of a.rings) if (pointInRing(ring, x, z)) ins = !ins;
    if (ins) return true;
  }
  return false;
}

function openGround(x, z, r = 1) {
  if (heightAt(x, z) < WATER_LEVEL + 0.3 || physics.buildingAt(x, z)) return false;
  if (wetAreas.some((a) => x >= a.minx && x <= a.maxx && z >= a.minz && z <= a.maxz && a.rings.reduce((ins, ring) => (pointInRing(ring, x, z) ? !ins : ins), false))) return false;
  probe.set(x, heightAt(x, z) + GROUND, z);
  physics.resolve(probe, r, 1.7);
  return Math.abs(probe.x - x) + Math.abs(probe.z - z) < 1e-4;
}

function pickSpawn() {
  const s = SPAWNS[Math.floor(Math.random() * SPAWNS.length)] || { x: transit.at[0], z: transit.at[1], label: transit.stop.name };
  const reach = s.size ? Math.sqrt(s.size) * 0.5 : 4;
  const eye = new THREE.Vector3(), aim = new THREE.Vector3(s.x, heightAt(s.x, s.z) + GROUND + 3, s.z);
  for (let i = 0; i < 60; i++) {
    const a = Math.random() * Math.PI * 2, r = reach + 8 + Math.random() * 18;
    const x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r;
    if (!openGround(x, z, 1.2)) continue;
    eye.set(x, heightAt(x, z) + GROUND + 1.6, z);
    if ((1 - physics.segmentBlocked(eye, aim)) * r > reach + 2) continue;
    return { x, z, heading: Math.atan2(s.x - x, s.z - z), label: s.label };
  }
  return { x: s.x, z: s.z + reach + 8, heading: Math.PI, label: s.label };
}

const transit = new Transit({ scene, player: null, mapImage, sound, open: openGround, busy: () => interiors.inside || fishing.equipped || clubs.busy || seats.sitting });
addPlace(transit.place);
places.sort((a, b) => a.name.localeCompare(b.name));
const SWIM_Y = WATER_LEVEL - 1.1;
const MAX_MOVE = 0.3;
const savedAt = store.get(district.spot, null);
const resumeAt = takeResume() || (savedAt && [savedAt.x, savedAt.z, savedAt.heading].every(Number.isFinite) ? savedAt : null);
const spawnAt = transit.arrival() || (resumeAt && openGround(resumeAt.x, resumeAt.z) ? resumeAt : pickSpawn());
const P = {
  pos: new THREE.Vector3(spawnAt.x, heightAt(spawnAt.x, spawnAt.z) + GROUND, spawnAt.z),
  vel: new THREE.Vector3(),
  heading: spawnAt.heading,
  grounded: true,
  crouch: 0,
  slide: 0,
  riding: false,
  climbing: false,
  swimming: false,
  air: 0,
  groundY: 0,
  onTerrain: true,
  kind: 'pave',
  water: null,
  vis: 0,
  dip: 0,
  dipV: 0,
  splashClock: 0,
};
transit.ctx.player = P;
const cam = { yaw: spawnAt.heading + Math.PI, pitch: 0.28, view: 0, shoulder: 1, fpView: false, ads: 0, lastMouse: 0 };
const VIEWS = [
  { name: 'Close', dist: 4.2, side: 0.55 },
  { name: 'Wide', dist: 8.5, side: 0.2 },
  { name: 'Drone', dist: 32, side: 0, minPitch: 0.75 },
  { name: 'First person', fp: true },
];

const savedLook = store.get('look', null);
const avatar = new Avatar({ ...(savedLook || randomLook()), name: savedLook?.name && savedLook.name !== 'Thunderbird' ? savedLook.name : randomName() });
if (avatar.look.name !== savedLook?.name) store.set('look', avatar.look);
scene.add(avatar.root);
const bikeMesh = makeBike();
scene.add(bikeMesh);
bikeMesh.rotation.order = 'YXZ';
const bike = { pos: new THREE.Vector3(spawnAt.x, 0, spawnAt.z).addScaledVector(right(spawnAt.heading), 1.6), heading: spawnAt.heading, speed: 0, lean: 0, pitch: 0 };
bike.pos.y = heightAt(bike.pos.x, bike.pos.z) + GROUND;
physics.resolve(bike.pos, 0.6, 1.2);
const paintball = new Paintball({
  scene, camera, canvas, cam, player: P, avatar, physics, buildings: world.buildings, roads: data.roads, areas: data.areas, open: openGround, crowd: world.crowd, sound, toast,
  look: () => avatar.look,
  aimMode: () => settings.aim,
  state: () => state,
  resume: () => setState('play'),
  respawn: () => {
    const s = pickSpawn();
    teleport(s.x, s.z, true);
    P.heading = s.heading;
    cam.yaw = s.heading + Math.PI;
    return s.label;
  },
});

world.crowd.attach({ paintball, physics, sound });

const beaconMat = new THREE.MeshBasicMaterial({ color: '#f2a900', transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
const beacons = HOP.map((c) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 90, 20, 1, true), beaconMat);
  m.position.set(c.x, heightAt(c.x, c.z) + 45, c.z);
  m.visible = false;
  scene.add(m);
  return m;
});

let state = 'intro';
let menuOpen = false, mapOpen = false, bookOpen = false, handbookOpen = false;
let handbook = null;
let stateAt = 0;
const keys = new Set();
let jumpPressed = false;
let crouchPressed = false;
let weather = { label: 'Checking the sky…', kind: 'cloudy', temp: null };
let toastTimer = 0;
const run = { active: false, start: 0, done: new Set(), holdStart: null, best: store.get('hopBest', null), finishedAt: 0 };

function toast(text, ms = 2600) {
  const el = $('toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

onWallet((cents, gain, source) => { if (gain > 0 && source !== 'shop') toast('+' + money(gain) + ' on your meal plan · ' + money(cents) + ' total', 2200); });

function chime(notes) {
  sound.chime(notes);
}

const mp = new Multiplayer({ scene, look: avatar.look, enabled: settings.multiplayer, chat: settings.chat, toast, onChatClose: () => { if (state === 'play' && !menuOpen && !mapOpen && !bookOpen) lockPointer(); } });
const net = mp.net;
paintball.attachNet(net, mp.players);
const hud = new Hud({ mp, player: P, avatar, settings, save: () => store.set('settings', settings), state: () => state, camera, locate: locatePeer, mark: markPeer, lock: () => { if (state === 'play' && !menuOpen && !mapOpen && !bookOpen) lockPointer(); } });
const waypoints = new Waypoints({ scene, camera, player: P, ground: heightAt, sound, toast, load: store.get('waypoints', []), save: (list) => store.set('waypoints', list) });
const fishing = new Fishing({ renderer, panel: (open) => setState('play', open ? 'book' : ''), scene, camera, canvas, cam, player: P, avatar, interiors, paintball, sound, toast, net, chat: mp.chat, players: mp.players, mapImage, areas: data.areas, hour: () => hourSetting(), weather: () => weatherKind(), state: () => state, look: () => avatar.look });
const fungi = new Fungi({ scene, player: P, interiors, physics, surface, sound, net, chat: mp.chat, areas: data.areas, roads: data.roads, trees: data.trees, weather: () => weatherKind(), interact: () => K.hint('interact') });
const farming = new Farming({ scene, player: P, interiors, physics, surface, trees: data.trees, open: openGround, sound, toast, net, chat: mp.chat, weather: () => weatherKind(), busy: () => clubs.busy || fishing.equipped || paintball.active || seats.sitting || !!seats.prompt || !!P.driving || vehicleFirst(), spawnWine: (spawn) => fungi.spawnCultivated(spawn), resume: () => lockPointer(), interactHint: () => K.hint('interact'), plantHint: () => K.hint('plant') });
const seats = new Seats({ player: P, avatar, physics, interiors, paintball, sound, state: () => state, get clubs() { return clubs; }, get fishing() { return fishing; }, vehicleDist: () => drive.dist, bikeNear: () => Math.hypot(bike.pos.x - P.pos.x, bike.pos.z - P.pos.z) < 2.8 && Math.abs(bike.pos.y - P.pos.y) < 1.5 });
const clubs = UBC ? new Clubs({ scene, camera, player: P, paintball, fishing, sound, toast, net, chat: mp.chat, mapImage, state: () => state, yields: () => !!P.driving || vehicleFirst(), avatar, cam, interiors, hour: hourSetting, dress: updateLook }) : { busy: false, prompt: '', materials: [], ctx: {}, releasedPointer: () => false, update() {} };
const farm = UBC ? new Farm({ plan: farmPlan, world, scene, player: P, interiors, sound, toast, state: () => state, busy: () => clubs.busy || fishing.equipped || paintball.active || seats.sitting || !!seats.prompt || !!P.driving || vehicleFirst(), bikeNear: () => !P.riding && Math.hypot(bike.pos.x - P.pos.x, bike.pos.z - P.pos.z) < 2.8 && Math.abs(bike.pos.y - P.pos.y) < 1.5 }) : { prompt: '', materials: [], update() {} };
const shops = UBC ? new Shops({ scene, camera, player: P, open: openGround, mapImage, sound, hour: hourSetting, weather: () => weatherKind(), state: () => state, resume: () => lockPointer(), busy: () => clubs.busy || fishing.equipped || paintball.active || seats.sitting || farming.open || !!P.driving }) : { open: false, prompt: '', materials: [], act: () => false, update() {} };
const trials = UBC ? new TimeTrials({
  scene, player: P, bike, sound, toast, net, chat: mp.chat, mapImage, state: () => state, active: () => state === 'play' && !menuOpen, hopActive: () => run.active,
  driving: () => (P.driving ? (P.driving.it.T.cls) : null),
  fun: { get: () => settings.fun, force: (on) => { settings.fun = on; syncMenu(); }, restore: (on) => setOption('fun', on) },
}) : { prompt: '', result: null, materials: [], checkpoints: () => null, panel: () => false, press: () => false, release() {}, update() {} };
dismissable($('toast'), undefined, false);
dismissable($('run'), () => { if (trials.result) trials.result.until = 0; run.finishedAt = 0; $('run').hidden = true; });
const drive = new Driving({
  player: P, avatar, physics, paintball, sound, toast, vehicles: world.vehicles, bounds: data.bounds, wet: inWater, open: (x, z) => !inWater(x, z),
  busy: () => interiors.inside || fishing.equipped || clubs.busy || seats.sitting,
  people: (fn) => world.crowd.each(fn),
  riders,
  send: (type, data) => net.send(type, data),
  onEnter: () => {
    if (!run.active) return;
    run.active = false;
    run.finishedAt = 0;
    toast('Fountain hop cancelled. Hop on foot or by bike.', 2200);
  },
});
net.on('veh', (d) => drive.placed(d));
let spot = null;
const saveSpot = () => { if (spot) store.set(district.spot, spot); };
setInterval(() => {
  if (state === 'play' && P.grounded && !P.driving && !P.seat && !P.swimming && !interiors.inside && openGround(P.pos.x, P.pos.z)) spot = { x: Math.round(P.pos.x * 10) / 10, z: Math.round(P.pos.z * 10) / 10, heading: Math.round(P.heading * 100) / 100 };
  saveSpot();
}, 2000);
addEventListener('pagehide', saveSpot);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveSpot(); });
const bikeDist = () => Math.hypot(bike.pos.x - P.pos.x, bike.pos.z - P.pos.z);
const vehicleFirst = () => !P.riding && drive.dist < Infinity && !(bikeDist() < 2.8 && bikeDist() < drive.dist);

function setState(next, panel = '') {
  if (next !== state) keys.clear();
  state = next;
  stateAt = performance.now();
  menuOpen = next === 'play' && panel === 'menu';
  mapOpen = next === 'play' && panel === 'map';
  bookOpen = next === 'play' && panel === 'book';
  handbookOpen = next === 'play' && panel === 'handbook';
  $('menu').hidden = !menuOpen;
  document.body.classList.toggle('menu-open', menuOpen);
  $('map').hidden = !mapOpen;
  document.body.classList.toggle('map-open', mapOpen);
  fishing.book.show(bookOpen);
  handbook?.show(handbookOpen);
  document.body.classList.toggle('book-open', bookOpen || handbookOpen);
  $('character').hidden = next !== 'character';
  $('hud').hidden = next === 'intro';
  $('intro').hidden = next !== 'intro';
  if (next === 'play' && !menuOpen && !mapOpen && !bookOpen && !handbookOpen && !farming.open && !shops.open) lockPointer();
  else if (document.pointerLockElement) document.exitPointerLock();
  if (menuOpen) syncMenu();
}
const setMenu = (open) => { if (state === 'play' && open !== menuOpen) setState('play', open ? 'menu' : ''); };

function lockPointer() {
  if (TOUCH) return;
  try {
    const r = canvas.requestPointerLock?.();
    r?.catch?.(() => {});
  } catch {}
}

document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) {
    if (menuOpen) {
      menuOpen = false;
      $('menu').hidden = true;
      document.body.classList.remove('menu-open');
    }
    return;
  }
  if (killcam.active) return killcam.skip();
  if (mapOpen || bookOpen || handbookOpen) stateAt = performance.now();
  if (state === 'play' && !menuOpen && !mapOpen && !bookOpen && !handbookOpen && !farming.open && !shops.open && !hud.releasedPointer() && !mp.chat.releasedPointer() && !clubs.releasedPointer() && performance.now() - dismissedAt() > 400 && !(document.hasFocus() && dismiss()) && !fishing.release()) setMenu(true);
});
addEventListener('mousedown', (e) => {
  if (!menuOpen || e.target !== canvas) return;
  e.stopPropagation();
  setMenu(false);
}, true);

canvas.addEventListener('click', () => {
  if (state === 'play' && !farming.open && !shops.open && !document.pointerLockElement) lockPointer();
});

let dragLook = null;
canvas.addEventListener('pointerdown', (e) => { if (state === 'play' && !document.pointerLockElement) dragLook = { x: e.clientX, y: e.clientY }; });
addEventListener('pointerup', () => { dragLook = null; });
addEventListener('mousemove', (e) => {
  if (state !== 'play') return;
  let dx = 0, dy = 0;
  if (document.pointerLockElement === canvas) {
    dx = e.movementX; dy = e.movementY;
  } else if (dragLook) {
    dx = e.clientX - dragLook.x; dy = e.clientY - dragLook.y;
    dragLook = { x: e.clientX, y: e.clientY };
  } else return;
  turnCamera(dx, dy);
});

function turnCamera(dx, dy, k = 0.0024) {
  const mag = rig.firstPerson ? Math.max(1, Math.tan((settings.fov * Math.PI) / 360) / Math.tan((camera.fov * Math.PI) / 360)) : 1;
  k /= 1 + 0.8 * (mag - 1);
  cam.yaw -= dx * k;
  cam.pitch = Math.max(paintball.active || rig.firstPerson ? -1.35 : -0.45, Math.min(1.35, cam.pitch + dy * k));
  cam.lastMouse = performance.now();
}

const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);

addEventListener('keydown', (e) => {
  if (!(e.code === 'Escape' || K.is(e, 'dismiss')) || isTyping(e) || state !== 'play' || menuOpen || mapOpen || bookOpen || handbookOpen || farming.open || shops.open || killcam.active) return;
  if (performance.now() - dismissedAt() < 400 || dismiss()) e.stopImmediatePropagation();
}, true);

addEventListener('keydown', (e) => {
  if (isTyping(e)) {
    if (e.code === 'Escape') e.target.blur();
    return;
  }
  if (state === 'character' && e.code === 'Escape') return setState('play', 'menu');
  if (state !== 'play') return;
  if (farming.open) {
    if (e.code === 'Escape') farming.close();
    return;
  }
  if (shops.open) return;
  if (menuOpen && e.code === 'Escape') {
    if (performance.now() - stateAt > 400) setMenu(false);
    return;
  }
  if (mapOpen && (K.is(e, 'map') || e.code === 'Escape')) {
    if (!e.repeat && (K.is(e, 'map') || performance.now() - stateAt > 400)) setState('play');
    return;
  }
  if (bookOpen && (K.is(e, 'book') || e.code === 'Escape')) {
    if (!e.repeat && (K.is(e, 'book') || performance.now() - stateAt > 400)) setState('play');
    return;
  }
  if (handbookOpen && (K.is(e, 'handbook') || e.code === 'Escape')) {
    if (!e.repeat && (K.is(e, 'handbook') || performance.now() - stateAt > 400)) setState('play');
    return;
  }
  if (K.is(e, 'chat') && !e.repeat && mp.openChat()) {
    e.preventDefault();
    keys.clear();
    return;
  }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'AltLeft', 'AltRight'].includes(e.code) || e.altKey) e.preventDefault();
  keys.add(norm(e.code));
  if (e.repeat) return;
  if (e.code === 'Escape') return setMenu(true);
  if (K.is(e, 'jump')) jumpPressed = true;
  if (K.is(e, 'crouch')) crouchPressed = true;
  if (K.is(e, 'interact')) {
    if (P.driving || vehicleFirst()) drive.press();
    else if (!P.riding && transit.act()) return;
    else if (P.riding || bikeDist() < 2.8) toggleBike();
    else if (!interiors.act(P, cam, toast) && !shops.act() && !transit.act() && !fungi.act() && !farming.act()) toggleBike();
  }
  if (K.is(e, 'plant') && !menuOpen && !mapOpen && !bookOpen && !P.driving && !fishing.busy && !clubs.busy && !seats.sitting && !paintball.active) farming.openPicker();
  if (K.is(e, 'bike')) callBike();
  if (K.is(e, 'view')) {
    if (rig.indoors) toast('First person while indoors', 1200);
    else {
      cam.view = (cam.view + 1) % VIEWS.length;
      toast('View: ' + VIEWS[cam.view].name, 1200);
    }
  }
  if (K.is(e, 'shoulder')) cam.shoulder *= -1;
  if (K.is(e, 'map')) openMap();
  if (K.is(e, 'book')) setState('play', 'book');
  if (K.is(e, 'handbook')) setState('play', 'handbook');
  if (K.is(e, 'north')) {
    minimap.northUp = !minimap.northUp;
    store.set('northUp', minimap.northUp);
    toast(minimap.northUp ? 'Minimap: north up' : 'Minimap: heading up', 1200);
  }
  if (K.is(e, 'fps')) setOption('fps', !settings.fps);
  if (K.is(e, 'unstuck')) trav.unstuck();
  if (K.is(e, 'wave')) {
    world.crowd.greet();
    avatar.wave();
    net.send('emote', 'wave');
  }
  if (K.is(e, 'race') && trials.press()) return;
  if (P.driving && K.is(e, 'horn')) drive.horn(true);
  else if (!P.driving && K.is(e, 'race')) pressHop();
});
addEventListener('keyup', (e) => {
  keys.delete(norm(e.code));
  if (e.code === 'AltLeft' || e.code === 'AltRight') e.preventDefault();
  if (K.is(e, 'horn')) drive.horn(false);
  if (K.is(e, 'race')) {
    run.holdStart = null;
    trials.release();
  }
});
addEventListener('blur', () => keys.clear());

function right(h) {
  return new THREE.Vector3(-Math.cos(h), 0, Math.sin(h));
}

function toggleBike() {
  if (P.riding) {
    P.riding = false;
    bike.pos.copy(P.pos);
    bike.heading = P.heading;
    bike.speed = 0;
    scene.add(avatar.root);
    P.pos.addScaledVector(right(P.heading), -0.9);
    physics.resolve(P.pos, 0.4, 1.7);
    return;
  }
  if (P.swimming) return toast('Not while swimming');
  if (Math.hypot(bike.pos.x - P.pos.x, bike.pos.z - P.pos.z) > 2.8 || Math.abs(bike.pos.y - P.pos.y) > 1.5) {
    return toast('Your bike is too far away. Press ' + K.text('bike') + ' to call it.');
  }
  P.riding = true;
  P.pos.copy(bike.pos);
  P.heading = bike.heading;
  bike.speed = 0;
  bikeMesh.add(avatar.root);
  avatar.root.position.set(0, 0.11, -0.2);
  avatar.root.rotation.set(0, 0, 0);
}

function callBike() {
  if (P.riding) return;
  if (P.swimming) return toast('Bikes do not swim');
  bike.pos.copy(P.pos).addScaledVector(right(P.heading), 1.4);
  physics.resolve(bike.pos, 0.6, 1.2);
  bike.pos.y = physics.groundAt(bike.pos.x, bike.pos.z, P.pos.y + 0.5, heightAt(bike.pos.x, bike.pos.z) + GROUND);
  bike.heading = P.heading;
  toast('Your bike is here. Press ' + K.text('interact') + ' to ride.');
}

function teleport(x, z, outside) {
  if (P.driving) drive.exit();
  const pos = new THREE.Vector3(x, heightAt(x, z) + GROUND, z);
  if (outside) {
    for (let i = 0; i < 4; i++) physics.resolve(pos, 2.5, 1.7);
  }
  const floor = Math.max(heightAt(pos.x, pos.z) + GROUND, SWIM_Y);
  pos.y = physics.groundAt(pos.x, pos.z, outside ? floor : 1e4, floor);
  P.pos.copy(pos);
  P.vel.set(0, 0, 0);
  if (P.riding) bike.speed = 0;
  setState('play');
}

function pressHop() {
  if (!HOP.length) return;
  if (run.active) {
    run.holdStart = performance.now();
    return;
  }
  run.active = true;
  run.start = performance.now();
  run.done = new Set();
  run.finishedAt = 0;
  chime([523, 659]);
  toast('Fountain hop! Touch all ' + HOP.length + ' water features as fast as you can.', 3200);
}

function fmtTime(ms) {
  const s = ms / 1000, m = Math.floor(s / 60);
  return m + ':' + (s - m * 60).toFixed(1).padStart(4, '0');
}

function checkHop() {
  if (!run.active) return;
  HOP.forEach((c, i) => {
    if (run.done.has(i)) return;
    if (Math.hypot(c.x - P.pos.x, c.z - P.pos.z) < 9 && P.pos.y < heightAt(c.x, c.z) + GROUND + 15) {
      run.done.add(i);
      chime([659, 784, 988]);
      toast(c.label + ' · ' + run.done.size + '/' + HOP.length, 1800);
    }
  });
  if (run.done.size === HOP.length) {
    const t = performance.now() - run.start;
    run.active = false;
    run.finishedAt = performance.now();
    run.final = t;
    const record = run.best == null || t < run.best;
    if (record) { run.best = t; store.set('hopBest', t); }
    chime([523, 659, 784, 1047]);
    toast('Fountain hop done in ' + fmtTime(t) + (record ? ' · new best!' : ' · best ' + fmtTime(run.best)), 5000);
  }
}

function updateHop() {
  if (trials.panel()) return;
  const panel = $('run');
  const visible = run.active || (run.finishedAt && performance.now() - run.finishedAt < 8000);
  panel.hidden = !visible;
  panel.toggleAttribute('data-live', run.active);
  beacons.forEach((b, i) => { b.visible = run.active && !run.done.has(i); });
  if (!visible) return;
  $('run-name').textContent = 'Fountain hop';
  if (run.active) {
    if (run.holdStart) {
      const p = (performance.now() - run.holdStart) / 1000;
      $('giveup-bar').style.width = Math.min(100, p * 100) + '%';
      if (p >= 1) {
        run.active = false;
        run.holdStart = null;
        run.finishedAt = 0;
        toast('Fountain hop abandoned');
      }
    } else {
      $('giveup-bar').style.width = '0%';
    }
  }
  $('run-time').textContent = fmtTime(run.active ? performance.now() - run.start : run.final || 0);
  $('run-list').innerHTML = HOP.map((c, i) => '<li class="' + (run.done.has(i) ? 'done' : '') + '">' + c.label + '</li>').join('');
  $('run-foot').textContent = run.active ? 'Hold ' + K.text('race') + ' to give up' : run.best != null ? 'Best ' + fmtTime(run.best) : '';
}

const lerpAngle = (a, b, t) => {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
};

function riders(fn) {
  for (const p of mp.net.peers.values()) {
    const s = p.state;
    if (!s || s.mode === 'drive' || s.mode === 'sit') continue;
    const body = s.mode === 'ride' ? RIDER : PERSON;
    fn(s.x, s.y, s.z, s.vx || 0, s.vz || 0, body.r, body.mass);
  }
}

const struck = new Set();
function knocks() {
  if (P.driving || P.seat) return;
  const body = P.riding ? RIDER : PERSON, me = { m: body.mass, vx: P.vel.x, vz: P.vel.z };
  struck.clear();
  world.vehicles.near(P.pos.x, P.pos.z, (it) => {
    if (struck.has(it) || P.pos.y < it.y - 1 || P.pos.y > it.y + it.T.H) return;
    struck.add(it);
    const loose = drive.loose.get(it.slot);
    if (!loose && !it.driver) return;
    const c = boxContact(it, P.pos.x, P.pos.z, body.r + 0.08);
    if (!c) return;
    const car = { m: it.T.mass, I: it.T.inertia, vx: loose ? loose.vx : it.vx || 0, vz: loose ? loose.vz : it.vz || 0, w: loose ? loose.spin : 0, rx: c.cx - it.x, rz: c.cz - it.z };
    impulse(me, car, c.nx, c.nz, 0.1);
    if (loose) Object.assign(loose, { vx: car.vx, vz: car.vz, spin: car.w });
  });
  riders((x, y, z, vx, vz, r, m) => {
    const dx = P.pos.x - x, dz = P.pos.z - z, d = Math.hypot(dx, dz), depth = body.r + r - d;
    if (depth <= 0 || d < 1e-4 || Math.abs(P.pos.y - y) > 1.6) return;
    const nx = dx / d, nz = dz / d, share = m / (m + body.mass);
    P.pos.x += nx * depth * share;
    P.pos.z += nz * depth * share;
    impulse(me, { m, vx, vz }, nx, nz, 0.1);
  });
  const dx = me.vx - P.vel.x, dz = me.vz - P.vel.z, dv = Math.hypot(dx, dz);
  if (dv < 0.05) return;
  if (P.riding) {
    if (dv < 5) {
      bike.speed += dx * Math.sin(P.heading) + dz * Math.cos(P.heading);
      return;
    }
    trav.bail();
    trav.stun = 0;
  }
  P.vel.x += dx;
  P.vel.z += dz;
  if (dv < 3) return;
  P.vel.y = Math.max(P.vel.y, Math.min(7, dv * 0.4));
  P.pos.y += 0.05;
  P.grounded = false;
  P.air = Math.max(P.air, 0.15);
  sound.land?.(Math.min(1, dv / 10), 'indoor');
}

const slopeN = new THREE.Vector3();
function step(dt) {
  const playing = state === 'play' && !fishing.busy && !farming.open && !shops.open && !killcam.active;
  const k = keys;
  const stick = playing && touch ? touch.move : { x: 0, y: 0, sprint: false };
  const fwdIn = playing ? THREE.MathUtils.clamp((K.held(k, 'forward') ? 1 : 0) - (K.held(k, 'back') ? 1 : 0) + stick.y, -1, 1) : 0;
  const sideIn = playing ? THREE.MathUtils.clamp((K.held(k, 'right') ? 1 : 0) - (K.held(k, 'left') ? 1 : 0) + stick.x, -1, 1) : 0;
  const sprint = playing && (K.held(k, 'sprint') || stick.sprint);
  const jumpHeld = playing && K.held(k, 'jump');
  const crouchHeld = playing && K.held(k, 'crouch');
  const prevX = P.pos.x, prevZ = P.pos.z, prevY = P.pos.y;
  const onTerrain = P.grounded && P.onTerrain && !interiors.inside;
  const feel = SURFACES[P.kind] || SURFACES.pave;
  const steep = (onTerrain && slopeAt(P.pos.x, P.pos.z, slopeN).y < 0.74) || (P.grounded && !P.onTerrain && !interiors.inside && (physics.roofNormal(P.pos.x, P.pos.z, P.pos.y, slopeN)?.y ?? 1) < 0.71);
  trav.posture(dt, crouchPressed && playing, crouchHeld);
  crouchPressed = false;
  if (seats.hold(dt, fwdIn !== 0 || sideIn !== 0 || jumpPressed)) return;
  if (drive.step(dt, fwdIn, sideIn, jumpHeld)) {
    jumpPressed = false;
    return;
  }

  if (P.riding) {
    P.sprinting = false;
    const fx = Math.sin(P.heading), fz = Math.cos(P.heading);
    const grade = onTerrain ? (heightAt(P.pos.x + fx, P.pos.z + fz) - heightAt(P.pos.x - fx, P.pos.z - fz)) / 2 : 0;
    const max = (sprint ? 21 : 13) * 1.35 * THREE.MathUtils.clamp(1 - grade * 2.5, steep && grade > 0 ? 0 : 0.3, 1.5) * feel.bike;
    if (P.grounded) {
      if (fwdIn > 0) bike.speed = Math.min(Math.max(bike.speed, max), bike.speed + 7.5 * dt);
      else if (fwdIn < 0) bike.speed = Math.max(-3, bike.speed - 14 * dt);
      else bike.speed *= Math.exp(-feel.roll * dt);
      bike.speed -= 7.8 * (grade / Math.hypot(1, grade)) * dt;
      if (bike.speed > max) bike.speed = Math.max(max, bike.speed - 6 * dt);
    }
    const turn = 1.9 * Math.min(1, 0.35 + Math.abs(bike.speed) / 6) * (bike.speed < -0.1 ? -1 : 1) * (P.grounded ? 1 : 0.3);
    P.heading -= sideIn * turn * dt;
    P.vel.x = Math.sin(P.heading) * bike.speed;
    P.vel.z = Math.cos(P.heading) * bike.speed;
    bike.lean += (-sideIn * Math.min(1, Math.abs(bike.speed) / 8) * 0.32 - bike.lean) * (1 - Math.exp(-6 * dt));
  } else {
    const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
    let wx = -sy * fwdIn + cy * sideIn, wz = -cy * fwdIn - sy * sideIn;
    const len = Math.hypot(wx, wz), push = Math.min(1, len);
    if (len > 0) { wx /= len; wz /= len; }
    const grade = onTerrain && len > 0 ? (heightAt(P.pos.x + wx, P.pos.z + wz) - heightAt(P.pos.x - wx, P.pos.z - wz)) / 2 : 0;
    const slope = grade > 1.2 ? 0 : grade > 0 ? 1 / (1 + grade * 1.6) : 1 + Math.min(0.15, -grade * 0.4);
    const speed = P.swimming ? (sprint ? 3.6 : 2.2) : (trav.crouched ? CROUCH_SPEED : sprint ? trav.gait.sprint : trav.gait.walk) * slope * feel.walk;
    let tx = wx * speed * push, tz = wz * speed * push;
    P.sprinting = sprint && len > 0 && !P.swimming && !trav.crouched;
    const a = P.swimming || P.climbing ? 1 - Math.exp(-14 * dt) : P.grounded ? 1 - Math.exp(-(steep ? 2 : feel.grip) * dt) : len > 0 ? 1 - Math.exp(-1.5 * dt) : 0;
    if (steep && !P.swimming && !trav.slide) {
      const hl = Math.hypot(slopeN.x, slopeN.z), dx = slopeN.x / hl, dz = slopeN.z / hl;
      const up = Math.min(0, tx * dx + tz * dz), pull = 22 * (hl - 0.3 * slopeN.y) * slopeN.y * dt;
      tx -= up * dx;
      tz -= up * dz;
      P.vel.x += dx * pull;
      P.vel.z += dz * pull;
    }
    if (trav.slide && (P.grounded || P.air < 0.12)) trav.slideStep(dt, wx, wz, len > 0, onTerrain ? slopeN : null);
    else if (trav.rolling && P.grounded && !P.swimming && !P.riding) trav.rollStep(dt);
    else if (!P.grounded && !P.swimming && !P.climbing) trav.steer(dt, tx, tz, len > 0);
    else {
      P.vel.x += (tx - P.vel.x) * a;
      P.vel.z += (tz - P.vel.z) * a;
    }
    if (paintball.active || fishing.equipped) P.heading = lerpAngle(P.heading, cam.yaw + Math.PI, 1 - Math.exp(-18 * dt));
    else if (len > 0 && !trav.slide) P.heading = lerpAngle(P.heading, Math.atan2(wx, wz), 1 - Math.exp(-12 * dt));
  }

  if (trav.mantleStep(dt)) jumpPressed = false;
  else trav.move(dt, jumpPressed, jumpHeld, playing, fwdIn);
  jumpPressed = false;

  const radius = P.riding ? 0.5 : 0.36, sub = Math.min(8, Math.ceil((Math.hypot(P.vel.x, P.vel.z) * dt) / MAX_MOVE) || 1);
  let hit = null;
  for (let i = 0; i < sub; i++) {
    P.pos.x += (P.vel.x * dt) / sub;
    P.pos.z += (P.vel.z * dt) / sub;
    P.pos.y += (P.vel.y * dt) / sub;
    P.pos.x = Math.max(minX + 5, Math.min(maxX - 5, P.pos.x));
    P.pos.z = Math.max(minZ + 5, Math.min(maxZ - 5, P.pos.z));
    hit = physics.resolve(P.pos, radius, P.riding ? 1.7 : trav.height()) || hit;
  }
  knocks();
  trav.contact(dt, hit, fwdIn);
  trav.reach(hit, fwdIn, sideIn);
  if (hit && P.riding) bike.speed *= 0.5;

  let ground = physics.groundAt(P.pos.x, P.pos.z, Math.max(P.pos.y, prevY), heightAt(P.pos.x, P.pos.z));
  if (P.riding && ground < WATER_LEVEL - 0.35) {
    P.pos.x = prevX;
    P.pos.z = prevZ;
    bike.speed = 0;
    toast('That is the Pacific. Your bike stays dry.', 1500);
    ground = physics.groundAt(P.pos.x, P.pos.z, P.pos.y, heightAt(P.pos.x, P.pos.z));
  }
  const wasGrounded = P.grounded;
  const terrain = ground === heightAt(P.pos.x, P.pos.z);
  let landed = 0;
  if (ground > SWIM_Y) {
    P.swimming = false;
    const gap = P.pos.y - ground;
    if (gap <= 0 || (wasGrounded && gap < 0.03 && P.vel.y < 1)) {
      const soft = !wasGrounded && trav.touchdown(terrain ? slopeAt(P.pos.x, P.pos.z, slopeN) : null);
      const hs = Math.hypot(P.vel.x, P.vel.z);
      if (!wasGrounded && P.vel.y < -3) {
        landed = -P.vel.y;
        if (!soft) P.dipV += Math.min(3, landed * 0.2);
        if (P.riding && landed > 9) bike.speed *= 0.85;
      }
      let vy = 0;
      if (terrain) {
        slopeAt(P.pos.x, P.pos.z, slopeN);
        vy = -(slopeN.x * P.vel.x + slopeN.z * P.vel.z) / slopeN.y;
      } else if (wasGrounded && !P.onTerrain) {
        const dh = ground - P.groundY;
        if (dh < 0 && -dh <= Math.min(0.2, Math.hypot(P.pos.x - prevX, P.pos.z - prevZ) * 1.2)) vy = dh / dt;
      }
      P.vel.y = THREE.MathUtils.clamp(vy, -3 * hs, 3 * hs);
      P.pos.y = ground;
      P.grounded = true;
      P.air = 0;
    } else {
      P.grounded = false;
    }
  } else {
    P.grounded = false;
    if (P.pos.y <= SWIM_Y) {
      P.pos.y = SWIM_Y;
      P.vel.y = Math.max(0, P.vel.y);
      if (!P.swimming) toast('Splash. Welcome to the Salish Sea.', 1800);
      P.swimming = true;
    } else {
      P.swimming = false;
    }
  }
  if (P.grounded) {
    P.groundY = ground;
    P.onTerrain = terrain;
  } else {
    P.air += dt;
    P.onTerrain = false;
  }

  if (P.grounded || P.swimming) {
    const pool = physics.waterAt(P.pos.x, P.pos.z);
    let vis = 0;
    P.water = null;
    if (P.swimming) {
      P.kind = 'water';
      P.water = WATER_LEVEL;
    } else if (interiors.inside) P.kind = 'indoor';
    else if (pool != null && P.pos.y < pool) {
      P.kind = 'water';
      P.water = pool;
    } else if (P.onTerrain) {
      const c = surface.at(P.pos.x, P.pos.z);
      P.kind = c.kind;
      vis = c.y;
      if (c.kind === 'water') P.water = c.top;
    } else P.kind = 'pave';
    P.vis += (vis - P.vis) * (1 - Math.exp(-12 * dt));
  }
  P.dipV += (-90 * P.dip - 16 * P.dipV) * dt;
  P.dip += P.dipV * dt;
  const hs = Math.hypot(P.vel.x, P.vel.z);
  if (landed) {
    sound.land(Math.min(1, landed / 14), P.kind);
    if (P.water != null) splash.burst(P.pos.x, P.water, P.pos.z, 18, Math.min(2, 0.8 + landed * 0.08));
  }
  P.splashClock -= dt;
  if (P.water != null && P.grounded && hs > 0.8 && P.splashClock <= 0) {
    P.splashClock = P.riding ? 0.09 : Math.max(0.27, 0.72 / hs);
    splash.burst(P.pos.x, P.water, P.pos.z, P.riding ? 5 : 9, 0.5 + Math.min(hs, 14) * 0.08);
  }
  splash.update(dt);
  trav.guard();
  trav.spin(dt, wasGrounded);

  checkHop();
  const mode = P.riding ? 'ride' : P.climbing || trav.mantle ? 'climb' : P.swimming ? 'swim' : !P.grounded && P.air > 0.12 ? 'air' : hs > 0.3 ? 'walk' : 'idle';
  avatar.animate(dt, mode, P.riding ? Math.abs(bike.speed) : trav.slide ? 0 : hs, { crouch: P.crouch, slide: P.slide, flip: trav.bodyFlip, tuck: P.riding ? 0 : trav.tuck, mantle: trav.mantle ? Math.max(0.01, trav.mantle.k) : 0, vy: P.vel.y, vel: P.vel, hold: Math.max(paintball.held?.hold || 0, fishing.hold), bike: P.riding ? bikeMesh : null, lean: bike.lean, pedal: P.riding ? fwdIn > 0 && bike.speed > 0.3 : undefined });

  if (P.riding) {
    bike.pos.copy(P.pos);
    bike.heading = P.heading;
  } else {
    avatar.root.position.copy(P.pos);
    avatar.root.position.y += P.vis;
    avatar.root.rotation.set(0, P.heading, 0);
    bike.lean *= 0.9;
    bike.pos.y = Math.max(bike.pos.y - 9 * dt, physics.groundAt(bike.pos.x, bike.pos.z, bike.pos.y, Math.max(heightAt(bike.pos.x, bike.pos.z), WATER_LEVEL - 0.3)));
  }
  const bx = Math.sin(bike.heading), bz = Math.cos(bike.heading);
  let pitch, by = bike.pos.y + (P.riding ? P.vis : 0);
  if (!P.riding || P.grounded) {
    const top = bike.pos.y + 0.4, low = bike.pos.y - 0.45;
    const wheelY = (x, z) => {
      const h = heightAt(x, z), g = physics.groundAt(x, z, top, h);
      return Math.max(low, g === h ? g + surface.at(x, z).y : g);
    };
    const yf = wheelY(bike.pos.x + bx * 0.52, bike.pos.z + bz * 0.52), yr = wheelY(bike.pos.x - bx * 0.52, bike.pos.z - bz * 0.52);
    pitch = -Math.atan2(yf - yr, 1.04);
    by = P.riding ? Math.max(by, (yf + yr) / 2) : (yf + yr) / 2;
  } else {
    pitch = THREE.MathUtils.clamp(-Math.atan2(P.vel.y, Math.max(2, Math.abs(bike.speed))) * 0.7, -0.6, 0.6);
  }
  bike.pitch += (pitch - bike.pitch) * (1 - Math.exp(-(P.riding && !P.grounded ? 5 : 20) * dt));
  bikeMesh.position.set(bike.pos.x, by + 0.015, bike.pos.z);
  bikeMesh.rotation.set(bike.pitch + trav.bikeFlip, bike.heading, P.riding ? bike.lean : 0.12);
  trav.pivot(bikeMesh);
  for (const w of bikeMesh.userData.wheels) w.rotation.x += (P.riding ? bike.speed : 0) * dt / 0.34;
}

const trav = new Traverse({ scene, data, physics, interiors, sound, avatar, paintball, settings, keys, canvas, player: P, dismount: toggleBike, indoors: () => interiors.inside, teleport: (x, z) => teleport(x, z, true), state: () => state });
handbook = new Handbook({ places, player: P, bike, trav, close: () => setState('play'), toast, locate: (p) => { openMap(); fullMap.focus(p); } });
trav.ctx.onAward = (name) => handbook.move(name);
Object.assign(clubs.ctx, { bike, trav, keys, hour: hourSetting, lock: lockPointer });
const killcam = new Killcam({
  scene, cam, player: P, avatar, paintball, trav, physics, net, players: mp.players, settings, baseFov: BASE_FOV,
  allowed: () => state === 'play' && !P.driving && !clubs.busy && !paintball.loan,
  done: () => paintball.comeBack(),
});
paintball.killcam = killcam;
const rig = new CameraRig({ camera, cam, views: VIEWS, player: P, bike, avatar, vehicles: world.vehicles, physics, interiors, paintball, killcam, settings, baseFov: BASE_FOV, state: () => state, flip: () => trav.bodyFlip, rolling: () => trav.kind === 'roll' });
new ControlsPanel($('keybinds'));
refreshKeys();
const touch = TOUCH ? new TouchControls({ cam, paintball, fishing, sound, toast, fun: () => settings.fun, look: turnCamera, state: () => state, menuOpen: () => menuOpen, setMenu, openMap }) : null;

const labelEls = Array.from({ length: 14 }, () => {
  const el = document.createElement('div');
  el.className = 'label';
  $('labels').appendChild(el);
  return el;
});
const labelPicks = [];
let lastPick = 0;
const proj = new THREE.Vector3();
const buildingLabels = world.labels.map((l) => ({ ...l, range: 150, kind: 'building' }));
const poiLabels = data.pois.filter((p) => p.n).map((p) => ({ name: p.n, x: p.x, y: heightAt(p.x, p.z) + GROUND + 4, z: p.z, range: 80, kind: 'poi' }));
const labelDist = new Float64Array(buildingLabels.length + poiLabels.length);
const byDist = (a, b) => labelDist[a] - labelDist[b];
const nearLabels = [], nearPois = [];
function updateLabels(now) {
  if (now - lastPick > 250) {
    lastPick = now;
    nearLabels.length = nearPois.length = labelPicks.length = 0;
    const range = cam.view === 2 ? 280 : 150, n = buildingLabels.length;
    for (let i = 0; i < n; i++) {
      const l = buildingLabels[i];
      l.range = range;
      labelDist[i] = Math.hypot(l.x - P.pos.x, l.z - P.pos.z);
      if (labelDist[i] < range) nearLabels.push(i);
    }
    for (let i = 0; i < poiLabels.length; i++) {
      const p = poiLabels[i];
      labelDist[n + i] = Math.hypot(p.x - P.pos.x, p.z - P.pos.z);
      if (labelDist[n + i] < p.range) nearPois.push(i);
    }
    nearLabels.sort(byDist);
    nearPois.sort((a, b) => labelDist[n + a] - labelDist[n + b]);
    if (nearPois.length > 4) nearPois.length = 4;
    for (let i = 0; i < nearLabels.length && i < labelEls.length - nearPois.length; i++) labelPicks.push(buildingLabels[nearLabels[i]]);
    for (const i of nearPois) labelPicks.push(poiLabels[i]);
  }
  const W = innerWidth, H = innerHeight;
  for (let i = 0; i < labelEls.length; i++) {
    const el = labelEls[i], l = labelPicks[i];
    const fade = l ? Math.min(1, (l.range - Math.hypot(l.x - P.pos.x, l.z - P.pos.z)) / (l.range * 0.35)) : 0;
    let show = !(fade <= 0.01 || state === 'intro' || interiors.inside);
    if (show) {
      proj.set(l.x, l.y, l.z).project(camera);
      show = !(proj.z > 1 || Math.abs(proj.x) > 1.1 || Math.abs(proj.y) > 1.1);
    }
    if (el.shown !== show) {
      el.shown = show;
      el.style.display = show ? 'block' : 'none';
    }
    if (!show) continue;
    if (el.name !== l.name) {
      el.name = l.name;
      el.textContent = l.name;
    }
    if (el.kind !== l.kind) {
      el.kind = l.kind;
      el.className = 'label ' + l.kind;
    }
    const x = Math.round((proj.x + 1) / 2 * W), y = Math.round((1 - proj.y) / 2 * H), o = Math.round(fade * 50) / 50;
    if (x !== el.px || y !== el.py) {
      el.px = x;
      el.py = y;
      el.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-100%)';
    }
    if (o !== el.po) {
      el.po = o;
      el.style.opacity = o;
    }
  }
}

let lastLocate = 0;
let musicZone = 'campus';
function zoneAt(x, z, name) {
  if (interiors.inside) return 'interior';
  const c = surface.at(x, z);
  if (P.swimming || c.kind === 'sand' || (c.kind === 'water' && !c.t)) return 'beach';
  if (c.kind === 'dirt' || /Pacific Spirit|Forest|Woods/.test(name || '')) return 'forest';
  if (c.t === 'plaza' || /Nest|Student Union/.test(physics.nearestNamed(x, z, 40)?.name || '')) return 'plaza';
  return 'campus';
}

function updateLocation(now) {
  if (now - lastLocate < 300) return;
  lastLocate = now;
  const x = P.pos.x, z = P.pos.z;
  let name = null, sub = '';
  const room = interiors.locate(P.pos);
  if (room) ({ name, sub } = room);
  const under = physics.buildingAt(x, z);
  if (under && P.pos.y >= physics.surfaceAt(under, x, z) - 0.7 && under.name) {
    name = under.name;
    sub = 'Rooftop';
  }
  if (!name && P.swimming) { name = 'Salish Sea'; sub = 'Swimming'; }
  if (!name) {
    const shop = world.storefronts.near(x, z, 7);
    if (shop) { name = shop.shop.n; sub = 'Nearby · ' + SHOP_LABELS[shop.shop.t]; }
  }
  if (!name) {
    const nb = physics.nearestNamed(x, z, 22);
    if (nb) { name = nb.name; sub = 'Nearby'; }
  }
  if (!name) {
    const area = world.namedAreas.find((a) => x >= a.minx && x <= a.maxx && z >= a.minz && z <= a.maxz && a.rings.reduce((ins, r) => (pointInRing(r, x, z) ? !ins : ins), false));
    if (area) { name = area.name; sub = { park: 'Park', garden: 'Garden', pitch: 'Field', sand: 'Beach', wood: 'Forest', water: 'Water' }[area.kind] || 'Area'; }
  }
  if (!name) {
    let best = 16, road = null;
    for (const r of world.namedRoads) {
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az;
        if (Math.abs(ax - x) > 400 && Math.abs(ax - x) > 400) continue;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        const d = Math.hypot(x - ax - t * dx, z - az - t * dz);
        if (d < best) { best = d; road = r; }
      }
    }
    if (road) { name = road.n; sub = 'Street'; }
  }
  musicZone = zoneAt(x, z, name);
  $('location-name').textContent = name || district.name;
  $('location-sub').textContent = name ? sub : district.sub;
}

function updatePrompt() {
  const el = $('prompt');
  let html = '';
  if (state === 'play') {
    if (P.driving) html = trials.prompt || drive.prompt;
    else if (P.riding) html = trials.prompt || K.hint('interact') + ' Get off';
    else if (seats.sitting) html = seats.prompt;
    else if (fishing.equipped) html = fishing.prompt;
    else if (vehicleFirst()) html = drive.prompt;
    else if (transit.prompt) html = transit.prompt;
    else if (Math.hypot(bike.pos.x - P.pos.x, bike.pos.z - P.pos.z) < 2.8 && Math.abs(bike.pos.y - P.pos.y) < 1.5) html = K.hint('interact') + ' Ride bike';
    else if (interiors.prompt) html = interiors.prompt;
    else if (shops.prompt) html = shops.prompt;
    else if (fungi.prompt) html = fungi.prompt;
    else if (clubs.prompt) html = clubs.prompt;
    else if (farm.prompt) html = farm.prompt;
    else if (fishing.prompt) html = fishing.prompt;
    else if (seats.prompt) html = seats.prompt;
    else if (!run.active && HOP.some((c) => Math.hypot(c.x - P.pos.x, c.z - P.pos.z) < 16)) html = K.hint('race') + ' Start fountain hopping speedrun';
    else if (trials.prompt) html = trials.prompt;
    else if (farming.prompt) html = farming.prompt;
  }
  el.hidden = !html;
  if (el.innerHTML !== html) el.innerHTML = html;
}

const clockFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Vancouver', hour: 'numeric', minute: '2-digit' });
function hourSetting() {
  return settings.time === 'live' ? null : Number(settings.time);
}
function weatherKind() {
  return settings.weather === 'live' ? weather.kind : settings.weather;
}
function updateClock() {
  const h = hourSetting();
  let time;
  if (h == null) time = clockFmt.format(new Date());
  else {
    const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
    time = ((hh + 11) % 12) + 1 + ':' + String(mm).padStart(2, '0') + (hh < 12 ? ' AM' : ' PM');
  }
  $('clock-time').textContent = time;
  const label = settings.weather === 'live' ? weather.label : WEATHER_LABELS[settings.weather];
  const temp = settings.weather === 'live' && weather.temp != null ? ' · ' + Math.round(weather.temp) + '°C' : '';
  $('clock-weather').textContent = label + temp;
}

async function refreshWeather() {
  try {
    weather = await fetchWeather();
  } catch {
    weather = { label: 'Probably raining', kind: 'rain', temp: null };
  }
  updateClock();
}

function openMap() {
  setState('play', 'map');
  fullMap.open(P.pos);
}

function locatePeer(peer) {
  if (!peer.state || state !== 'play') return;
  if (!mapOpen) openMap();
  fullMap.center(peer.state.x, peer.state.z);
}

function markPeer(peer) {
  waypoints.add(peer.state.x, peer.state.z, true);
  toast('Waypoint set where ' + peer.name + ' is', 2400);
}

const markers = () => ({
  player: { x: P.pos.x, z: P.pos.z, heading: P.heading },
  players: [...mp.net.peers.values()].filter((p) => p.state).map((p) => ({ x: p.state.x, z: p.state.z, name: p.name, color: p.look?.topColor, pinned: hud.pinned.has(p.id) })),
  bike: P.riding ? null : { x: bike.pos.x, z: bike.pos.z },
  checkpoints: run.active ? HOP.map((c, i) => ({ x: c.x, z: c.z, done: run.done.has(i) })) : trials.checkpoints() || [],
  ...farming.markers(),
  waypoints: waypoints.markers(),
});

const fullMap = new FullMap($('map'), mapImage, {
  physics,
  places,
  markers: () => ({ ...markers(), unvisited: handbook.unvisited(), checkpoints: trials.checkpoints() || HOP.map((c, i) => ({ x: c.x, z: c.z, done: run.active && run.done.has(i) })) }),
  onPick: (x, z, reach) => waypoints.toggle(x, z, reach),
});
$('map-close').addEventListener('click', () => setState('play'));
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  quality.apply();
  resizePost();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  if (mapOpen) fullMap.draw();
});

function setOption(key, value) {
  settings[key] = value;
  store.set('settings', settings);
  if (key === 'fps') $('fps').hidden = !value;
  if (key === 'look') applyLook(value, renderer, post);
  if (key === 'resolution') quality.setMode(value);
  if (key === 'sound') sound.setEnabled(value);
  if (key === 'music' || key === 'sfx') sound.setVolumes(settings.music / 100, settings.sfx / 100);
  if (key === 'shadows') scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  if (key === 'multiplayer') mp.setEnabled(value);
  if (key === 'chat') mp.setChat(value);
  syncMenu();
  updateClock();
}

function syncMenu() {
  $('opt-time').value = settings.time;
  $('opt-weather').value = settings.weather;
  $('opt-fun').checked = settings.fun;
  $('opt-shadows').checked = settings.shadows;
  $('opt-look').value = settings.look;
  $('opt-resolution').value = settings.resolution;
  $('opt-sound').checked = settings.sound;
  $('opt-fps').checked = settings.fps;
  $('opt-multiplayer').checked = settings.multiplayer;
  $('opt-fov').value = settings.fov;
  $('opt-fov-val').textContent = settings.fov + '°';
  $('opt-chat').checked = settings.chat;
  $('opt-aim').value = settings.aim;
  $('opt-killcam').checked = settings.killcam;
  $('opt-music').value = settings.music;
  $('opt-music-val').textContent = settings.music + '%';
  $('opt-sfx').value = settings.sfx;
  $('opt-sfx-val').textContent = settings.sfx + '%';
}
$('opt-time').addEventListener('change', (e) => setOption('time', e.target.value));
$('opt-weather').addEventListener('change', (e) => setOption('weather', e.target.value));
$('opt-fun').addEventListener('change', (e) => setOption('fun', e.target.checked));
$('opt-shadows').addEventListener('change', (e) => setOption('shadows', e.target.checked));
$('opt-look').addEventListener('change', (e) => setOption('look', lookName(e.target.value)));
$('opt-resolution').addEventListener('change', (e) => setOption('resolution', e.target.value));
$('opt-sound').addEventListener('change', (e) => setOption('sound', e.target.checked));
$('opt-fps').addEventListener('change', (e) => setOption('fps', e.target.checked));
$('opt-multiplayer').addEventListener('change', (e) => setOption('multiplayer', e.target.checked));
$('opt-fov').addEventListener('input', (e) => setOption('fov', Number(e.target.value)));
$('opt-chat').addEventListener('change', (e) => setOption('chat', e.target.checked));
$('opt-aim').addEventListener('change', (e) => setOption('aim', e.target.value));
$('opt-killcam').addEventListener('change', (e) => setOption('killcam', e.target.checked));
$('opt-music').addEventListener('input', (e) => setOption('music', Number(e.target.value)));
$('opt-sfx').addEventListener('input', (e) => setOption('sfx', Number(e.target.value)));
$('opt-name').addEventListener('input', (e) => updateLook({ name: e.target.value.trim().slice(0, 18) || randomName() }));
$('opt-reroll').addEventListener('click', () => updateLook({ name: randomName() }));
$('btn-resume').addEventListener('click', () => setMenu(false));
$('btn-map').addEventListener('click', openMap);
$('btn-unstuck').addEventListener('click', () => trav.unstuck());
$('btn-character').addEventListener('click', () => { setState('character'); syncCharacter(); });
$('clock').addEventListener('click', () => setMenu(!menuOpen));
$('gear').addEventListener('click', () => setMenu(!menuOpen));

function syncCharacter() {
  const L = avatar.look;
  $('char-name').value = L.name;
  if (document.activeElement !== $('opt-name')) $('opt-name').value = L.name;
  document.querySelectorAll('#character [data-key]').forEach((group) => {
    group.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === L[group.dataset.key]));
  });
}
function updateLook(patch) {
  avatar.setLook({ ...avatar.look, ...patch });
  store.set('look', avatar.look);
  mp.setLook(avatar.look);
  syncCharacter();
}
for (const [key, colors] of Object.entries(SWATCHES)) {
  const el = document.querySelector('#character .swatches[data-key="' + key + '"]');
  el.innerHTML = colors.map((c) => '<button type="button" data-v="' + c + '" style="--c:' + c + '" aria-label="' + c + '"></button>').join('');
}
document.querySelectorAll('#character [data-key]').forEach((group) => {
  group.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) updateLook({ [group.dataset.key]: b.dataset.v });
  });
});
$('char-name').addEventListener('input', (e) => updateLook({ name: e.target.value.trim().slice(0, 18) || randomName() }));
$('char-reset').addEventListener('click', () => updateLook({ ...DEFAULT_LOOK }));
$('char-random').addEventListener('click', () => updateLook(randomLook()));
$('char-done').addEventListener('click', () => setState('play'));

syncMenu();
syncCharacter();
$('fps').hidden = !settings.fps;
refreshWeather();
setInterval(refreshWeather, 10 * 60 * 1000);
setInterval(updateClock, 1000);
updateClock();

const wildlife = new Wildlife({ scene, data, physics, sound });
renderer.setRenderTarget(post.scene);
const warming = warmUp(renderer, scene, camera, [interiors.mat, interiors.lightMat, interiors.lampMat, interiors.winMat, interiors.skyMat, interiors.glassMat, ...clubs.materials, ...farm.materials, ...shops.materials, ...trav.materials, ...trials.materials, ...world.furniture.materials, ...world.vehicles.materials, ...fishing.materials, ...wildlife.materials].filter(Boolean), lookScreen(post), post.scene);
renderer.setRenderTarget(null);
let last = performance.now();
let frames = 0, fpsAt = last;
let wetReady = false;
const lensAt = new THREE.Vector3();
let lensInit = false, lensSpeed = 0, lensAmt = 0;
function frame(now) {
  quality.begin(now);
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  renderer.info.reset();
  const sub = dt > 0.025 ? 2 : 1;
  for (let i = 0; i < sub; i++) step(dt / sub);
  killcam.update(dt);
  rig.update(dt);
  trav.update(dt, camera);
  mp.update(dt, camera, P, Math.abs(bike.speed), state);
  drive.tick(dt);
  drive.syncRemote(mp.net.peers);
  drive.audio(dt, state === 'play' && (K.held(keys, 'forward') || (touch?.move.y || 0) > 0.3) ? 1 : 0);
  const lit = sky.update(dt, camera, P.pos, renderer, { hour: hourSetting(), weather: weatherKind(), shadows: settings.shadows });
  world.setWindowGlow(lit.glow);
  paintball.update(dt, lit.day);
  fishing.update(dt);
  handbook.update(dt, state === 'play');
  fungi.update(now);
  farming.update(now);
  clubs.update(dt);
  farm.update(dt);
  shops.update(dt);
  transit.update();
  trials.update(dt);
  wildlife.update(dt, P.pos, lit.day, interiors.inside);
  world.update(dt, now / 1000, hourSetting(), P.pos, weatherKind());
  interiors.update(dt, P.pos, lit.glow);
  PAINT.uFocus.value.set(P.pos.x, P.pos.y + 1.2, P.pos.z);
  PAINT.uTime.value = now / 1000;
  PAINT.uCloud.value = lit.cover;
  const speed = Math.hypot(P.vel.x, P.vel.z);
  sound.update(dt, {
    weather: weatherKind(), hour: hourSetting(), day: lit.day, height: P.pos.y - heightAt(P.pos.x, P.pos.z),
    walking: state === 'play' && (P.grounded || P.air < 0.12) && !P.riding && !P.driving && !P.swimming && speed > 0.6, speed,
    surface: P.kind, tyre: state === 'play' && P.riding && P.grounded ? Math.abs(bike.speed) : 0, gait: avatar.phase,
    pedal: state === 'play' && P.riding && K.held(keys, 'forward'), rush: P.riding ? Math.abs(bike.speed) : P.grounded ? 0 : Math.hypot(P.vel.x, P.vel.y, P.vel.z),
    listener: camera, pos: P.pos, clock: CLOCK, fountain: HOP[0], zone: musicZone, tension: paintball.active,
  });
  const wetTarget = weatherKind() === 'rain' ? 1 : weatherKind() === 'snow' ? 0.4 : 0;
  PAINT.uWet.value = wetReady ? PAINT.uWet.value + (wetTarget - PAINT.uWet.value) * Math.min(1, dt * 0.25) : wetTarget;
  wetReady = true;
  PAINT.uSkyTint.value.copy(sky.uniforms.horizon.value);
  PAINT.uWind.value.set(now / 1000 * 5, now / 1000 * 1.6);
  renderer.shadowMap.enabled = settings.shadows;
  const scope = paintball.active && paintball.weapon.id === 'longshot' && rig.firstPerson ? Math.max(0, (cam.ads - 0.4) / 0.6) : 0;
  post.final.uniforms.uScope.value = scope;
  const moved = lensInit ? lensAt.distanceTo(P.pos) / Math.max(dt, 1e-3) : 0;
  lensAt.copy(P.pos);
  lensInit = true;
  if (moved < 150) lensSpeed += (moved - lensSpeed) * (1 - Math.exp(-3 * dt));
  const lensWant = state === 'play' ? THREE.MathUtils.smoothstep(lensSpeed * 3.6, 100, 300) : 0;
  lensAmt += (lensWant - lensAmt) * (1 - Math.exp(-1.2 * dt));
  post.final.uniforms.uLens.value = lensAmt < 0.002 ? 0 : lensAmt;
  if (scope > 0.5) paintball.viewmodel.root.visible = false;
  quality.beforeRender();
  post.render(scene, camera);
  if (state !== 'intro') {
    minimap.draw(markers(), cam.yaw);
    updateLabels(now);
    updateLocation(now);
    updatePrompt();
    updateHop();
    hud.update(dt);
    waypoints.update(state === 'play');
    touch?.update();
    world.crowd.hud(camera, state === 'play');
    if (mapOpen) fullMap.draw();
  }
  quality.end();
  frames++;
  if (now - fpsAt > 500) {
    const { calls, triangles } = renderer.info.render;
    $('fps').textContent = Math.round((frames * 1000) / (now - fpsAt)) + ' fps · ' + Math.round(quality.scale * 100) + '%' + (quality.mode === 'auto' ? ' auto' : '') + (quality.hz ? ' · ' + quality.hz + ' Hz' : '') + ' · ' + calls + ' draws · ' + (triangles / 1000).toFixed(0) + 'k tris';
    frames = 0;
    fpsAt = now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

setStatus('Preparing shaders…');
setProgress(0.9);
await warming;
playBtn.disabled = false;
setStatus('Play');
setProgress(1);
guardContext(canvas, () => ({ x: P.pos.x, z: P.pos.z, heading: P.heading, label: 'where you were' }));
playBtn.addEventListener('click', () => {
  setState('play');
  toast('Welcome to ' + (UBC ? 'UBC' : district.name) + '. Press Esc for settings, ' + K.text('map') + ' for the map.', 3500);
});





