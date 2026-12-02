import { heightAt } from '../world/terrain.js';
import { pointInRing } from '../world/physics.js';
import { Garden, P, at, tint, shoreline, pathGap, pathsNear, hash } from './gardenkit.js';

// The pond in the David C. Lam Asian Garden by the Botanical Garden entrance, after the garden's own photographs
// (botanicalgarden.ubc.ca: "Pond in the David C. Lam Asian Garden") and its visitor map: a narrow, rock-edged forest
// pond under native fir, cedar and hemlock, with rhododendrons, ferns, skunk cabbage, irises and water lilies.

const CENTER = [-445, 740];
// Kept bare: the fishing sign (fishing.js) and Gate House Catch, the fish buyer (shopdata.js).
const SIGN = [-438, 738], STALL = [-420, 733];
const RHODO = tint('#46703a', '#4f7a40', '#3e6634');
const BLOOM = tint('#d65a8a', '#c0303a', '#f1ecef', '#9a64b4', '#e98aa6');
const FERN = tint('#3f6a2f', '#4a7535', '#355e29');

const waterRings = (data) => data.areas.filter((a) => a.t === 'water' && Math.hypot(a.p[0] - CENTER[0], a.p[1] - CENTER[1]) < 50).map((a) => a.p);

/** Adds the native conifer canopy round the pond to the campus trees (plantCampus picks fir or cedar). */
export function prepareAsianGarden(data) {
  const rings = waterRings(data);
  if (!rings.length) return;
  data.trees = data.trees.filter((t) => !rings.some((ring) => pointInRing(ring, t[0], t[1])));
  const paths = pathsNear(data, CENTER[0], CENTER[1], 80);
  const blds = data.buildings.filter((b) => Math.hypot(b.p[0] - CENTER[0], b.p[1] - CENTER[1]) < 90);
  const near = data.trees.filter((t) => Math.hypot(t[0] - CENTER[0], t[1] - CENTER[1]) < 60);
  const added = [];
  for (let i = 0; i < 160 && added.length < 14; i++) {
    const a = hash(i * 1.7, 3.1) * Math.PI * 2, d = 9 + hash(i * 2.3, 7.7) * 22, x = CENTER[0] + Math.cos(a) * d, z = CENTER[1] + Math.sin(a) * d * 0.8;
    if (rings.some((r) => pointInRing(r, x, z)) || pathGap(paths, x, z) < 2.6 || blds.some((b) => pointInRing(b.p, x, z))) continue;
    if (Math.hypot(x - STALL[0], z - STALL[1]) < 7 || [...near, ...added].some((t) => Math.hypot(t[0] - x, t[1] - z) < 6.5)) continue;
    if (rings.some((r) => [[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]].some(([dx, dz]) => pointInRing(r, x + dx, z + dz)))) continue;
    added.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10, 1 + hash(x, z) * 0.35, 1]);
  }
  data.trees.push(...added);
}

export function addAsianGarden(data, group) {
  const rings = waterRings(data);
  if (!rings.length) return null;
  const G = new Garden(1916), r = G.r;
  const paths = pathsNear(data, CENTER[0], CENTER[1], 80);
  const blds = data.buildings.filter((b) => Math.hypot(b.p[0] - CENTER[0], b.p[1] - CENTER[1]) < 90);
  const trees = data.trees.filter((t) => Math.hypot(t[0] - CENTER[0], t[1] - CENTER[1]) < 70);
  const isWater = (x, z) => rings.some((ring) => pointInRing(ring, x, z));
  const land = (x, z, rad, gap = 0.5) => !isWater(x, z) && pathGap(paths, x, z) > rad + gap && G.free(x, z, rad) && !blds.some((b) => pointInRing(b.p, x, z)) && !trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < 1.4 + rad);
  G.take(SIGN[0], SIGN[1], 2.8, false);
  G.take(STALL[0], STALL[1], 3.8, false);

  const shore = shoreline(rings, 1.5, r);
  for (const { x, z, nx, nz } of shore) {
    if (pathGap(paths, x, z) < 0.8 || !G.free(x, z, 0.4)) continue;
    const roll = r();
    G.boulder(x - nx * 0.2, z - nz * 0.2, roll < 0.15 ? 0.7 + r() * 0.35 : 0.3 + r() * 0.35, { sink: 0.35, moss: 0.75 });
    const wx = x + nx * 0.5, wz = z + nz * 0.5, lx = x - nx * 1.1, lz = z - nz * 1.1;
    if (roll < 0.35 && isWater(wx, wz)) {
      const yellow = r() < 0.5;
      G.reeds(wx, wz, heightAt(wx, wz) + 0.06, { n: 11, h: yellow ? 0.8 : 1.3, w: 0.03, color: tint('#5d8a3a', '#6b9443')[Math.floor(r() * 2)], flower: yellow ? tint('#e2c13a')[0] : null, cattail: !yellow });
    } else if (roll < 0.55 && land(lx, lz, 0.4, 0.2)) skunk(G, lx, lz);
    else if (roll < 0.85 && land(lx, lz, 0.4, 0.2)) G.reeds(lx, lz, heightAt(lx, lz), { n: 12, h: 0.7, w: 0.06, color: FERN[Math.floor(r() * 3)] });
  }

  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const ring of rings) for (let i = 0; i < ring.length; i += 2) {
    x0 = Math.min(x0, ring[i]); x1 = Math.max(x1, ring[i]);
    z0 = Math.min(z0, ring[i + 1]); z1 = Math.max(z1, ring[i + 1]);
  }
  for (let z = z0; z <= z1; z += 1.3) for (let x = x0; x <= x1; x += 1.3) {
    const px = x + (r() - 0.5), pz = z + (r() - 0.5);
    if (r() < 0.55 && [[0, 0], [1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]].every(([dx, dz]) => isWater(px + dx, pz + dz)) && G.free(px, pz, 0.6)) {
      G.lilies(px, pz, heightAt(px, pz) + 0.1, 4 + Math.floor(r() * 4));
      G.take(px, pz, 0.6, false);
    }
  }

  const shoreDist = (x, z) => shore.reduce((d, p) => Math.min(d, Math.hypot(p.x - x, p.z - z)), Infinity);
  for (let z = z0 - 10; z <= z1 + 10; z += 2.2) for (let x = x0 - 10; x <= x1 + 10; x += 2.2) {
    const px = x + (r() - 0.5) * 2, pz = z + (r() - 0.5) * 2, d = shoreDist(px, pz), s = 0.7 + r() * 0.7;
    if (d < 1.4 || d > 9 || r() > 0.5 || !land(px, pz, s, 0.3)) continue;
    rhodo(G, px, pz, s);
  }

  const lantern = (kind, x, z, s) => {
    for (let d = 0; d <= 4; d += 0.4) for (let k = 0, n = Math.max(1, Math.ceil(d * 8)); k < n; k++) {
      const px = x + Math.cos((k / n) * 6.28) * d, pz = z + Math.sin((k / n) * 6.28) * d;
      if (!land(px, pz, 0.7, 0.3)) continue;
      const yaw = Math.atan2(CENTER[0] - px, CENTER[1] - pz);
      if (kind === 'oki') G.oki(px, pz, yaw, s);
      else G.yukimi(px, pz, yaw, s);
      return;
    }
  };
  lantern('oki', -431, 745, 0.9);
  lantern('yukimi', -452, 736.5, 0.75);

  const meshes = G.build(group);
  return {
    update(focus) {
      if (!focus) return;
      const on = Math.hypot(focus.x - CENTER[0], focus.z - CENTER[1]) < 300;
      for (const m of meshes) m.visible = on;
    },
  };
}

/** Western skunk cabbage: a rosette of big paddle leaves round a yellow spathe. */
function skunk(G, x, z) {
  const r = G.r, y = heightAt(x, z), n = 5 + Math.floor(r() * 3), green = tint('#5f8f2e', '#6c9a35')[Math.floor(r() * 2)];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.28 + r() * 0.4;
    G.sway.add(P.ball, at(x + Math.cos(a) * 0.28, y + 0.3, z + Math.sin(a) * 0.28, -a + Math.PI / 2, 0.14, 0.04, 0.4, 0, 0.9), green, 0.15, { x, z, amp: 0.05, tip: false });
  }
  G.still.add(P.ball, at(x, y + 0.22, z, r() * 6, 0.07, 0.2, 0.07), tint('#e6c62e')[0], 0.1);
  G.take(x, z, 0.5, false);
}

/** A rhododendron: a loose dark mound, often in flower. */
function rhodo(G, x, z, s) {
  const r = G.r, y = heightAt(x, z), leaf = RHODO[Math.floor(r() * RHODO.length)];
  for (let i = 0; i < 3; i++) {
    const a = r() * 6.28, d = s * 0.35 * r();
    G.still.add(P.ball, at(x + Math.cos(a) * d, y + s * (0.45 + r() * 0.25), z + Math.sin(a) * d, a, s * (0.6 + r() * 0.25), s * (0.5 + r() * 0.2), s * (0.6 + r() * 0.2)), leaf, 0.14);
  }
  if (r() < 0.6) {
    const bloom = BLOOM[Math.floor(r() * BLOOM.length)];
    for (let i = 0; i < 8; i++) {
      const a = r() * 6.28, e = r() * 1.2;
      G.still.add(P.ball, at(x + Math.cos(a) * Math.cos(e) * s * 0.75, y + s * (0.55 + Math.sin(e) * 0.55), z + Math.sin(a) * Math.cos(e) * s * 0.75, 0, 0.13, 0.11, 0.13), bloom, 0.12);
    }
  }
  G.take(x, z, s * 0.9, false);
}
