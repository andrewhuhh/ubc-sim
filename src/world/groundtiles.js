// The campus ground (areas and roads draped on the terrain) in 512 m tiles (docs/STREAMING.md), every tile made at
// boot and kept: each is read from this tier's baked chunk (tools/bake-chunks.mjs) when this device has cached it, else
// draped here, and only the tiles within `radius` of the player are shown. Beyond it the ground-cover texture shows the same areas and roads: at full resolution in the 3 x 3 tiles
// around the player (world/nearcover.js, painted per tile) and at the whole-map cover's quarter resolution elsewhere.
import * as THREE from 'three';
import { TileLayer } from './tiles.js';
import { TILE, tilesTouched } from './tiledata.js';
import { chunked, chunkFile, loadChunk } from './chunks.js';
import { holdPaint, releaseAfterUpload } from './painttiles.js';
import { AREA_STYLE, ROAD_STYLE } from './groundlayers.js';
import { tiled } from '../render/far.js';
import { polyPath } from '../ui/map.js';

/** Every ground tile's device build, for tools/bake-chunks.mjs: tile key → () => geometry, or null for a tile with no ground. */
export const GROUND_TILES = new Map();

/**
 * The ground tiles under group. coverAreas are painted only into the cover texture (the terrain material already
 * shows them at range); areas and roads are both meshed and painted. draw(areas, roads) drapes them and returns the
 * builder (world.js Builder). cover is the terrain's cover material (its whole-map canvas in userData.cover), near
 * its NearCover. Returns { update(focus) }.
 */
export function addGroundTiles({ group, cover, near, coverAreas, areas, roads, roadColor, draw, mat, radius }) {
  const flat = areas;
  areas = [...areas].sort((p, q) => AREA_STYLE[p.t].y - AREA_STYLE[q.t].y);
  const sorted = [...roads].sort((p, q) => ROAD_STYLE[p.t].y - ROAD_STYLE[q.t].y);
  const paint = (g, tx, tz, scale, list, lines) => {
    for (const a of list) {
      g.fillStyle = AREA_STYLE[a.t].color;
      polyPath(g, a, tx, tz);
      g.fill('evenodd');
    }
    Object.assign(g, { lineCap: 'round', lineJoin: 'round' });
    for (const road of lines) {
      g.strokeStyle = '#' + roadColor(road).getHexString();
      g.lineWidth = road.w * scale;
      g.beginPath();
      for (let i = 0; i < road.p.length; i += 2) g.lineTo(tx(road.p[i]), tz(road.p[i + 1]));
      g.stroke();
    }
  };
  const { g, tx, tz, map, scale } = cover.userData.cover;
  paint(g, tx, tz, scale, areas, sorted);
  map.needsUpdate = true;

  const bucket = () => new Map();
  const into = (m, k) => m.get(k) || m.set(k, { areas: [], roads: [] }).get(k);
  const painted = bucket(), meshed = bucket();
  for (const a of [...coverAreas, ...areas]) for (const k of tilesTouched(a.p)) into(painted, k).areas.push(a);
  for (const road of sorted) for (const k of tilesTouched(road.p, road.w)) into(painted, k).roads.push(road);
  near.draw = (i, j) => {
    const t = painted.get(i + '_' + j);
    if (!t) return [];
    return [...t.areas.map((a) => (g2, tx2, tz2, s) => paint(g2, tx2, tz2, s, [a], [])), ...t.roads.map((road) => (g2, tx2, tz2, s) => paint(g2, tx2, tz2, s, [], [road]))];
  };
  for (const a of flat) for (const k of tilesTouched(a.p)) into(meshed, k).areas.push(a);
  for (const road of roads) for (const k of tilesTouched(road.p, road.w)) into(meshed, k).roads.push(road);

  const drape = (i, j) => {
    const t = meshed.get(i + '_' + j), B = draw(t.areas, t.roads).clip(i * TILE, j * TILE, TILE);
    return B.p.length ? B.geometry() : null;
  };
  for (const key of meshed.keys()) GROUND_TILES.set(key, () => drape(...key.split('_').map(Number)));
  const made = (geo) => {
    if (!geo) return null;
    const meshes = tiled(new THREE.Group(), geo, mat, TILE);
    if (meshes.length) releaseAfterUpload(meshes[0].geometry);
    return { objects: meshes };
  };
  const fromChunk = (c) => {
    const geo = new THREE.BufferGeometry();
    for (const [a, arr] of Object.entries(c.attrs)) geo.setAttribute(a, new THREE.BufferAttribute(arr, c.sizes[a]));
    geo.setIndex(new THREE.BufferAttribute(c.index, 1));
    geo.computeBoundingSphere();
    return geo;
  };

  const holder = new THREE.Group();
  holder.add(new THREE.Mesh(new THREE.BufferGeometry(), mat));
  group.add(holder);
  const layer = new TileLayer({
    parent: holder,
    keys: meshed.keys(),
    radius,
    load: async (i, j) => {
      const file = chunkFile('ground', 'campus', i + '_' + j);
      if (!file) return chunked() ? { objects: [] } : null;
      const [c] = (await loadChunk(file)) || [];
      return c ? made(fromChunk(c)) : null;
    },
    build: (i, j) => made(drape(i, j)),
  });
  holdPaint(layer.ready);
  return {
    update(focus) {
      layer.update(focus);
      near.update(focus);
    },
  };
}
