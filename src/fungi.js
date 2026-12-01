import * as THREE from 'three';
import { dismissable } from './ui.js';
import { pointInRing } from './physics.js';
import { heightAt, slopeAt, WATER_LEVEL } from './terrain.js';
import { OAK, MAPLE, FIR, CEDAR, treeSpec } from './trees.js';

const TIERS = ['Common', 'Uncommon', 'Rare', 'Legendary'];
const WINDOW_MS = 6 * 60 * 60 * 1000;
const SAFE_RADIUS = 250;
const ROAD_CELL = 64;
const STORE_KEY = 'ubcsim.fungi';
const SPAWN_KEY = 'ubcsim.fungiSpawns';
const CULTIVATED_KEY = 'ubcsim.cultivatedFungi';
const tmpNormal = new THREE.Vector3();
const MATERIALS = new Map();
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

const FUNGI = [
  { id: 'shaggy', name: 'Shaggy mane', tier: 0, habitat: 'lawn', kg: [0.15, 1.8], weight: 7, rain: 1.8, seasons: { fall: 2.2, spring: 1.3 }, family: 'cap', cap: '#ebe7d8', stem: '#ded9c8', note: 'A quick-lived ink cap of lawns and disturbed ground.' },
  { id: 'turkey', name: 'Turkey tail', tier: 0, habitat: 'tree', kg: [0.08, 1.2], weight: 6, rain: 1.3, seasons: { fall: 1.6, winter: 1.3 }, family: 'shelf', cap: '#8d5c43', accent: '#d8b87a', note: 'Layered fans recycle fallen and aging wood.' },
  { id: 'oyster', name: 'Oyster mushroom', tier: 0, habitat: 'hardwood', kg: [0.2, 2.4], weight: 5, rain: 1.7, seasons: { fall: 1.8, spring: 1.4 }, family: 'shelf', cap: '#c8c4b8', accent: '#f0eadc', note: 'Pale shelves fruit from hardwood after wet weather.' },
  { id: 'puffball', name: 'Gem-studded puffball', tier: 0, habitat: 'wood', kg: [0.05, 0.9], weight: 5, rain: 1.4, seasons: { fall: 2 }, family: 'puff', cap: '#e9dfbe', accent: '#b7a77f', note: 'A woodland puffball covered in tiny pearly spines.' },
  { id: 'amanita', name: 'Fly agaric', tier: 1, habitat: 'tree', kg: [0.15, 1.6], weight: 4, rain: 1.8, seasons: { fall: 2.5 }, family: 'cap', cap: '#c94735', stem: '#e9dfc7', spots: true, toxic: true, note: 'Iconic, beautiful and toxic. Do not eat it.' },
  { id: 'conk', name: "Artist's conk", tier: 1, habitat: 'tree', kg: [0.5, 5.5], weight: 3.5, rain: 1.1, seasons: { summer: 1.3, fall: 1.5 }, family: 'shelf', cap: '#72503d', accent: '#d8c7a4', note: 'Its pale underside bruises dark enough to draw on.' },
  { id: 'lion', name: "Lion's mane", tier: 1, habitat: 'hardwood', kg: [0.25, 2.8], weight: 2.4, rain: 1.7, seasons: { fall: 2.2 }, family: 'mane', cap: '#eee1bd', accent: '#d2bd91', note: 'A cascading tooth fungus associated with hardwood.' },
  { id: 'lobster', name: 'Lobster mushroom', tier: 1, habitat: 'wood', kg: [0.2, 2.2], weight: 2.8, rain: 1.6, seasons: { summer: 1.5, fall: 2 }, family: 'cap', cap: '#d96335', stem: '#e08a55', note: 'A parasitic fungus transforms its host into a red-orange form.' },
  { id: 'chanterelle', name: 'Pacific golden chanterelle', tier: 2, habitat: 'deep', kg: [0.2, 2.6], weight: 2.6, rain: 2.3, seasons: { fall: 3, winter: 1.2 }, family: 'cap', cap: '#e7a62f', stem: '#d98f24', note: 'British Columbia’s provincial mushroom, hidden in mature forest.' },
  { id: 'matsutake', name: 'Pine mushroom', tier: 2, habitat: 'conifer', kg: [0.15, 1.8], weight: 1.6, rain: 2, seasons: { fall: 3.2 }, family: 'cap', cap: '#b98b61', stem: '#eee0c6', note: 'A prized aromatic mushroom of older conifer forest.' },
  { id: 'cauliflower', name: 'Cauliflower mushroom', tier: 2, habitat: 'conifer', kg: [0.5, 6.5], weight: 1.3, rain: 1.8, seasons: { fall: 2.7 }, family: 'coral', cap: '#e4d2aa', accent: '#ba9d72', note: 'Ruffled folds rise beside the roots of a mature conifer.' },
  { id: 'thunderbird', name: "Thunderbird's Nest", tier: 3, habitat: 'cedar', kg: [2, 8], weight: 1, rainOnly: true, seasons: { fall: 2 }, family: 'nest', cap: '#172f55', accent: '#f2a900', note: 'One enormous, fictional bird’s-nest fungus. Not edible.' },
  { id: 'winecap', name: 'Wine cap', tier: 1, habitat: 'cultivated', kg: [0.18, 1.9], weight: 0, cultivated: true, family: 'cap', cap: '#7f2638', stem: '#e7ddc3', note: 'A burgundy-capped garden mushroom fruiting from tended soil.' },
];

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

function season() {
  const month = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', month: 'numeric' }).format(new Date()));
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  if (month >= 9 && month <= 11) return 'fall';
  return 'winter';
}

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

function drawIcon(canvas, spec) {
  canvas.width = 192; canvas.height = 144;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, 192, 144);
  g.fillStyle = '#edf0e4'; g.fillRect(0, 0, 192, 144);
  g.strokeStyle = '#1d1f23'; g.lineWidth = 5; g.lineJoin = 'round';
  if (spec.family === 'nest') {
    g.fillStyle = spec.cap;
    g.beginPath(); g.ellipse(96, 82, 62, 39, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#d9cfaf';
    g.beginPath(); g.ellipse(96, 76, 48, 28, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = spec.accent;
    for (const [x, y] of [[72, 75], [97, 67], [120, 79], [91, 88], [113, 60]]) { g.beginPath(); g.ellipse(x, y, 10, 7, -0.2, 0, Math.PI * 2); g.fill(); g.stroke(); }
    return;
  }
  const count = spec.family === 'shelf' ? 4 : 3;
  for (let i = 0; i < count; i++) {
    const x = 62 + i * 34, h = 34 + i * 6;
    g.fillStyle = spec.stem || '#e2d7bd'; g.fillRect(x - 7, 105 - h, 14, h); g.strokeRect(x - 7, 105 - h, 14, h);
    g.fillStyle = spec.cap;
    g.beginPath(); g.ellipse(x, 105 - h, 27, spec.family === 'puff' ? 23 : 12, 0, Math.PI, Math.PI * 2); g.closePath(); g.fill(); g.stroke();
  }
}

export class Fungi {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.group.name = 'fungi';
    ctx.scene.add(this.group);
    this.areas = ctx.areas.map(bounds);
    this.areaKinds = new Map();
    for (const area of this.areas) {
      if (!this.areaKinds.has(area.t)) this.areaKinds.set(area.t, []);
      this.areaKinds.get(area.t).push(area);
    }
    this.roadGrid = new Map();
    for (const road of ctx.roads) for (let i = 0; i + 3 < road.p.length; i += 2) {
      const segment = [road.p[i], road.p[i + 1], road.p[i + 2], road.p[i + 3], road.w / 2];
      const minx = Math.floor((Math.min(segment[0], segment[2]) - 25) / ROAD_CELL), maxx = Math.floor((Math.max(segment[0], segment[2]) + 25) / ROAD_CELL);
      const minz = Math.floor((Math.min(segment[1], segment[3]) - 25) / ROAD_CELL), maxz = Math.floor((Math.max(segment[1], segment[3]) + 25) / ROAD_CELL);
      for (let ix = minx; ix <= maxx; ix++) for (let iz = minz; iz <= maxz; iz++) {
        const key = ix + ':' + iz;
        if (!this.roadGrid.has(key)) this.roadGrid.set(key, []);
        this.roadGrid.get(key).push(segment);
      }
    }
    this.window = Math.floor(Date.now() / WINDOW_MS);
    const spawnState = this.loadSpawnState();
    this.rainEnriched = spawnState.rain || ctx.weather() === 'rain';
    this.harvested = spawnState.harvested;
    this.log = this.loadLog();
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

  loadLog() {
    try {
      const v = JSON.parse(localStorage.getItem(STORE_KEY));
      if (v && typeof v === 'object') return { count: Number(v.count) || 0, best: v.best && typeof v.best === 'object' ? v.best : {} };
    } catch {}
    return { count: 0, best: {} };
  }

  loadSpawnState() {
    try {
      const v = JSON.parse(localStorage.getItem(SPAWN_KEY));
      if (v?.window === this.window && Array.isArray(v.harvested)) return { harvested: new Set(v.harvested.filter((id) => typeof id === 'string')), rain: !!v.rain };
    } catch {}
    return { harvested: new Set(), rain: false };
  }

  loadCultivated() {
    try {
      const value = JSON.parse(localStorage.getItem(CULTIVATED_KEY));
      if (Array.isArray(value)) return value.filter((spawn) => spawn?.plantId && Number.isFinite(spawn.x) && Number.isFinite(spawn.z));
    } catch {}
    return [];
  }

  save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(this.log));
      localStorage.setItem(SPAWN_KEY, JSON.stringify({ window: this.window, rain: this.rainEnriched, harvested: [...this.harvested] }));
      localStorage.setItem(CULTIVATED_KEY, JSON.stringify(this.cultivated));
    } catch {}
  }

  buildHud() {
    const card = document.createElement('div');
    card.id = 'fungi-card';
    card.hidden = true;
    card.innerHTML = '<canvas></canvas><div class="fc-text"><span class="fc-tier"></span><b class="fc-name"></b><span class="fc-size"></span><span class="fc-note"></span><span class="fc-best"></span></div>';
    document.getElementById('hud').append(card);
    this.card = dismissable(card);
    this.icon = card.querySelector('canvas');
  }

  roadDistance(x, z) {
    let best = 1e9;
    const segments = this.roadGrid.get(Math.floor(x / ROAD_CELL) + ':' + Math.floor(z / ROAD_CELL)) || [];
    for (const s of segments) {
      const dx = s[2] - s[0], dz = s[3] - s[1];
      const t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(x - s[0] - t * dx, z - s[1] - t * dz) - s[4]);
    }
    return best;
  }

  validGround(x, z, kinds, deep = false) {
    if (heightAt(x, z) < WATER_LEVEL + 1 || slopeAt(x, z, tmpNormal).y < 0.84 || this.ctx.physics.buildingAt(x, z)) return false;
    const hit = this.ctx.surface.at(x, z);
    if (!kinds.includes(hit.t)) return false;
    return this.roadDistance(x, z) > (deep ? 22 : 2.5);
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
    make('base', [45, 14, 4], false);
    if (rain) {
      make('rain', [22, 8, 2], true);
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
    this.group.clear();
    this.spawns = [...next.filter((spawn) => !this.harvested.has(spawn.id)), ...this.cultivated.map((spawn) => ({ ...spawn, id: 'cultivated:' + spawn.plantId, spec: BY_ID.winecap, cultivated: true }))];
    for (const spawn of this.spawns) {
      spawn.root = makeCluster(spawn.spec, spawn.size, random(hashString(spawn.id + ':model')));
      spawn.root.position.set(spawn.x, spawn.y ?? heightAt(spawn.x, spawn.z) + 0.04, spawn.z);
      if (spawn.mounted) spawn.root.rotation.y = spawn.face + Math.PI;
      spawn.root.userData.spawn = spawn;
      this.group.add(spawn.root);
    }
  }

  spawnCultivated({ plantId, x, z, window }) {
    if (!plantId || this.cultivated.some((spawn) => spawn.plantId === plantId)) return false;
    const rand = random(hashString(plantId + ':winecap:' + window));
    const spec = BY_ID.winecap;
    const spawn = { plantId, x, z, window, size: 0.35 + rand() * 0.65, mass: spec.kg[0] + (spec.kg[1] - spec.kg[0]) * rand() };
    this.cultivated.push(spawn);
    const live = { ...spawn, id: 'cultivated:' + plantId, spec, cultivated: true };
    live.root = makeCluster(spec, live.size, random(hashString(live.id + ':model')));
    live.root.position.set(x, heightAt(x, z) + 0.04, z);
    live.root.userData.spawn = live;
    this.spawns.push(live);
    this.group.add(live.root);
    this.save();
    return true;
  }

  get prompt() {
    return this.near ? (this.ctx.interact?.() || '<kbd>E</kbd>') + ' Harvest ' + this.near.spec.name : '';
  }

  act() {
    const spawn = this.near;
    if (!spawn || this.ctx.player.riding || this.ctx.player.swimming || this.ctx.interiors.inside) return false;
    this.harvested.add(spawn.id);
    if (spawn.cultivated) this.cultivated = this.cultivated.filter((item) => item.plantId !== spawn.plantId);
    this.group.remove(spawn.root);
    this.spawns.splice(this.spawns.indexOf(spawn), 1);
    this.near = null;
    const rainBoost = this.ctx.weather() === 'rain' ? 1.2 : 1;
    const mass = Math.min(spawn.spec.kg[1] * 1.25, spawn.mass * rainBoost);
    const kg = mass < 0.1 ? Math.round(mass * 1000) / 1000 : Math.round(mass * 10) / 10;
    const prev = this.log.best[spawn.spec.id];
    const record = prev == null || kg > prev;
    this.log.count++;
    if (record) this.log.best[spawn.spec.id] = kg;
    this.save();
    this.showCard(spawn.spec, kg, record ? (prev == null ? 'First find!' : 'New personal best!') : 'Personal best: ' + fmtKg(prev));
    this.ctx.sound.chime(spawn.spec.tier === 3 ? [523, 659, 784, 1047] : [440, 554 + spawn.spec.tier * 45, 659 + spawn.spec.tier * 60]);
    this.ctx.net?.send('fungifind', { id: spawn.spec.id, kg });
    return true;
  }

  showCard(spec, kg, best) {
    drawIcon(this.icon, spec);
    this.card.className = 'tier' + spec.tier + ' pop';
    this.card.querySelector('.fc-tier').textContent = TIERS[spec.tier] + (spec.toxic ? ' · toxic' : '');
    this.card.querySelector('.fc-name').textContent = spec.name;
    this.card.querySelector('.fc-size').textContent = fmtKg(kg) + (spec.tier === 3 ? ' specimen' : ' cluster');
    this.card.querySelector('.fc-note').textContent = spec.note;
    this.card.querySelector('.fc-best').textContent = best + ' · ' + this.log.count + ' harvested';
    this.card.hidden = false;
    this.cardUntil = performance.now() + (spec.tier >= 2 ? 6500 : 5000);
    requestAnimationFrame(() => this.card.classList.remove('pop'));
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
    const windowId = Math.floor(Date.now() / WINDOW_MS);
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
    for (const spawn of this.spawns) {
      const d = Math.hypot(spawn.x - this.ctx.player.pos.x, spawn.z - this.ctx.player.pos.z);
      spawn.root.visible = d < 220;
      if (d < best && Math.abs(spawn.root.position.y - this.ctx.player.pos.y) < 2) { best = d; nearest = spawn; }
    }
    this.near = nearest;
  }
}
