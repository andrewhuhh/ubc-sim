// The campus ground (areas and roads draped on the terrain) in 512 m tiles (docs/STREAMING.md), every tile made at
// boot and kept: each is read from this tier's baked chunk (tools/bake-chunks.mjs) when this device has cached it, else
// draped here, and only the tiles within `radius` of the player are shown. Beyond it the ground-cover texture shows the same areas and roads: at full resolution in the 3 x 3 tiles
// around the player (world/nearcover.js, painted per tile) and at the whole-map cover's quarter resolution elsewhere.
import * as THREE from 'three';
import { TileLayer } from './tiles.js';
import { TILE, tilesTouched } from './tiledata.js';
import { chunked, chunkFile, loadChunk } from './chunks.js';
import { holdPaint, keepOnGpu, onGpuOnly } from './painttiles.js';
import { TileStream, residentTiles, streamed } from './tilestream.js';
import { AREA_STYLE, ROAD_STYLE } from './groundlayers.js';
import { tiled } from '../render/far.js';
import { polyPath } from '../ui/map.js';

/** Streaming tiers make a ground tile once it is within AHEAD m past the show radius and drop it past DROP m. */
const AHEAD = 96, DROP = 256;
/** A road run streamed into a tile keeps the road's points within TRIM_PAD m (past its width) of the tile and TRIM_PTS more either side. */
const TRIM_PAD = 16, TRIM_PTS = 2;
/** Floats a streamed tile's join copies between yields. */
const JOIN_STEP = 1 << 14;

/** Every ground tile's device build, for tools/bake-chunks.mjs: tile key → () => geometry, or null for a tile with no ground. */
export const GROUND_TILES = new Map();

/**
 * The ground tiles under group. coverAreas are painted only into the cover texture (the terrain material already
 * shows them at range); areas and roads are both meshed and painted. draw(areas, roads, win, later) drapes them and
 * returns the builder (world.js Builder); with later (an array) it leaves the clipping there as steps (terrain.js drape),
 * which a streamed tile runs between yields. cover is the terrain's cover material (its whole-map canvas in
 * userData.cover), near its NearCover. Returns { update(focus, at) }: tiles round focus, near cover round at (main.js:
 * the player, also under the title shot).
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
    const t = meshed.get(i + '_' + j), B = draw(t.areas, t.roads, [i * TILE, j * TILE, TILE]).clip(i * TILE, j * TILE, TILE);
    return B.p.length ? B.geometry() : null;
  };
  for (const key of meshed.keys()) GROUND_TILES.set(key, () => drape(...key.split('_').map(Number)));
  const made = (geo) => {
    if (!geo) return null;
    const meshes = tiled(new THREE.Group(), keepOnGpu(geo), mat, TILE);
    return { objects: meshes.map(onGpuOnly) };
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
  if (!residentTiles()) return streamGround();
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
    update(focus, at = focus) {
      layer.update(focus);
      near.update(at);
    },
  };

  function streamGround() {
    const stream = new TileStream(holder, mat, 'ground');
    holdPaint(streamed);
    const tiles = [...meshed.keys()].map((key) => {
      const [i, j] = key.split('_').map(Number);
      return { i, j, d: 0, make: () => drapeSteps(i, j) };
    });
    function* drapeSteps(i, j) {
      const t = meshed.get(i + '_' + j), parts = [], win = [i * TILE, j * TILE, TILE];
      const add = (B) => {
        B.clip(i * TILE, j * TILE, TILE);
        if (B.p.length) parts.push([B.p, B.n, B.c]);
        Object.assign(B, { p: [], n: [], c: [] });
      };
      function* drawn(areas, roads) {
        const later = [], B = draw(areas, roads, win, later);
        for (const step of later) for (const it = step(); !it.next().done; yield) add(B);
        add(B);
      }
      for (const a of t.areas) {
        yield* drawn([a], []);
        yield;
      }
      for (const road of t.roads) {
        for (const part of within(road, i * TILE, j * TILE)) {
          yield* drawn([], [part]);
          yield;
        }
      }
      return yield* joined(parts);
    }
    /** The parts' p, n and c laid end to end, JOIN_STEP floats a step (one array grown by push copies it all at once). */
    function* joined(parts) {
      const len = parts.reduce((s, [p]) => s + p.length, 0), out = { p: new Float64Array(len), n: new Float64Array(len), c: new Float64Array(len) };
      let at = 0, work = 0;
      for (const [p, n, c] of parts) {
        out.p.set(p, at);
        out.n.set(n, at);
        out.c.set(c, at);
        at += p.length;
        if ((work += p.length) >= JOIN_STEP) {
          work = 0;
          yield;
        }
      }
      return out;
    }
    /**
     * The runs of a road near a tile (a road is draped whole and clipped, and a long one crosses many tiles), each with
     * TRIM_PTS points either side so its joins and ends inside the tile are draped as on the whole road. A run keeps
     * the road as its prototype and in `whole`, so its colour (taken at the road's middle) is the whole road's.
     */
    function within(road, x0, z0) {
      const p = road.p, n = p.length / 2, pad = road.w + TRIM_PAD, runs = [];
      const near = (k) => {
        const ax = p[k * 2], az = p[k * 2 + 1], bx = p[k * 2 + 2], bz = p[k * 2 + 3];
        return Math.max(ax, bx) >= x0 - pad && Math.min(ax, bx) <= x0 + TILE + pad && Math.max(az, bz) >= z0 - pad && Math.min(az, bz) <= z0 + TILE + pad;
      };
      let from = -1;
      for (let k = 0; k <= n - 1; k++) {
        const on = k < n - 1 && near(k);
        if (on && from < 0) from = k;
        if (!on && from >= 0) {
          const a = Math.max(0, from - TRIM_PTS), b = Math.min(n - 1, k + TRIM_PTS);
          runs.push(a === 0 && b === n - 1 ? road : Object.assign(Object.create(road), { p: p.slice(a * 2, b * 2 + 2), whole: road }));
          from = -1;
        }
      }
      return runs;
    }
    let fx = Infinity, fz = Infinity;
    return {
      update(focus, at = focus) {
        if (Math.abs(focus.x - fx) + Math.abs(focus.z - fz) >= 8) {
          fx = focus.x;
          fz = focus.z;
          for (const t of tiles) t.d = TileLayer.dist(t.i, t.j, fx, fz);
          tiles.sort((a, b) => a.d - b.d);
          for (const t of tiles) {
            if (t.d <= radius + AHEAD) stream.want(t);
            else if (t.d > radius + DROP) stream.drop(t);
            stream.show(t, t.d <= radius);
          }
          stream.asked = true;
        }
        near.update(at);
      },
    };
  }
}
