import * as THREE from 'three';
import { dismissable } from './ui.js';
import { heightAt, slopeAt } from './terrain.js';
import { pointInRing } from './physics.js';
import { isClear } from './clear.js';
import { BY_ID, CROPS, STAGES, TIERS, displayName, formatMeasure, hash, random, stationOffers } from './farmloot.js';
import { add as stash } from './inventory.js';

const STORE_KEY = 'ubcsim.farming';
const WINDOW_MS = 6 * 60 * 60 * 1000;
const TEND_MS = 5 * 60 * 1000;
const MAX_PLANTS = 6;
const STATIONS = [
  { id: 'farm', name: 'UBC Farm', x: 332, z: 1021 },
  { id: 'garden', name: 'Botanical Garden', x: -519, z: 710 },
  { id: 'woodward', name: 'Woodward Library', x: -225, z: -456 },
];
const normal = new THREE.Vector3();
const esc = (value) => String(value).replace(/[&<>'"]/g, (c) => '&#' + c.charCodeAt(0) + ';');

function loadState() {
  try {
    const value = JSON.parse(localStorage.getItem(STORE_KEY));
    if (value && typeof value === 'object') {
      const seedCycle = Math.max(0, Math.floor(Number(value.seedCycle) || 0));
      const inventory = value.inventory && typeof value.inventory === 'object' ? Object.fromEntries(Object.entries(value.inventory).map(([id, packets]) => [id, Array.isArray(packets) ? packets.map((packet) => ({ ...packet, count: Math.min(1, Math.max(0, Number(packet?.count) || 0)), cycle: Number.isFinite(packet?.cycle) ? packet.cycle : seedCycle, window: Number.isFinite(packet?.window) ? packet.window : null })).filter((packet) => packet.count) : []])) : {};
      return {
        inventory,
        plants: Array.isArray(value.plants) ? value.plants.map((plant) => ({ ...plant, seedCycle: Number.isFinite(plant?.seedCycle) ? plant.seedCycle : seedCycle, seedWindow: Number.isFinite(plant?.seedWindow) ? plant.seedWindow : null })) : [],
        offers: value.offers && typeof value.offers === 'object' ? value.offers : {},
        claims: value.claims && typeof value.claims === 'object' ? value.claims : {},
        pity: value.pity && typeof value.pity === 'object' ? value.pity : {},
        discovered: value.discovered && typeof value.discovered === 'object' ? value.discovered : {},
        records: value.records && typeof value.records === 'object' ? value.records : {},
        harvests: Number(value.harvests) || 0,
        seedCycle,
        cycleHarvests: Math.max(0, Math.min(8, Math.floor(Number(value.cycleHarvests) || 0))),
        offerWindow: Number.isFinite(value.offerWindow) ? value.offerWindow : null,
        lastSeed: typeof value.lastSeed === 'string' ? value.lastSeed : null,
      };
    }
  } catch {}
  return { inventory: {}, plants: [], offers: {}, claims: {}, pity: {}, discovered: {}, records: {}, harvests: 0, seedCycle: 0, cycleHarvests: 0, offerWindow: null, lastSeed: null };
}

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
  for (let i = 0; i < 3; i++) {
    const drawer = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.34, 0.05), gold);
    drawer.position.set(0, 0.55 + i * 0.45, -0.3);
    root.add(drawer);
  }
  return root;
}

function label(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const g = canvas.getContext('2d');
  g.font = '800 34px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 8;
  g.strokeStyle = '#002145';
  g.strokeText(text, 256, 48);
  g.fillStyle = '#f2a900';
  g.fillText(text, 256, 48);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false }));
  sprite.scale.set(5.2, 0.98, 1);
  sprite.position.y = 2.8;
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
    this.window = Math.floor(Date.now() / WINDOW_MS);
    if (this.state.offerWindow !== this.window) {
      this.state.offerWindow = this.window;
      this.state.seedCycle = 0;
      this.state.cycleHarvests = 0;
    }
    for (const packets of Object.values(this.state.inventory)) for (const packet of packets) if (packet.window == null) packet.window = this.window;
    for (const plant of this.state.plants) if (plant.seedWindow == null) plant.seedWindow = this.window;
    this.nearStation = null;
    this.nearPlant = null;
    this.open = false;
    this.checkAt = 0;
    this.cardUntil = 0;
    this.remoteFinds = new Map();
    this.plants = this.state.plants.filter((plant) => BY_ID[plant.crop] && Number.isFinite(plant.x) && Number.isFinite(plant.z)).map((plant) => ({ ...plant, wineWindows: Array.isArray(plant.wineWindows) ? plant.wineWindows : [] }));
    this.stations = STATIONS.map((station) => this.buildStation(station));
    this.initializeWindow();
    this.renderPlants();
    this.buildHud();
    this.attachNet();
  }

  save() {
    this.state.plants = this.plants.map(({ root, ...plant }) => plant);
    try { localStorage.setItem(STORE_KEY, JSON.stringify(this.state)); } catch {}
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
    station.root.add(label(station.name + ' Seeds'));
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
    const panel = document.createElement('div');
    panel.id = 'seed-panel';
    panel.className = 'ui-panel';
    panel.hidden = true;
    panel.innerHTML = '<div class="seed-head"><div><span class="seed-kicker"></span><h2></h2></div><button type="button" class="seed-close" aria-label="Close">×</button></div><div class="seed-pity"></div><div class="seed-body"></div>';
    document.body.append(panel);
    panel.querySelector('.seed-close').addEventListener('click', () => this.close());
    panel.addEventListener('click', (event) => {
      const button = event.target.closest('[data-seed]');
      if (!button || button.disabled) return;
      if (panel.dataset.mode === 'station') this.claim(button.dataset.seed);
      else this.plant(button.dataset.seed);
    });
    this.panel = panel;
    const card = document.createElement('div');
    card.id = 'garden-card';
    card.hidden = true;
    card.innerHTML = '<div class="farm-icon"></div><div class="fc-text"><span class="fc-tier"></span><b class="fc-name"></b><span class="fc-size"></span><span class="fc-note"></span><span class="fc-best"></span></div>';
    document.getElementById('hud').append(card);
    this.card = dismissable(card);
  }

  initializeWindow() {
    const suffix = ':' + this.window + ':' + this.state.seedCycle;
    this.state.offers = Object.fromEntries(Object.entries(this.state.offers).filter(([key]) => key.endsWith(suffix)));
    this.state.claims = Object.fromEntries(Object.entries(this.state.claims).filter(([key]) => key.endsWith(suffix)));
    for (const station of STATIONS) {
      const key = station.id + suffix;
      const pity = this.state.pity[station.id] ||= { rare: 0, legendary: 0 };
      if (!Array.isArray(this.state.offers[key]) || this.state.offers[key].length !== 3) this.state.offers[key] = stationOffers(station.id, this.window, pity, this.state.seedCycle).map((crop) => crop.id);
      if (!Array.isArray(this.state.claims[key])) this.state.claims[key] = [];
    }
    this.save();
  }

  stationState(station) {
    const key = station.id + ':' + this.window + ':' + this.state.seedCycle;
    const pity = this.state.pity[station.id] ||= { rare: 0, legendary: 0 };
    return { key, claimed: this.state.claims[key], pity, offers: this.state.offers[key].map((id) => BY_ID[id]).filter(Boolean) };
  }

  openStation(station) {
    const state = this.stationState(station);
    this.currentStation = station;
    this.panel.dataset.mode = 'station';
    this.panel.querySelector('.seed-kicker').textContent = 'Six-hour seed exchange';
    this.panel.querySelector('h2').textContent = station.name;
    this.panel.querySelector('.seed-pity').textContent = 'Rare pity ' + Math.min(10, state.pity.rare) + '/10 · Legendary pity ' + Math.min(25, state.pity.legendary) + '/25 · ' + this.state.cycleHarvests + '/9 harvested before all stations restock';
    this.panel.querySelector('.seed-body').innerHTML = '<div class="seed-grid">' + state.offers.map((crop) => {
      const hidden = crop.tier >= 2 && !this.state.discovered[crop.id];
      const claimed = state.claimed.includes(crop.id);
      return '<button type="button" class="seed-tile tier' + crop.tier + '" data-seed="' + crop.id + '"' + (claimed ? ' disabled' : '') + '><span class="seed-icon">' + (hidden ? '❔' : crop.icon) + '</span><span><b>' + esc(displayName(crop, this.state.discovered)) + '</b><small>' + TIERS[crop.tier] + ' · ' + crop.category.slice(0, -1) + '</small></span><strong>' + (claimed ? 'Claimed' : '+1') + '</strong></button>';
    }).join('') + '</div>';
    this.showPanel();
  }

  openPicker() {
    if (this.plants.length >= MAX_PLANTS) return this.ctx.toast('You already have six active plants.');
    if (!pointInRing(this.ctx.farmRing, this.ctx.player.pos.x, this.ctx.player.pos.z)) return this.ctx.toast('Planting is limited to UBC Farm.');
    const target = this.plantingTarget();
    if (!target) return this.ctx.toast('Plant on open grass or dirt, away from paths, fields, trees and other plants.');
    this.target = target;
    this.panel.dataset.mode = 'picker';
    this.panel.querySelector('.seed-kicker').textContent = this.plants.length + '/' + MAX_PLANTS + ' active plants';
    this.panel.querySelector('h2').textContent = 'Choose a seed';
    this.panel.querySelector('.seed-pity').textContent = 'The oldest packet is planted first.';
    const available = CROPS.filter((crop) => this.seedCount(crop.id) > 0);
    if (!available.length) this.panel.querySelector('.seed-body').innerHTML = '<div class="seed-empty"><b>Your seed pouch is empty.</b><span>Visit a gold seed station and claim a packet.</span></div>';
    else {
      const groups = ['Vegetables', 'Flowers', 'Unknown'];
      this.panel.querySelector('.seed-body').innerHTML = groups.map((group) => {
        const crops = available.filter((crop) => crop.tier >= 2 && !this.state.discovered[crop.id] ? group === 'Unknown' : crop.category === group).sort((a, b) => (b.id === this.state.lastSeed) - (a.id === this.state.lastSeed));
        if (!crops.length) return '';
        return '<section class="seed-group"><h3>' + group + '</h3><div class="seed-grid">' + crops.map((crop) => '<button type="button" class="seed-tile tier' + crop.tier + '" data-seed="' + crop.id + '"><span class="seed-icon">' + (group === 'Unknown' ? '❔' : crop.icon) + '</span><span><b>' + esc(displayName(crop, this.state.discovered)) + '</b><small>' + TIERS[crop.tier] + ' · ' + crop.category.slice(0, -1) + '</small></span><strong>×' + this.seedCount(crop.id) + '</strong></button>').join('') + '</div></section>';
      }).join('');
    }
    this.showPanel();
  }

  showPanel() {
    this.open = true;
    this.panel.hidden = false;
    document.body.classList.add('seed-open');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  close() {
    this.open = false;
    this.panel.hidden = true;
    document.body.classList.remove('seed-open');
    this.ctx.resume();
  }

  seedCount(id) {
    return (this.state.inventory[id] || []).reduce((sum, packet) => sum + Math.max(0, Number(packet.count) || 0), 0);
  }

  claim(id) {
    const crop = BY_ID[id], station = this.currentStation;
    if (!crop || !station) return;
    const state = this.stationState(station);
    if (!state.offers.includes(crop) || state.claimed.includes(id)) return;
    const count = 1;
    (this.state.inventory[id] ||= []).push({ source: station.id, count, cycle: this.state.seedCycle, window: this.window, at: Date.now() });
    state.claimed.push(id);
    if (crop.tier === 2) state.pity.rare = 0;
    if (crop.tier === 3) state.pity.legendary = 0;
    this.save();
    this.ctx.sound.chime([523, 659, 784]);
    this.ctx.toast('Picked up 1 ' + displayName(crop, this.state.discovered) + ' seed.');
    this.openStation(station);
  }

  consume(id) {
    const packets = (this.state.inventory[id] || []).filter((packet) => packet.count > 0).sort((a, b) => a.at - b.at || a.source.localeCompare(b.source));
    const packet = packets[0];
    if (!packet) return null;
    packet.count--;
    this.state.inventory[id] = packets.filter((item) => item.count > 0);
    return packet;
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

  plant(id) {
    const crop = BY_ID[id];
    if (!crop || !this.target || !pointInRing(this.ctx.farmRing, this.target.x, this.target.z) || !this.validGround(this.target.x, this.target.z)) return this.ctx.toast('That planting spot is no longer clear.');
    const packet = this.consume(id);
    if (!packet) return;
    const plantedAt = Date.now();
    const plant = { id: plantedAt.toString(36) + '-' + hash(id + ':' + this.target.x + ':' + this.target.z).toString(36), crop: id, source: packet.source, seedCycle: packet.cycle, seedWindow: packet.window, x: this.target.x, z: this.target.z, stage: 0, tendedAt: plantedAt, wineWindows: [] };
    plant.root = plantModel(crop, 0);
    plant.root.position.set(plant.x, heightAt(plant.x, plant.z), plant.z);
    this.plants.push(plant);
    this.state.lastSeed = id;
    this.group.add(plant.root);
    this.save();
    this.close();
    this.ctx.toast('Planted ' + displayName(crop, this.state.discovered) + '. Tend it to help it grow.');
  }

  tend(plant) {
    const now = Date.now();
    const crop = BY_ID[plant.crop], needed = STAGES[crop.tier];
    if (plant.stage >= needed) return this.harvest(plant);
    if (plant.tendedAt && now - plant.tendedAt < TEND_MS) {
      const seconds = Math.ceil((TEND_MS - (now - plant.tendedAt)) / 1000);
      return this.ctx.toast('Ready to tend in ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + '.');
    }
    plant.stage++;
    plant.tendedAt = now;
    this.rebuildPlant(plant);
    this.save();
    this.ctx.sound.chime([440, 554, 659]);
    this.ctx.toast((this.ctx.weather() === 'rain' ? 'Tended' : 'Watered and tended') + ' · growth ' + plant.stage + '/' + needed);
  }

  harvest(plant) {
    const crop = BY_ID[plant.crop], rand = random(hash(plant.id + ':harvest'));
    const value = crop.range[0] + (crop.range[1] - crop.range[0]) * (0.15 + rand() * 0.85);
    const previous = this.state.records[crop.id];
    const record = previous == null || value > previous;
    if (record) this.state.records[crop.id] = value;
    const first = !this.state.discovered[crop.id];
    this.state.discovered[crop.id] = true;
    this.state.harvests++;
    const pity = this.state.pity[plant.source] ||= { rare: 0, legendary: 0 };
    pity.rare++;
    pity.legendary++;
    const completesCycle = plant.seedWindow === this.window && plant.seedCycle === this.state.seedCycle && ++this.state.cycleHarvests >= 9;
    this.group.remove(plant.root);
    this.plants.splice(this.plants.indexOf(plant), 1);
    this.nearPlant = null;
    if (completesCycle) {
      this.state.seedCycle++;
      this.state.cycleHarvests = 0;
      this.initializeWindow();
      this.ctx.toast('All nine plants harvested · every seed station has restocked.');
    }
    this.save();
    stash({ k: 'garden', id: crop.id, v: Math.round(value * 100) / 100 });
    this.showCard(crop, value, first, record, previous);
    this.ctx.sound.chime(crop.tier === 3 ? [523, 659, 784, 1047] : [440, 554 + crop.tier * 50, 659 + crop.tier * 60]);
    this.ctx.net?.send('farmharvest', { id: crop.id, value });
  }

  showCard(crop, value, first, record, previous) {
    this.card.className = 'tier' + crop.tier + ' pop';
    this.card.querySelector('.farm-icon').textContent = crop.icon;
    this.card.querySelector('.fc-tier').textContent = TIERS[crop.tier] + ' · ' + crop.category.slice(0, -1);
    this.card.querySelector('.fc-name').textContent = crop.name;
    this.card.querySelector('.fc-size').textContent = formatMeasure(crop, value);
    this.card.querySelector('.fc-note').textContent = crop.note;
    const best = first ? 'Species discovered! · First harvest' : record ? 'New personal best!' : 'Personal best: ' + formatMeasure(crop, previous);
    this.card.querySelector('.fc-best').textContent = best + ' · ' + this.state.harvests + ' harvested · in your backpack';
    this.card.hidden = false;
    this.cardUntil = performance.now() + (crop.tier >= 2 ? 6500 : 5000);
    requestAnimationFrame(() => this.card.classList.remove('pop'));
  }

  attachNet() {
    this.ctx.net?.on('farmharvest', (data, id, peer) => {
      const crop = BY_ID[data?.id];
      if (!crop || !peer || performance.now() - (this.remoteFinds.get(id) || 0) < 4000) return;
      this.remoteFinds.set(id, performance.now());
      const value = Math.max(crop.range[0], Math.min(crop.range[1], Number(data.value) || crop.range[0]));
      this.ctx.chat?.system(peer.name + ' harvested ' + crop.name + ' (' + formatMeasure(crop, value) + ')!');
    });
  }

  act() {
    if (this.ctx.busy?.()) return false;
    if (this.nearStation) { this.openStation(this.nearStation); return true; }
    if (this.nearPlant) { this.tend(this.nearPlant); return true; }
    return false;
  }

  get prompt() {
    if (this.ctx.busy?.()) return '';
    const interact = this.ctx.interactHint?.() || '<kbd>E</kbd>';
    if (this.nearStation) return interact + ' Browse ' + this.nearStation.name + ' seeds';
    if (this.nearPlant) {
      const crop = BY_ID[this.nearPlant.crop], ready = this.nearPlant.stage >= STAGES[crop.tier];
      if (ready) return interact + ' Harvest ' + displayName(crop, this.state.discovered);
      const remaining = this.nearPlant.tendedAt ? TEND_MS - (Date.now() - this.nearPlant.tendedAt) : 0;
      if (remaining > 0) {
        const seconds = Math.ceil(remaining / 1000);
        return 'Ready to tend in ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
      }
      return interact + ' ' + (this.ctx.weather() === 'rain' ? 'Tend plant' : 'Water &amp; tend');
    }
    if (this.plants.length < MAX_PLANTS && this.plantingTarget()) return (this.ctx.plantHint?.() || '<kbd>V</kbd>') + ' Plant seeds';
    return '';
  }

  markers() {
    return {
      stations: this.stations.map(({ x, z, name }) => ({ x, z, name })),
      plants: this.plants.map(({ x, z }) => ({ x, z })),
    };
  }

  update(now = performance.now()) {
    const windowId = Math.floor(Date.now() / WINDOW_MS);
    if (windowId !== this.window) {
      this.window = windowId;
      this.state.offerWindow = windowId;
      this.state.seedCycle = 0;
      this.state.cycleHarvests = 0;
      this.initializeWindow();
      if (this.open && this.panel.dataset.mode === 'station' && this.currentStation) this.openStation(this.currentStation);
    }
    if (this.cardUntil && now > this.cardUntil) { this.card.hidden = true; this.cardUntil = 0; }
    if (this.ctx.weather() === 'rain') for (const plant of this.plants) {
      if (plant.stage >= STAGES[BY_ID[plant.crop].tier] || plant.wineSpawned || Math.hypot(plant.x - this.ctx.player.pos.x, plant.z - this.ctx.player.pos.z) < 50 || plant.wineWindows.includes(windowId)) continue;
      plant.wineWindows.push(windowId);
      if (random(hash(plant.id + ':wine:' + windowId))() < 0.08) {
        const target = this.wineTarget(plant, windowId);
        if (target) plant.wineSpawned = !!this.ctx.spawnWine?.({ plantId: plant.id, ...target, window: windowId });
      }
      this.save();
    }
    if (now < this.checkAt) return;
    this.checkAt = now + 180;
    let station = null, stationDistance = 2.8;
    for (const item of this.stations) {
      const distance = Math.hypot(item.x - this.ctx.player.pos.x, item.z - this.ctx.player.pos.z);
      item.root.visible = distance < 500;
      if (distance < stationDistance) { station = item; stationDistance = distance; }
    }
    let plant = null, plantDistance = 2.2;
    for (const item of this.plants) {
      const distance = Math.hypot(item.x - this.ctx.player.pos.x, item.z - this.ctx.player.pos.z);
      item.root.visible = distance < 220;
      if (distance < plantDistance) { plant = item; plantDistance = distance; }
    }
    this.nearStation = station;
    this.nearPlant = station ? null : plant;
  }
}
