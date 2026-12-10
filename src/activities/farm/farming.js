import * as THREE from 'three';
import { dismissable, autoclose, expired } from '../../ui/ui.js';
import { heightAt, slopeAt } from '../../world/terrain.js';
import { pointInRing } from '../../world/physics.js';
import { isClear } from '../../world/clear.js';
import { BY_ID, STAGES, TIERS, TEND_MS, MAX_PLANTS, displayName, formatMeasure, hash, random, stationOffers } from './farmloot.js';
import { add as stash, items, has, FULL } from '../../economy/inventory.js';
import { act, request } from '../../net/ledger.js';
import { saves } from '../../net/saves.js';
import { canvasTex } from '../kit/clubkit.js';
import { Aim } from '../kit/aim.js';
import { bindings as K } from '../../core/bindings.js';
import { readable, paintMaterial } from '../../render/paint.js';
import { now as realNow, clock, HOUR } from '../../core/realtime.js';
import { Studio } from '../../render/studio.js';
import { price } from '../../economy/prices.js';
import { money } from '../../economy/wallet.js';
import { drawIcon } from '../../ui/kit/icons.js';
import { stat } from '../../core/stats.js';
import { liveCanvas } from '../../render/canvasart.js';

const STORE_KEY = 'farming';
const SEED_WINDOW_MS = HOUR;
const WINE_WINDOW_MS = 6 * HOUR;
const STATIONS = [
  { id: 'farm', name: 'UBC Farm', x: 332, z: 1021 },
  { id: 'garden', name: 'Botanical Garden', x: -519, z: 710 },
  { id: 'woodward', name: 'Woodward Library', x: -225, z: -456 },
];
const TAG_RANGE = 12, AIM = 0.3, TIER_COLOR = ['#7a8290', '#2e7d4f', '#002145', '#f2a900'];
const normal = new THREE.Vector3();
const _v = new THREE.Vector3();
const esc = (value) => String(value).replace(/[&<>'"]/g, (c) => '&#' + c.charCodeAt(0) + ';');

function loadState() {
  try {
    const value = saves.get(STORE_KEY);
    if (value && typeof value === 'object') {
      if (value.inventory && typeof value.inventory === 'object') {
        for (const [id, packets] of Object.entries(value.inventory)) for (const packet of Array.isArray(packets) ? packets : []) for (let n = Math.min(1, Math.max(0, Number(packet?.count) || 0)); n > 0; n--) stash({ k: 'seed', id, s: String(packet.source || '') });
        delete value.inventory;
        saves.set(STORE_KEY, value);
      }
      return {
        plants: Array.isArray(value.plants) ? value.plants : [],
        offers: value.offers && typeof value.offers === 'object' ? value.offers : {},
        claims: value.claims && typeof value.claims === 'object' ? value.claims : {},
        pity: value.pity && typeof value.pity === 'object' ? value.pity : {},
        discovered: value.discovered && typeof value.discovered === 'object' ? value.discovered : {},
        records: value.records && typeof value.records === 'object' ? value.records : {},
        harvests: Number(value.harvests) || 0,
        lastSeed: typeof value.lastSeed === 'string' ? value.lastSeed : null,
      };
    }
  } catch {}
  return { plants: [], offers: {}, claims: {}, pity: {}, discovered: {}, records: {}, harvests: 0, lastSeed: null };
}

const restockCountdown = () => clock(SEED_WINDOW_MS - (realNow() % SEED_WINDOW_MS));

function cabinet() {
  const root = new THREE.Group();
  const navy = new THREE.MeshStandardMaterial({ color: '#002145', roughness: 0.7 });
  const gold = new THREE.MeshStandardMaterial({ color: '#f2a900', roughness: 0.55 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.75, 0.55), navy);
  body.position.y = 0.95;
  root.add(body);
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 0.7), gold);
  top.position.y = 1.88;
  root.add(top);
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    const drawer = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.34, 0.05), gold);
    drawer.position.set(0, 0.55 + i * 0.45, side * 0.3);
    root.add(drawer);
  }
  return root;
}

function paper(w, h, cw, ch) {
  const tex = liveCanvas(canvasTex(cw, ch, () => {}));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), readable(paintMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }))));
  mesh.userData.redraw = (fn) => { fn(tex.image.getContext('2d'), cw, ch); tex.needsUpdate = true; };
  return mesh;
}

function drawerTag(g, w, h, { crop, hidden, claimed, focus, name }) {
  g.fillStyle = claimed ? '#d8d1bd' : '#f3e9d2';
  g.fillRect(0, 0, w, h);
  g.fillStyle = claimed ? '#9a9482' : TIER_COLOR[crop.tier];
  g.fillRect(0, 0, 14, h);
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.strokeStyle = claimed ? '#9a9482' : '#3b3326';
  drawIcon(g, hidden ? 'circle-help' : crop.icon, 28, h / 2 - 22, 44);
  g.fillStyle = claimed ? '#7d7868' : '#1d1d1f';
  g.font = '800 26px system-ui, sans-serif';
  g.fillText(name, 92, 40, w - 104);
  g.fillStyle = '#5b5040';
  g.font = '600 22px system-ui, sans-serif';
  g.fillText(claimed ? 'Taken' : TIERS[crop.tier] + ' · ' + crop.category.slice(0, -1), 92, 84, w - 104);
  if (focus) { g.strokeStyle = '#2e7d4f'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8); }
}

function label(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: liveCanvas(new THREE.CanvasTexture(canvas)), transparent: true, depthTest: false }));
  sprite.scale.set(5.2, 1.3, 1);
  sprite.position.y = 3;
  sprite.userData.draw = (title, sub) => {
    g.clearRect(0, 0, 512, 128);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 8;
    g.strokeStyle = '#002145';
    g.fillStyle = '#f2a900';
    g.font = '800 34px system-ui, sans-serif';
    g.strokeText(title, 256, 40);
    g.fillText(title, 256, 40);
    g.font = '700 28px system-ui, sans-serif';
    g.fillStyle = '#ffffff';
    g.strokeText(sub, 256, 90);
    g.fillText(sub, 256, 90);
    sprite.material.map.needsUpdate = true;
  };
  sprite.userData.draw(text, '');
  return sprite;
}

function plantModel(crop, stage) {
  const root = new THREE.Group();
  const progress = Math.max(0.08, stage / STAGES[crop.tier]);
  const stemMat = new THREE.MeshStandardMaterial({ color: '#397342', roughness: 0.9 });
  const cropMat = new THREE.MeshStandardMaterial({ color: crop.color, roughness: 0.85 });
  const tall = crop.id === 'sunflower' ? 2.8 : crop.id === 'dogwood' ? 2.1 : crop.category === 'Flowers' ? 1.25 : crop.id === 'corn' ? 2.2 : crop.id === 'tomato' || crop.id === 'bean' ? 1.35 : 0.72;
  const h = 0.12 + tall * progress;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025 + progress * 0.025, 0.035 + progress * 0.035, h, 7), stemMat);
  stem.position.y = h / 2;
  root.add(stem);
  const leafGeo = new THREE.SphereGeometry(0.18 + progress * 0.16, 8, 5).scale(1.6, 0.38, 0.75);
  for (let i = 0; i < Math.max(2, stage + 1); i++) {
    const leaf = new THREE.Mesh(leafGeo, stemMat);
    const a = i * 2.35;
    leaf.position.set(Math.cos(a) * 0.13, Math.min(h * 0.8, 0.16 + i * h / Math.max(3, stage + 2)), Math.sin(a) * 0.13);
    leaf.rotation.y = -a;
    root.add(leaf);
  }
  if (stage >= STAGES[crop.tier]) {
    if (crop.id === 'dogwood') {
      for (let i = 0; i < 7; i++) {
        const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.16, 7, 5), cropMat);
        const a = i * 2.4;
        bloom.position.set(Math.cos(a) * (0.25 + (i % 3) * 0.12), h * (0.72 + (i % 2) * 0.12), Math.sin(a) * (0.25 + (i % 3) * 0.12));
        root.add(bloom);
      }
    } else {
      const fruit = new THREE.Mesh(crop.category === 'Flowers' ? new THREE.SphereGeometry(crop.id === 'sunflower' ? 0.32 : 0.18, 12, 6).scale(1, 0.35, 1) : new THREE.SphereGeometry(crop.id === 'pumpkin' ? 0.48 : 0.2, 12, 8), cropMat);
      fruit.position.set(crop.category === 'Flowers' ? 0 : 0.18, crop.category === 'Flowers' ? h + 0.04 : Math.min(h * 0.7, 0.42), 0);
      if (crop.category === 'Flowers') fruit.rotation.x = Math.PI / 2;
      root.add(fruit);
    }
  }
  return root;
}

export class Farming {
  constructor(ctx) {
    this.ctx = ctx;
    this.state = loadState();
    this.group = new THREE.Group();
    this.group.name = 'farming';
    ctx.scene.add(this.group);
    this.treeGrid = new Map();
    for (const tree of ctx.trees) {
      const key = Math.floor(tree[0] / 16) + ':' + Math.floor(tree[1] / 16);
      if (!this.treeGrid.has(key)) this.treeGrid.set(key, []);
      this.treeGrid.get(key).push(tree);
    }
    this.window = Math.floor(realNow() / SEED_WINDOW_MS);
    this.nearStation = null;
    this.nearPlant = null;
    this.focus = null;
    this.aim = new Aim(ctx);
    this.checkAt = 0;
    this.cardUntil = 0;
    this.countdownAt = 0;
    this.remoteFinds = new Map();
    this.plants = this.state.plants.filter((plant) => BY_ID[plant.crop] && Number.isFinite(plant.x) && Number.isFinite(plant.z)).map((plant) => ({ ...plant, wineWindows: Array.isArray(plant.wineWindows) ? plant.wineWindows : [] }));
    this.stations = STATIONS.map((station) => this.buildStation(station));
    this.initializeWindow();
    this.renderPlants();
    this.buildHud();
    this.attachNet();
    addEventListener('click', (e) => {
      if (!this.nearStation || this.ctx.busy?.() || !this.aim.click(e)) return;
      this.focus = this.pickDrawer(this.nearStation, this.aim.ray(true));
      this.act();
    });
  }

  save() {
    this.state.plants = this.plants.map(({ root, ...plant }) => plant);
    saves.set(STORE_KEY, this.state);
  }

  validGround(x, z, station = false, ignorePlant = null) {
    const hit = this.ctx.surface.at(x, z);
    if (!['grass', 'dirt'].includes(hit.kind) || ['pitch', 'track'].includes(hit.t) || slopeAt(x, z, normal).y < 0.86 || this.ctx.physics.buildingAt(x, z)) return false;
    const ix = Math.floor(x / 16), iz = Math.floor(z / 16), treeRadius = station ? 3.2 : 2.2;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if ((this.treeGrid.get((ix + dx) + ':' + (iz + dz)) || []).some((tree) => Math.hypot(tree[0] - x, tree[1] - z) < treeRadius)) return false;
    }
    if (!station && this.stations?.some((item) => Math.hypot(item.x - x, item.z - z) < 2.5)) return false;
    if (!station && this.plants?.some((plant) => plant !== ignorePlant && Math.hypot(plant.x - x, plant.z - z) < 1.5)) return false;
    return isClear(x, z, station ? 1 : 0.45) && this.ctx.open(x, z, station ? 1 : 0.45);
  }

  buildStation(spec) {
    let found = null;
    for (let ring = 0; ring <= 100 && !found; ring += 2) for (let i = 0; i < Math.max(1, ring * 4); i++) {
      const angle = i / Math.max(1, ring * 4) * Math.PI * 2;
      const x = spec.x + Math.cos(angle) * ring, z = spec.z + Math.sin(angle) * ring;
      if (this.validGround(x, z, true)) { found = { x, z }; break; }
    }
    const station = { ...spec, ...(found || { x: spec.x, z: spec.z }) };
    station.root = cabinet();
    station.root.position.set(station.x, heightAt(station.x, station.z), station.z);
    station.tag = label(station.name + ' Seeds');
    station.tag.visible = false;
    station.root.add(station.tag);
    station.targets = [];
    for (let i = 0; i < 3; i++) for (const side of [-1, 1]) {
      const y = 0.55 + i * 0.45, tag = paper(0.66, 0.3, 256, 116);
      tag.position.set(0, y, side * 0.33);
      tag.rotation.y = side < 0 ? Math.PI : 0;
      const packet = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.02), new THREE.MeshStandardMaterial({ roughness: 0.8 }));
      packet.position.set(0.3, y + 0.24, side * 0.3);
      station.root.add(tag, packet);
      station.targets.push({ i, side, tag, packet, at: new THREE.Vector3(0, y, side * 0.33), normal: new THREE.Vector3(0, 0, side), lift: 0 });
    }
    this.group.add(station.root);
    return station;
  }

  renderPlants() {
    for (const plant of this.plants) {
      plant.root = plantModel(BY_ID[plant.crop], plant.stage || 0);
      plant.root.position.set(plant.x, heightAt(plant.x, plant.z), plant.z);
      this.group.add(plant.root);
    }
  }

  rebuildPlant(plant) {
    this.group.remove(plant.root);
    plant.root = plantModel(BY_ID[plant.crop], plant.stage);
    plant.root.position.set(plant.x, heightAt(plant.x, plant.z), plant.z);
    this.group.add(plant.root);
  }

  buildHud() {
    const card = document.createElement('div');
    card.id = 'garden-card';
    card.hidden = true;
    card.innerHTML = '<img alt=""><div class="fc-text"><b class="fc-name"></b><span class="fc-size"></span><span class="fc-grade"></span></div><b class="fc-price"></b>';
    document.getElementById('hud').append(card);
    this.card = dismissable(card);
  }

  initializeWindow() {
    const suffix = ':' + this.window;
    this.state.offers = Object.fromEntries(Object.entries(this.state.offers).filter(([key]) => key.endsWith(suffix)));
    this.state.claims = Object.fromEntries(Object.entries(this.state.claims).filter(([key]) => key.endsWith(suffix)));
    for (const station of STATIONS) {
      const key = station.id + suffix;
      const pity = this.state.pity[station.id] ||= { rare: 0, legendary: 0 };
      if (!Array.isArray(this.state.offers[key]) || this.state.offers[key].length !== 3) this.state.offers[key] = stationOffers(station.id, this.window, pity).map((crop) => crop.id);
      if (!Array.isArray(this.state.claims[key])) this.state.claims[key] = [];
    }
    this.save();
  }

  stationState(station) {
    const key = station.id + ':' + this.window;
    const pity = this.state.pity[station.id] ||= { rare: 0, legendary: 0 };
    return { key, claimed: this.state.claims[key], pity, offers: this.state.offers[key].map((id) => BY_ID[id]).filter(Boolean) };
  }

  drawerState(station, target) {
    const state = this.stationState(station), crop = state.offers[target.i];
    return { crop, claimed: !crop || state.claimed.includes(crop.id) };
  }

  refreshStation(station) {
    const key = [this.window, station.targets.includes(this.focus) ? this.focus.i + ':' + this.focus.side : '', JSON.stringify(this.state.claims[station.id + ':' + this.window]), JSON.stringify(this.state.discovered)].join('|');
    if (key === station.info) return;
    station.info = key;
    for (const target of station.targets) {
      const { crop, claimed } = this.drawerState(station, target), focus = this.focus === target;
      if (!crop) continue;
      const hidden = crop.tier >= 2 && !this.state.discovered[crop.id], name = displayName(crop, this.state.discovered);
      target.tag.userData.redraw((g, w, h) => drawerTag(g, w, h, { crop, hidden, claimed, focus, name }));
      target.packet.visible = !claimed;
      target.packet.material.color.set(hidden ? '#555d66' : crop.color);
    }
  }

  pickDrawer(station, ray, lim = Math.tan(AIM)) {
    let best = null, ba = lim;
    for (const target of station.targets) {
      const at = _v.copy(target.at).add(station.root.position), v = at.clone().sub(ray.origin), along = v.dot(ray.direction);
      if (along < 0.3 || at.clone().sub(ray.origin).dot(target.normal) > 0) continue;
      const a = Math.sqrt(Math.max(0, v.lengthSq() - along * along)) / along;
      if (a < ba) { ba = a; best = target; }
    }
    return best;
  }

  seedCount(id) {
    return items().filter((it) => it.k === 'seed' && it.id === id).length;
  }

  claim(station, target) {
    const { crop, claimed } = this.drawerState(station, target);
    if (!crop || claimed) return;
    const state = this.stationState(station);
    if (!stash({ k: 'seed', id: crop.id, s: station.id })) return this.ctx.toast(FULL, 2200);
    stat('farm.seeds');
    state.claimed.push(crop.id);
    if (crop.tier === 2) state.pity.rare = 0;
    if (crop.tier === 3) state.pity.legendary = 0;
    this.save();
    station.info = '';
    this.ctx.sound.chime([523, 659, 784]);
    this.ctx.toast('+1 ' + displayName(crop, this.state.discovered) + ' seed', 1600);
  }

  plantingTarget() {
    if (this.ctx.busy?.() || this.ctx.interiors.inside || this.ctx.player.riding || this.ctx.player.swimming) return null;
    const x = this.ctx.player.pos.x + Math.sin(this.ctx.player.heading) * 1.5;
    const z = this.ctx.player.pos.z + Math.cos(this.ctx.player.heading) * 1.5;
    return pointInRing(this.ctx.farmRing, x, z) && this.validGround(x, z) ? { x, z } : null;
  }

  wineTarget(plant, windowId) {
    const rand = random(hash(plant.id + ':wine-position:' + windowId));
    const start = rand() * Math.PI * 2;
    for (const radius of [0.7, 0.95, 1.2]) for (let i = 0; i < 8; i++) {
      const angle = start + i * Math.PI / 4;
      const x = plant.x + Math.cos(angle) * radius, z = plant.z + Math.sin(angle) * radius;
      if (this.validGround(x, z, false, plant)) return { x, z };
    }
    return null;
  }

  leave() {
    this.ctx.tips.hide('planting');
  }

  seedToPlant() {
    const held = this.ctx.held?.(), seeds = items().filter((it) => it.k === 'seed');
    return (held?.k === 'seed' && has(held.u) ? held : seeds.find((it) => it.id === this.state.lastSeed) || seeds[0])?.id ?? null;
  }

  plantSeed() {
    if (this.ctx.busy?.()) return;
    if (this.plants.length >= MAX_PLANTS) return this.ctx.toast('Six plants at most');
    if (!pointInRing(this.ctx.farmRing, this.ctx.player.pos.x, this.ctx.player.pos.z)) return this.ctx.toast('Plant at UBC Farm', undefined, undefined, { name: 'UBC Farm' });
    this.target = this.plantingTarget();
    if (!this.target) return this.ctx.toast('Needs open grass or dirt');
    const id = this.seedToPlant();
    if (!id) return this.ctx.toast('Take a seed packet from a cabinet');
    this.plant(id);
  }

  plant(id) {
    const crop = BY_ID[id];
    if (!crop || !this.target || !pointInRing(this.ctx.farmRing, this.target.x, this.target.z) || !this.validGround(this.target.x, this.target.z)) return this.ctx.toast('That planting spot is no longer clear.');
    const plantedAt = realNow(), plantId = plantedAt.toString(36) + '-' + hash(id + ':' + this.target.x + ':' + this.target.z).toString(36);
    const r = act({ t: 'plant', id: plantId, crop: id });
    if (!r.ok) return this.ctx.toast('Cannot plant that', 1600);
    const plant = { id: plantId, crop: id, source: r.seed.s, x: this.target.x, z: this.target.z, stage: 0, tendedAt: plantedAt, wineWindows: [] };
    plant.root = plantModel(crop, 0);
    plant.root.position.set(plant.x, heightAt(plant.x, plant.z), plant.z);
    this.plants.push(plant);
    this.state.lastSeed = id;
    this.group.add(plant.root);
    this.save();
    this.ctx.toast('Planted ' + displayName(crop, this.state.discovered), 1600);
  }

  tend(plant) {
    const now = realNow();
    const crop = BY_ID[plant.crop], needed = STAGES[crop.tier];
    if (plant.stage >= needed) return this.harvest(plant);
    if (plant.tendedAt && now - plant.tendedAt < TEND_MS) return this.ctx.toast('Tend in ' + clock(TEND_MS - (now - plant.tendedAt)));
    const r = act({ t: 'tend', id: plant.id });
    if (!r.ok) return r.err === 'no_plot' ? this.wither(plant) : undefined;
    plant.stage = r.stage;
    plant.tendedAt = now;
    this.rebuildPlant(plant);
    this.save();
    this.ctx.sound.chime([440, 554, 659]);
    this.ctx.toast('Growth ' + plant.stage + '/' + needed, 1600);
  }

  wither(plant) {
    this.group.remove(plant.root);
    this.plants.splice(this.plants.indexOf(plant), 1);
    this.nearPlant = null;
    this.save();
    this.ctx.toast('This plant withered');
  }

  async harvest(plant) {
    if (this.picking === plant.id) return;
    this.picking = plant.id;
    const r = await request({ t: 'harvest', id: plant.id });
    this.picking = null;
    if (!r.ok) return r.err === 'no_plot' ? this.wither(plant) : undefined;
    const crop = BY_ID[plant.crop], value = r.v;
    const previous = this.state.records[crop.id];
    const record = previous == null || value > previous;
    if (record) this.state.records[crop.id] = value;
    const first = !this.state.discovered[crop.id];
    this.state.discovered[crop.id] = true;
    this.state.harvests++;
    const pity = this.state.pity[plant.source] ||= { rare: 0, legendary: 0 };
    pity.rare++;
    pity.legendary++;
    this.group.remove(plant.root);
    this.plants.splice(this.plants.indexOf(plant), 1);
    this.nearPlant = null;
    this.save();
    this.showCard(crop, value, first ? 'First harvest' : record ? (crop.measure === 'kg' ? 'Heaviest yet' : 'Biggest yet') : '');
    this.ctx.sound.chime(crop.tier === 3 ? [523, 659, 784, 1047] : [440, 554 + crop.tier * 50, 659 + crop.tier * 60]);
    this.ctx.net?.send('farmharvest', { id: crop.id, value });
  }

  iconOf(entry) {
    const object = this.ctx.renderer && this.ctx.model?.(entry);
    if (!object) return '';
    this.icons ??= new Map();
    if (!this.icons.has(entry.id)) {
      this.studio ??= new Studio(this.ctx.renderer);
      this.icons.set(entry.id, this.studio.icon(object, { elev: 0.45 }));
    }
    return this.icons.get(entry.id);
  }

  showCard(crop, value, best) {
    const el = this.card, entry = { k: 'garden', id: crop.id, v: value };
    el.querySelector('img').src = this.iconOf(entry);
    el.className = 'tier' + crop.tier;
    el.querySelector('.fc-name').textContent = crop.name;
    el.querySelector('.fc-size').textContent = formatMeasure(crop, value);
    el.querySelector('.fc-grade').innerHTML = best && '<b>' + best + '</b>';
    el.querySelector('.fc-price').textContent = money(price(entry));
    el.hidden = false;
    void el.offsetWidth;
    el.classList.add('pop');
    this.cardUntil = performance.now() + (crop.tier >= 2 ? 6500 : 5000);
    autoclose(el, this.cardUntil - performance.now());
  }

  attachNet() {
    this.ctx.net?.on('farmharvest', (data, id, peer) => {
      const crop = BY_ID[data?.id];
      if (!crop || !peer || performance.now() - (this.remoteFinds.get(id) || 0) < 4000) return;
      this.remoteFinds.set(id, performance.now());
      const value = Math.max(crop.range[0], Math.min(crop.range[1], Number(data.value) || crop.range[0]));
      this.ctx.chat?.system(peer.name + ' harvested ' + crop.name + ' (' + formatMeasure(crop, value) + ')!', true);
    });
  }

  act() {
    if (this.ctx.busy?.()) return false;
    if (this.nearStation) {
      if (!this.focus) return false;
      this.claim(this.nearStation, this.focus);
      return true;
    }
    if (this.nearPlant) { this.tend(this.nearPlant); return true; }
    return false;
  }

  get prompt() {
    if (this.ctx.busy?.()) return '';
    const interact = this.ctx.interactHint?.() || '<kbd>E</kbd>';
    if (this.nearStation) {
      if (!this.focus) return 'Seed cabinet · aim at a drawer';
      const { crop, claimed } = this.drawerState(this.nearStation, this.focus);
      return claimed ? 'Taken · restocks in ' + restockCountdown() : interact + ' Take ' + displayName(crop, this.state.discovered) + ' seed';
    }
    if (this.nearPlant) {
      const crop = BY_ID[this.nearPlant.crop], ready = this.nearPlant.stage >= STAGES[crop.tier];
      if (ready) return interact + ' Harvest ' + displayName(crop, this.state.discovered);
      const remaining = this.nearPlant.tendedAt ? TEND_MS - (realNow() - this.nearPlant.tendedAt) : 0;
      if (remaining > 0) return 'Ready to tend in ' + clock(remaining);
      return interact + ' ' + (this.ctx.weather() === 'rain' ? 'Tend plant' : 'Water &amp; tend');
    }
    const seed = this.seedToPlant();
    if (seed && this.plants.length < MAX_PLANTS && this.plantingTarget()) return (this.ctx.plantHint?.() || '<kbd>V</kbd>') + ' Plant ' + displayName(BY_ID[seed], this.state.discovered);
    return '';
  }

  markers() {
    return {
      plants: this.plants.map(({ x, z }) => ({ x, z })),
    };
  }

  update(now = performance.now()) {
    const windowId = Math.floor(realNow() / SEED_WINDOW_MS);
    if (windowId !== this.window) {
      this.window = windowId;
      this.initializeWindow();
    }
    if (this.cardUntil && expired(this.card)) { this.card.hidden = true; this.cardUntil = 0; }
    const wineWindowId = Math.floor(realNow() / WINE_WINDOW_MS);
    if (this.ctx.weather() === 'rain') for (const plant of this.plants) {
      if (plant.stage >= STAGES[BY_ID[plant.crop].tier] || plant.wineSpawned || Math.hypot(plant.x - this.ctx.player.pos.x, plant.z - this.ctx.player.pos.z) < 50 || plant.wineWindows.includes(wineWindowId)) continue;
      plant.wineWindows.push(wineWindowId);
      if (random(hash(plant.id + ':wine:' + wineWindowId))() < 0.08) {
        const target = this.wineTarget(plant, wineWindowId);
        if (target) plant.wineSpawned = !!this.ctx.spawnWine?.({ plantId: plant.id, ...target, window: wineWindowId });
      }
      this.save();
    }
    const at = this.nearStation, focus = this.ctx.busy?.() ? null : this.aim.focus(at, (ray, lim) => this.pickDrawer(at, ray, lim));
    if (focus !== this.focus) this.focus = focus;
    if (this.nearStation) this.refreshStation(this.nearStation);
    if (now < this.checkAt) return;
    this.checkAt = now + 180;
    let station = null, stationDistance = 2.8;
    for (const item of this.stations) {
      const distance = Math.hypot(item.x - this.ctx.player.pos.x, item.z - this.ctx.player.pos.z);
      item.root.visible = distance < 500;
      item.tag.visible = distance < TAG_RANGE;
      if (item.tag.visible && now >= this.countdownAt) item.tag.userData.draw(item.name + ' Seeds', 'Restocks in ' + restockCountdown());
      if (distance < 30) this.refreshStation(item);
      if (distance < stationDistance) { station = item; stationDistance = distance; }
    }
    let plant = null, plantDistance = 2.2;
    for (const item of this.plants) {
      const distance = Math.hypot(item.x - this.ctx.player.pos.x, item.z - this.ctx.player.pos.z);
      item.root.visible = distance < 220;
      if (distance < plantDistance) { plant = item; plantDistance = distance; }
    }
    if (station && !this.nearStation) this.ctx.tips.show('planting');
    if (!station && this.nearStation) this.leave();
    if (now >= this.countdownAt) this.countdownAt = now + 1000;
    this.nearStation = station;
    this.nearPlant = station ? null : plant;
  }
}
