import * as THREE from 'three';
import { FindCard } from '../../ui/kit/findcard.js';
import { fungiFind } from './fungifind.js';
import { clusterParts, inReach, candidates, CLEAR } from './fungitarget.js';
import { pointInRing } from '../../world/physics.js';
import { heightAt, slopeAt, WATER_LEVEL } from '../../world/terrain.js';
import { OAK, MAPLE, FIR, CEDAR, treeSpec } from '../../world/trees.js';
import { isClear } from '../../world/clear.js';
import { clearOfEdge } from '../../world/playarea.js';
import { FUNGI, BY_ID, SPAWN_WINDOW as WINDOW_MS } from './fungiloot.js';
import { makeCluster, hashString, random, clusterProxy, dropProxy } from './fungimodel.js';
import { economy, request } from '../../net/ledger.js';
import { saves } from '../../net/saves.js';
import { gameNow } from '../../net/clock.js';
import { now as realNow } from '../../core/realtime.js';
import { Studio } from '../../render/studio.js';
import { FULL } from '../../economy/inventory.js';

const SAFE_RADIUS = 250;
const SPAWN_KEY = 'ubcsim.fungiSpawns';
const tmpNormal = new THREE.Vector3();
const eye = new THREE.Vector3(), at = new THREE.Vector3();
const DRAW_RADIUS = 220;
const BATCH_MATERIAL = new THREE.MeshStandardMaterial({ roughness: 0.88, flatShading: true });
BATCH_MATERIAL.userData.instanced = 'color';

const season = () => gameNow().season;

function weighted(items, weight, rand) {
  let r = rand() * items.reduce((sum, item) => sum + weight(item), 0);
  for (const item of items) if ((r -= weight(item)) <= 0) return item;
  return items[items.length - 1];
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

function addParts(spawn) {
  const root = makeCluster(spawn.spec, spawn.size, random(hashString(spawn.id + ':model')));
  root.position.set(spawn.x, spawn.y ?? heightAt(spawn.x, spawn.z) + 0.04, spawn.z);
  if (spawn.mounted) root.rotation.y = spawn.face + Math.PI;
  root.updateMatrixWorld(true);
  spawn.y0 = root.position.y;
  spawn.parts = clusterParts(root);
  spawn.r = null;
}

export class Fungi {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.group.name = 'fungi';
    this.materials = [BATCH_MATERIAL];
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
    this.reach = [];
    this.checkAt = 0;
    this.card = new FindCard(document.getElementById('hud'), 'fungi-card');
    this.refresh(false);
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

  validGround(x, z, kinds, deep = false) {
    if (!clearOfEdge(x, z) || heightAt(x, z) < WATER_LEVEL + 1 || slopeAt(x, z, tmpNormal).y < 0.84 || this.ctx.physics.buildingAt(x, z)) return false;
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
    for (const spawn of this.spawns) dropProxy(spawn);
    this.reach = [];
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

  /** The clusters in reach as candidates of the faced pick (fungitarget.js); none while riding, swimming or indoors. */
  target(hint) {
    const P = this.ctx.player;
    if (P.riding || P.swimming || this.ctx.interiors.inside) return [];
    return candidates(inReach(this.reach, P.pos), hint, (spawn) => this.act(spawn), (spawn) => clusterProxy(spawn, this.group));
  }

  /** Whether a wall or the ground stands between the player's chest and a cluster. */
  blocked(spawn) {
    const P = this.ctx.player.pos;
    return this.ctx.physics.segmentBlocked(eye.set(P.x, P.y + 1.2, P.z), at.set(spawn.x, spawn.y0 + 0.35, spawn.z)) < CLEAR;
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

  act(spawn) {
    if (!spawn || !this.spawns.includes(spawn) || this.ctx.player.riding || this.ctx.player.swimming || this.ctx.interiors.inside) return false;
    this.harvested.add(spawn.id);
    if (spawn.cultivated) this.cultivated = this.cultivated.filter((item) => item.plantId !== spawn.plantId);
    this.spawns.splice(this.spawns.indexOf(spawn), 1);
    this.redraw();
    this.reach = this.reach.filter((s) => s !== spawn);
    dropProxy(spawn);
    this.save();
    const rain = this.ctx.weather() === 'rain';
    request({ t: 'forage', id: spawn.spec.id, kg: Math.min(spawn.spec.kg[1] * 1.25, spawn.mass * (rain ? 1.2 : 1)), rain }).then((r) => {
      if (!r.ok) return this.ctx.toast?.(r.err === 'full' ? FULL : 'It crumbled in your hands', 1800);
      const { kg, prev } = r, record = prev == null || kg > prev;
      this.showCard(spawn.spec, kg, record ? (prev == null ? 'First find' : 'Heaviest yet') : '');
      this.ctx.sound.chime(spawn.spec.tier === 3 ? [523, 659, 784, 1047] : [440, 554 + spawn.spec.tier * 45, 659 + spawn.spec.tier * 60]);
    });
    return true;
  }

  /** The find card (ui/kit/findcard.js), the same nudge as a landed catch; `best` is 'First find' or 'Heaviest yet'. */
  showCard(spec, kg, best) {
    this.card.show(fungiFind(spec, kg, best));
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
    this.card.update();
    if (now < this.checkAt) return;
    this.checkAt = now + 180;
    const { pos } = this.ctx.player;
    if (Math.hypot(pos.x - this.drawnAt.x, pos.z - this.drawnAt.z) > 20) this.redraw();
    this.reach = inReach(this.spawns, pos, (spawn) => this.blocked(spawn));
  }
}
