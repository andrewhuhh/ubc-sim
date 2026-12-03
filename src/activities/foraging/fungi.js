import * as THREE from 'three';
import { dismissable, autoclose } from '../../ui/ui.js';
import { pointInRing } from '../../world/physics.js';
import { heightAt, slopeAt, WATER_LEVEL } from '../../world/terrain.js';
import { OAK, MAPLE, FIR, CEDAR, treeSpec } from '../../world/trees.js';
import { isClear } from '../../world/clear.js';
import { FUNGI, SPAWN_WINDOW as WINDOW_MS } from './fungiloot.js';
import { economy, request } from '../../net/ledger.js';
import { saves } from '../../net/saves.js';
import { gameNow } from '../../net/clock.js';
import { now as realNow } from '../../core/realtime.js';
import { Studio } from '../../render/studio.js';
import { price } from '../../economy/prices.js';
import { money } from '../../economy/wallet.js';
import { FULL } from '../../economy/inventory.js';

const SAFE_RADIUS = 250;
const SPAWN_KEY = 'ubcsim.fungiSpawns';
const tmpNormal = new THREE.Vector3();
const MATERIALS = new Map();
const DRAW_RADIUS = 220;
const BATCH_MATERIAL = new THREE.MeshStandardMaterial({ roughness: 0.88, flatShading: true });
const NEST_PROFILE = [new THREE.Vector2(0.05, 0), new THREE.Vector2(0.38, 0.03), new THREE.Vector2(0.55, 0.2), new THREE.Vector2(0.6, 0.48), new THREE.Vector2(0.5, 0.58), new THREE.Vector2(0.34, 0.5)];
const GEO = {
  stem: new THREE.CylinderGeometry(0.055, 0.075, 1, 7),
  cap: new THREE.SphereGeometry(0.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
  spot: new THREE.SphereGeometry(1, 5, 3),
  shelf: new THREE.SphereGeometry(0.19, 10, 5),
  puff: new THREE.DodecahedronGeometry(1, 1),
  body: new THREE.DodecahedronGeometry(1, 2),
  tooth: new THREE.ConeGeometry(0.018, 1, 5),
  fold: new THREE.CylinderGeometry(0.035, 0.05, 1, 6),
  nest: new THREE.LatheGeometry(NEST_PROFILE, 24),
  egg: new THREE.SphereGeometry(1, 10, 7),
};

const BY_ID = Object.fromEntries(FUNGI.map((it) => [it.id, it]));

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function random(seed) {
  let s = seed || 1;
  return () => {
    s += 0x6d2b79f5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const season = () => gameNow().season;

function weighted(items, weight, rand) {
  let r = rand() * items.reduce((sum, item) => sum + weight(item), 0);
  for (const item of items) if ((r -= weight(item)) <= 0) return item;
  return items[items.length - 1];
}

function fmtKg(kg) {
  return kg < 0.1 ? Math.round(kg * 1000) + ' g' : kg.toFixed(1) + ' kg';
}

function bounds(area) {
  let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
  for (let i = 0; i < area.p.length; i += 2) {
    minx = Math.min(minx, area.p[i]); maxx = Math.max(maxx, area.p[i]);
    minz = Math.min(minz, area.p[i + 1]); maxz = Math.max(maxz, area.p[i + 1]);
  }
  return { ...area, minx, minz, maxx, maxz, rings: [area.p, ...(area.h || [])] };
}

function inArea(area, x, z) {
  return area.rings.reduce((inside, ring) => pointInRing(ring, x, z) ? !inside : inside, false);
}

function makeMaterials(spec) {
  if (MATERIALS.has(spec.id)) return MATERIALS.get(spec.id);
  const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.88, flatShading: true, ...extra });
  const materials = {
    cap: material(spec.cap),
    stem: material(spec.stem || spec.accent || '#ddd2b8'),
    accent: material(spec.accent || spec.cap),
    spot: material('#f4ead1'),
  };
  MATERIALS.set(spec.id, materials);
  return materials;
}

function makeCluster(spec, size, rand) {
  const root = new THREE.Group();
  const mat = makeMaterials(spec);
  const addCap = (x, z, scale, lean = 0) => {
    const h = 0.22 + scale * 0.28;
    const stem = new THREE.Mesh(GEO.stem, mat.stem);
    stem.position.set(x, h / 2, z);
    stem.scale.y = h;
    stem.rotation.z = lean;
    const cap = new THREE.Mesh(GEO.cap, mat.cap);
    cap.scale.set(scale, 0.42 + scale * 0.18, scale);
    cap.position.set(x + Math.sin(lean) * h * 0.35, h, z);
    if (spec.spots) {
      for (let i = 0; i < 5; i++) {
        const a = rand() * Math.PI * 2, r = rand() * 0.12 * scale;
        const spot = new THREE.Mesh(GEO.spot, mat.spot);
        spot.scale.setScalar(0.018);
        spot.position.set(cap.position.x + Math.cos(a) * r, h + 0.09 * scale, cap.position.z + Math.sin(a) * r);
        root.add(spot);
      }
    }
    root.add(stem, cap);
  };

  if (spec.family === 'cap') {
    const n = 2 + Math.round(size * 5);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, r = i ? 0.12 + rand() * 0.34 : 0;
      addCap(Math.cos(a) * r, Math.sin(a) * r, 0.65 + rand() * 0.7, (rand() - 0.5) * 0.18);
    }
  } else if (spec.family === 'shelf') {
    const n = 3 + Math.round(size * 6);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, r = 0.05 + rand() * 0.28;
      const shelf = new THREE.Mesh(GEO.shelf, i % 2 ? mat.cap : mat.accent);
      shelf.scale.set(0.8 + rand() * 0.7, 0.18, 0.6 + rand() * 0.5);
      shelf.position.set(Math.cos(a) * r, 0.06 + i * 0.025, Math.sin(a) * r);
      shelf.rotation.y = a;
      root.add(shelf);
    }
  } else if (spec.family === 'puff') {
    const n = 3 + Math.round(size * 7);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, r = rand() * 0.32, s = 0.08 + rand() * 0.12;
      const puff = new THREE.Mesh(GEO.puff, i % 3 ? mat.cap : mat.accent);
      puff.scale.setScalar(s);
      puff.position.set(Math.cos(a) * r, s * 0.8, Math.sin(a) * r);
      root.add(puff);
    }
  } else if (spec.family === 'mane') {
    const body = new THREE.Mesh(GEO.body, mat.cap);
    body.scale.setScalar(0.28 + size * 0.08);
    body.position.y = 0.32;
    root.add(body);
    for (let i = 0; i < 22; i++) {
      const a = rand() * Math.PI * 2, r = rand() * 0.24, h = 0.08 + rand() * 0.2;
      const tooth = new THREE.Mesh(GEO.tooth, mat.accent);
      tooth.scale.y = h;
      tooth.position.set(Math.cos(a) * r, 0.18 + rand() * 0.25, Math.sin(a) * r);
      tooth.rotation.z = Math.PI;
      root.add(tooth);
    }
  } else if (spec.family === 'coral') {
    for (let i = 0; i < 18; i++) {
      const a = rand() * Math.PI * 2, r = rand() * 0.28, h = 0.18 + rand() * 0.35;
      const fold = new THREE.Mesh(GEO.fold, i % 3 ? mat.cap : mat.accent);
      const width = 0.75 + rand() * 0.6;
      fold.scale.set(width, h, width);
      fold.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      fold.rotation.z = (rand() - 0.5) * 0.35;
      root.add(fold);
    }
  } else if (spec.family === 'nest') {
    const cup = new THREE.Mesh(GEO.nest, mat.cap);
    cup.scale.setScalar(0.85 + size * 0.35);
    root.add(cup);
    const eggs = 4 + Math.round(size * 3);
    for (let i = 0; i < eggs; i++) {
      const a = rand() * Math.PI * 2, r = rand() * 0.26;
      const egg = new THREE.Mesh(GEO.egg, mat.accent);
      const s = 0.09 + rand() * 0.025;
      egg.scale.set(s, s * 0.6, s);
      egg.position.set(Math.cos(a) * r, 0.47 + rand() * 0.035, Math.sin(a) * r);
      root.add(egg);
    }
  }

  const scale = spec.family === 'nest' ? 1 : 0.8 + size * 0.55;
  root.scale.setScalar(scale);
  root.rotation.y = rand() * Math.PI * 2;
  root.traverse((obj) => { if (obj.isMesh) { obj.castShadow = true; obj.receiveShadow = true; } });
  return root;
}

function addParts(spawn) {
  const root = makeCluster(spawn.spec, spawn.size, random(hashString(spawn.id + ':model')));
  root.position.set(spawn.x, spawn.y ?? heightAt(spawn.x, spawn.z) + 0.04, spawn.z);
  if (spawn.mounted) root.rotation.y = spawn.face + Math.PI;
  root.updateMatrixWorld(true);
  spawn.y0 = root.position.y;
  spawn.parts = [];
  root.traverse((o) => { if (o.isMesh) spawn.parts.push([o.geometry, o.matrixWorld.clone(), o.material.color]); });
}

export class Fungi {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.group.name = 'fungi';
    this.batches = new Map();
    this.drawnAt = null;
    ctx.scene.add(this.group);
    this.areas = ctx.areas.map(bounds);
    this.areaKinds = new Map();
    for (const area of this.areas) {
      if (!this.areaKinds.has(area.t)) this.areaKinds.set(area.t, []);
      this.areaKinds.get(area.t).push(area);
    }
    this.window = Math.floor(realNow() / WINDOW_MS);
    const spawnState = this.loadSpawnState();
    this.rainEnriched = spawnState.rain || ctx.weather() === 'rain';
    this.harvested = spawnState.harvested;
    saves.onReplace('cultivatedFungi', () => { this.cultivated = this.loadCultivated(); });
    this.cultivated = this.loadCultivated();
    this.spawns = [];
    this.near = null;
    this.remoteFinds = new Map();
    this.checkAt = 0;
    this.cardUntil = 0;
    this.buildHud();
    this.refresh(false);
    this.attachNet(ctx.net);
  }

  get log() {
    return economy().fungi;
  }

  loadSpawnState() {
    try {
      const v = JSON.parse(localStorage.getItem(SPAWN_KEY));
      if (v?.window === this.window && Array.isArray(v.harvested)) return { harvested: new Set(v.harvested.filter((id) => typeof id === 'string')), rain: !!v.rain };
    } catch {}
    return { harvested: new Set(), rain: false };
  }

  loadCultivated() {
    const value = saves.get('cultivatedFungi');
    if (Array.isArray(value)) return value.filter((spawn) => spawn?.plantId && Number.isFinite(spawn.x) && Number.isFinite(spawn.z));
    return [];
  }

  save() {
    try {
      localStorage.setItem(SPAWN_KEY, JSON.stringify({ window: this.window, rain: this.rainEnriched, harvested: [...this.harvested] }));
    } catch {}
    saves.set('cultivatedFungi', this.cultivated);
  }

  buildHud() {
    const card = document.createElement('div');
    card.id = 'fungi-card';
    card.hidden = true;
    card.innerHTML = '<img alt=""><div class="fc-text"><b class="fc-name"></b><span class="fc-size"></span><span class="fc-grade"></span></div><b class="fc-price"></b>';
    document.getElementById('hud').append(card);
    this.card = dismissable(card);
    this.icon = card.querySelector('img');
  }

  validGround(x, z, kinds, deep = false) {
    if (heightAt(x, z) < WATER_LEVEL + 1 || slopeAt(x, z, tmpNormal).y < 0.84 || this.ctx.physics.buildingAt(x, z)) return false;
    const hit = this.ctx.surface.at(x, z);
    if (!kinds.includes(hit.t)) return false;
    return isClear(x, z, deep ? 22 : 2.5);
  }

  sampleArea(kinds, rand, deep = false) {
    const pool = kinds.flatMap((kind) => this.areaKinds.get(kind) || []);
    for (let tries = 0; tries < 80; tries++) {
      const area = pool[Math.floor(rand() * pool.length)];
      if (!area) return null;
      const x = area.minx + rand() * (area.maxx - area.minx), z = area.minz + rand() * (area.maxz - area.minz);
      if (inArea(area, x, z) && this.validGround(x, z, kinds, deep)) return { x, z };
    }
    return null;
  }

  sampleTree(spec, rand) {
    const allowed = spec.habitat === 'hardwood' ? [OAK, MAPLE] : spec.habitat === 'conifer' ? [FIR, CEDAR] : spec.habitat === 'cedar' ? [CEDAR] : [OAK, MAPLE, FIR, CEDAR];
    for (let tries = 0; tries < 100; tries++) {
      const tree = this.ctx.trees[Math.floor(rand() * this.ctx.trees.length)];
      const treeInfo = treeSpec(tree);
      if (!allowed.includes(treeInfo.sp) || treeInfo.s < (spec.habitat === 'cedar' ? 1.05 : 0.8)) continue;
      const mounted = spec.family === 'shelf' || spec.family === 'mane';
      const a = rand() * Math.PI * 2, d = mounted ? 0.28 * treeInfo.s + 0.12 : spec.habitat === 'cedar' ? 0.75 : 0.9 + rand() * 1.4;
      const x = tree[0] + Math.cos(a) * d, z = tree[1] + Math.sin(a) * d;
      if (this.validGround(x, z, ['wood', 'scrub', 'dirt', 'grass', 'park', 'garden'], spec.habitat === 'cedar')) return { x, z, mounted, y: mounted ? heightAt(tree[0], tree[1]) + 0.45 + rand() * 1.1 : null, face: a };
    }
    return null;
  }

  place(spec, rand) {
    if (spec.habitat === 'lawn') return this.sampleArea(['grass', 'park', 'garden'], rand);
    if (spec.habitat === 'wood') return this.sampleArea(['wood', 'scrub', 'dirt'], rand);
    if (spec.habitat === 'deep') return this.sampleArea(['wood'], rand, true);
    return this.sampleTree(spec, rand);
  }

  makeSet(rain) {
    const out = [];
    const make = (prefix, budgets, raining) => {
      const rand = random(hashString(this.window + ':' + prefix));
      const currentSeason = season();
      for (let tier = 0; tier < budgets.length; tier++) {
        const pool = FUNGI.filter((it) => !it.cultivated && it.tier === tier && (!it.rainOnly || raining));
        for (let i = 0; i < budgets[tier]; i++) {
          const spec = weighted(pool, (it) => it.weight * (it.seasons[currentSeason] || 1) * (raining ? it.rain || 1 : 1), rand);
          const at = this.place(spec, rand);
          if (!at) continue;
          const size = Math.pow(rand(), 1.5), mass = spec.kg[0] + (spec.kg[1] - spec.kg[0]) * size;
          out.push({ id: this.window + ':' + prefix + ':' + tier + ':' + i, spec, size, mass, rain: raining, ...at });
        }
      }
    };
    make('base', [90, 28, 8], false);
    if (rain) {
      make('rain', [44, 16, 4], true);
      const rand = random(hashString(this.window + ':legendary'));
      if (rand() < 0.45) {
        const spec = BY_ID.thunderbird, at = this.place(spec, rand);
        if (at) out.push({ id: this.window + ':legendary', spec, size: rand(), mass: spec.kg[0] + (spec.kg[1] - spec.kg[0]) * Math.pow(rand(), 1.5), rain: true, ...at });
      }
    }
    return out;
  }

  refresh(preserveNear) {
    const generated = this.makeSet(this.rainEnriched);
    const keep = preserveNear ? this.spawns.filter((spawn) => !spawn.cultivated && !this.harvested.has(spawn.id) && Math.hypot(spawn.x - this.ctx.player.pos.x, spawn.z - this.ctx.player.pos.z) < SAFE_RADIUS) : [];
    const keptIds = new Set(keep.map((spawn) => spawn.id));
    const next = [...keep, ...generated.filter((spawn) => !keptIds.has(spawn.id) && (!preserveNear || Math.hypot(spawn.x - this.ctx.player.pos.x, spawn.z - this.ctx.player.pos.z) >= SAFE_RADIUS))];
    this.spawns = [...next.filter((spawn) => !this.harvested.has(spawn.id)), ...this.cultivated.map((spawn) => ({ ...spawn, id: 'cultivated:' + spawn.plantId, spec: BY_ID.winecap, cultivated: true }))];
    for (const spawn of this.spawns) addParts(spawn);
    this.redraw();
  }

  redraw() {
    const { x, z } = this.ctx.player.pos, byGeo = new Map();
    this.drawnAt = { x, z };
    for (const spawn of this.spawns) {
      if (Math.hypot(spawn.x - x, spawn.z - z) >= DRAW_RADIUS) continue;
      for (const part of spawn.parts) {
        if (!byGeo.has(part[0])) byGeo.set(part[0], []);
        byGeo.get(part[0]).push(part);
      }
    }
    for (const [geo, mesh] of this.batches) if (!byGeo.has(geo)) mesh.visible = false;
    for (const [geo, list] of byGeo) {
      let mesh = this.batches.get(geo);
      if (!mesh || mesh.instanceMatrix.count < list.length) {
        if (mesh) {
          this.group.remove(mesh);
          mesh.dispose();
        }
        mesh = new THREE.InstancedMesh(geo, BATCH_MATERIAL, Math.ceil(list.length * 1.5));
        mesh.castShadow = mesh.receiveShadow = true;
        this.batches.set(geo, mesh);
        this.group.add(mesh);
      }
      list.forEach(([, matrix, color], i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, color);
      });
      mesh.count = list.length;
      mesh.visible = true;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }

  spawnCultivated({ plantId, x, z, window }) {
    if (!plantId || this.cultivated.some((spawn) => spawn.plantId === plantId)) return false;
    const rand = random(hashString(plantId + ':winecap:' + window));
    const spec = BY_ID.winecap;
    const spawn = { plantId, x, z, window, size: 0.35 + rand() * 0.65, mass: spec.kg[0] + (spec.kg[1] - spec.kg[0]) * rand() };
    this.cultivated.push(spawn);
    const live = { ...spawn, id: 'cultivated:' + plantId, spec, cultivated: true };
    addParts(live);
    this.spawns.push(live);
    this.redraw();
    this.save();
    return true;
  }

  get prompt() {
    return this.near ? (this.ctx.interact?.() || '<kbd>E</kbd>') + ' Harvest ' + this.near.spec.name : '';
  }

  model(id) {
    const spec = BY_ID[id];
    return spec ? makeCluster(spec, 0.35, random(hashString(id + ':bag'))) : null;
  }

  photo(spec) {
    if (!this.ctx.renderer) return null;
    this.photos ??= new Map();
    if (!this.photos.has(spec.id)) {
      this.studio ??= new Studio(this.ctx.renderer);
      this.photos.set(spec.id, this.studio.photo(makeCluster(spec, 0.55, random(hashString(spec.id + ':photo'))), { elev: 0.5, backdrop: 'forest', seed: spec.id }));
    }
    return this.photos.get(spec.id);
  }

  act() {
    const spawn = this.near;
    if (!spawn || this.ctx.player.riding || this.ctx.player.swimming || this.ctx.interiors.inside) return false;
    this.harvested.add(spawn.id);
    if (spawn.cultivated) this.cultivated = this.cultivated.filter((item) => item.plantId !== spawn.plantId);
    this.spawns.splice(this.spawns.indexOf(spawn), 1);
    this.redraw();
    this.near = null;
    this.save();
    const rain = this.ctx.weather() === 'rain';
    request({ t: 'forage', id: spawn.spec.id, kg: Math.min(spawn.spec.kg[1] * 1.25, spawn.mass * (rain ? 1.2 : 1)), rain }).then((r) => {
      if (!r.ok) return this.ctx.toast?.(r.err === 'full' ? FULL : 'It crumbled in your hands', 1800);
      const { kg, prev } = r, record = prev == null || kg > prev;
      this.showCard(spawn.spec, kg, record ? (prev == null ? 'First find' : 'Heaviest yet') : '');
      this.ctx.sound.chime(spawn.spec.tier === 3 ? [523, 659, 784, 1047] : [440, 554 + spawn.spec.tier * 45, 659 + spawn.spec.tier * 60]);
      this.ctx.net?.send('fungifind', { id: spawn.spec.id, kg });
    });
    return true;
  }

  iconOf(spec) {
    if (!this.ctx.renderer) return '';
    this.icons ??= new Map();
    if (!this.icons.has(spec.id)) {
      this.studio ??= new Studio(this.ctx.renderer);
      this.icons.set(spec.id, this.studio.icon(this.model(spec.id), { elev: 0.5 }));
    }
    return this.icons.get(spec.id);
  }

  showCard(spec, kg, best) {
    const el = this.card, grade = el.querySelector('.fc-grade');
    this.icon.src = this.iconOf(spec);
    el.className = 'tier' + spec.tier;
    el.querySelector('.fc-name').textContent = spec.name;
    el.querySelector('.fc-size').textContent = fmtKg(kg);
    grade.className = 'fc-grade' + (spec.toxic ? ' toxic' : '');
    grade.innerHTML = [best && '<b>' + best + '</b>', spec.toxic && '<b>Toxic</b>'].filter(Boolean).join(' · ');
    el.querySelector('.fc-price').textContent = money(price({ k: 'fungi', id: spec.id, kg }));
    el.hidden = false;
    void el.offsetWidth;
    el.classList.add('pop');
    this.cardUntil = performance.now() + (spec.tier >= 2 ? 6500 : 5000);
    autoclose(el, this.cardUntil - performance.now());
  }

  attachNet(net) {
    net?.on('fungifind', (data, id, peer) => {
      const spec = BY_ID[data?.id];
      if (!spec || !peer) return;
      const now = performance.now();
      if (now - (this.remoteFinds.get(id) || 0) < 4000) return;
      this.remoteFinds.set(id, now);
      const kg = Math.max(spec.kg[0], Math.min(spec.kg[1] * 1.25, Number(data.kg) || spec.kg[0]));
      const what = spec.tier === 3 ? ' discovered the ' + spec.name + '!' : ' harvested a ' + fmtKg(kg) + ' ' + spec.name + ' cluster!';
      this.ctx.chat?.system(peer.name + what);
    });
  }

  update(now = performance.now()) {
    const windowId = Math.floor(realNow() / WINDOW_MS);
    if (windowId !== this.window) {
      this.window = windowId;
      const spawnState = this.loadSpawnState();
      this.harvested = spawnState.harvested;
      this.rainEnriched = spawnState.rain || this.ctx.weather() === 'rain';
      this.refresh(true);
      this.save();
    } else if (!this.rainEnriched && this.ctx.weather() === 'rain') {
      this.rainEnriched = true;
      this.refresh(true);
      this.save();
    }
    if (this.cardUntil && now > this.cardUntil) { this.card.hidden = true; this.cardUntil = 0; }
    if (now < this.checkAt) return;
    this.checkAt = now + 180;
    let nearest = null, best = 2.2;
    const { pos } = this.ctx.player;
    if (Math.hypot(pos.x - this.drawnAt.x, pos.z - this.drawnAt.z) > 20) this.redraw();
    for (const spawn of this.spawns) {
      const d = Math.hypot(spawn.x - pos.x, spawn.z - pos.z);
      if (d < best && Math.abs(spawn.y0 - pos.y) < 2) { best = d; nearest = spawn; }
    }
    this.near = nearest;
  }
}
