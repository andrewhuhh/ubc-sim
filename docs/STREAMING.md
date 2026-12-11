# Chunk-streamed world: design

Design for streaming the world in 512 m tiles (AGA-134). Steps 1, 2 and 8 of the migration plan are done, steps 3, 5 and 6 are partly done and the map half of step 4 is done; each step notes what shipped. There is one world-build path: the client loads the tiles, keeps the ground and ground paint resident and shows them by distance (*What runs today* below). Numbers come from [PERF.md](PERF.md) and from a tile analysis of `data/campus.json` and `data/lots.json` at e51e367.

## Summary

- Cut the world into **512 m square tiles on one fixed global origin** (the current UBC origin). Each tile ships as its own small data file plus a 129² terrain patch. A small global index carries what must stay global: the road graph for traffic and the crowd, places, sites, stops and landmark spots.
- A client **tile manager** keeps full detail in tiles within about 600 m of the player, a baked low-detail version out to about 2.5 km, and a skyline impostor beyond. Tiles are parsed and built in a worker and uploaded under a per-frame budget.
- Builders become **pure functions of a tile's data slice** that return a disposable bundle (objects, collider group, emitter handles). The order-dependent mutations of `data` that run at boot today move into an offline bake.
- **Step 1 is invisible**: bake the tiles, load every tile at once behind a flag, reassemble today's `data` object and build exactly as now.
- For UBC alone the win is moderate (an estimated 40% less GPU memory, about half the JS heap and two thirds less world-build time). The real point is that the resident set stops growing with the map, which is what the Lower Mainland needs.

## What the profile says

From [PERF.md](PERF.md), desktop RTX 2070, high preset:

- Time to interactive is 17.3 s. Shader warm-up is 9.6 s of it, the synchronous world build 3.0 s (4.4 s on a 4-core cloud VM).
- After boot: 760 MB JS heap, 211 MB GPU buffers, 328 MB GPU textures. The phone build only gets this down to 640 MB heap and 460 MB GPU.
- 116 MB of textures are whole-map canvases sized from `data.bounds` (terrain cover 53 MB, map image 33 MB, grass mask 18 MB, another 13 MB). They grow with the map's area.
- Merged whole-map meshes are drawn from everywhere: the far building shell (about 165k triangles, 13 draws plus 11 shadow draws) and the landmarks (100–140k triangles, about 120 draws) show up even from the forest 1.5 km away.
- Frame time on a desktop GPU is about 7 ms at every vantage, so streaming is about memory and boot, not desktop frame rate. Real-phone times weren't measured (see PERF.md).

## Tile size and grid

Tile `(i, j)` covers `x ∈ [512 i, 512 (i+1))`, `z ∈ [512 j, 512 (j+1))` in today's metres from the UBC origin (lat 49.2605, lon -123.2445). The UBC bounds (4.0 × 4.6 km) are 56 tiles with content.

| Tile size | Tiles with content (UBC) | Data per tile p50 / p90 / max (raw KB) | Features crossing an edge | Share of all data in a 3×3 window, worst / Main Mall |
|---|---:|---|---:|---|
| 128 m | 727 | 2 / 4 / 11 | 8.9% | — |
| 256 m | 197 | 7 / 14 / 30 | 5.4% | 23% / 22% (5×5 window) |
| **512 m** | **56** | **29 / 56 / 81** | **3.2%** | **31% / 26%** |
| 1024 m | 19 | 91 / 173 / 236 | 1.7% | — (a 3×3 window is most of UBC) |

The data figures cover buildings, areas, roads, trees and lots; the packed vegetation arrays add about 30%. Gzip brings JSON to about a third.

Why 512 m:

- **It matches the view distances.** A 3×3 window around the player's tile always covers at least 512 m in every direction, which is more than the High preset's longest detail ranges (lamps 400 m, markings 280 m, trees 180 m). Ultra's 550 m lamp range needs the near radius to reach into a fourth ring on one side, which the radius rule below handles.
- **Terrain fits.** 129² samples at 4 m is a power-of-two-plus-one RTIN grid, finer than today's 4.75 m, and a tile's edge shares samples with its neighbour.
- **Few seams and requests.** Only 3.2% of features cross an edge (mostly long roads and the big park polygons). A 3×3 window is 9 requests of about 10 KB gzipped each.
- 256 m would quadruple requests, per-tile draw calls and seam work for a slightly smaller window. 1024 m would make the near window cover most of campus, which defeats the point.

Inside a tile, meshes are still split into 128 m cells for frustum culling (today's `tiled()` uses 320 m).

At Lower Mainland scale (roughly 50 × 35 km of urban area) the grid is about 6,700 tiles. At 20–60 KB gzipped per urban tile that is 150–400 MB of tile data in storage, but the resident set stays about the same as one 3×3 window plus far LOD.

## Data format

### Files

```
data/world/index.json            global index, about 150 KB gzipped (no-cache)
data/world/t/<i>_<j>.<hash>.json near data for one tile (immutable)
data/world/h/<i>_<j>.<hash>.bin  129² terrain patch, int16 deltas, gzipped (immutable)
data/world/f/<i>_<j>.<hash>.bin  far LOD for one tile (immutable)
```

Content-hashed names let Cloudflare cache tiles forever while `index.json` revalidates. Later the files can move to R2 without a format change.

### index.json

```js
{
  v: 1, origin: { lat, lon, kx, kz }, tile: 512,
  bounds: [x0, z0, x1, z1],
  tiles: { '<i>_<j>': { t: '<hash>', h: '<hash>', f: '<hash>', kb: 11 } },
  graph: { nodes: Float32Array-as-array, edges: [...], kinds: [...] },  // drivable and walkable network
  places: [...], sites: [...], stops: [...], spots: { landmark: [x, z], ... }
}
```

`graph` is what the traffic schedule (`trafficplan.roadGraph`) and the crowd navgraph need across the whole map. Today they are built from `data.roads` (429 KB raw). The bake turns that into a compact node/edge list (the road ribbons themselves stay in the tiles).

### Tile file

The same records as today's `campus.json`, restricted to the tile, **after** the boot mutation chain has run, with stable ids:

```js
{
  v: 1, key: [i, j], box: [x0, z0, x1, z1],   // box grows to cover spill
  buildings: [{ id, p, H, ..., y, roof, sup, st, lh, skip }],
  areas: [...], roads: [...], trees: [[x, z, h, r, species]], veg: {...},
  lots: [...], furniture: [...], vehicles: [...], pois: [...], shops: [...],
  entrances: [...], decks: [...], walks: [...], fronts: [...]
}
```

Ownership: every feature has **one home tile**, the tile that holds its centroid. Point features (trees, lamps, cars) never cross. Polygons and long roads are handled by kind:

- Flat things draped on terrain (areas, road ribbons, decks, walks) are **clipped at tile edges in the bake**, so each piece lives in exactly one tile. This affects about 3% of features.
- Solid things (buildings, landmarks) are **not clipped**. They live in their home tile and list the other tiles they overlap in `spill`, so neighbours know to include them in collision and clearance queries.

## Pipeline

`tools/build_campus_data.py` keeps producing `campus.json` from OSM exactly as now, so other threads' data work is unaffected. A new bake step runs after it:

```mermaid
flowchart LR
  OSM[OSM + DEM] --> P[build_campus_data.py<br/>build_lots.py<br/>build_terrain.py]
  P --> C[campus.json, lots.json, terrain.bin]
  C --> B[tools/bake-world.mjs]
  B --> I[data/world/index.json]
  B --> T[data/world/t,h,f tiles]
```

`bake-world.mjs` runs in Node and imports **the same JS planning code** the browser runs today, in the same order: `plantRealTrees`, `prepareFarm`, pool decks, `planStreets`, `pruneRealTrees`, landmark `prepare`, `prepareNorthShore`, `planSupports`, building roofs, `plantCampus`, `baseOf`, `planStorefronts`. That guarantees the baked tiles equal what the browser computes now, then it slices by tile, clips, resamples terrain patches and writes the far LOD. Planning code that touches `document` or canvases has to be split from its drawing code first; that split is part of the migration.

A `tools/world-check.mjs` reassembles the tiles and compares them with the browser's post-chain `data` so the bake can't drift.

## Client tile manager

`world/tiles.js` owns the set of loaded tiles and calls the builders. Each tile moves through:

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> fetching: within load radius
  fetching --> building: parsed in worker
  building --> live: geometry uploaded and registered
  live --> far: past near radius + 64 m
  far --> live: within near radius
  far --> [*]: past far radius + 256 m (dispose)
```

- **Radii** come from `QUALITY`: near (full detail) is the largest of the preset's detail ranges plus 128 m (about 600 m on High, 450 m on Medium, 350 m on Low). Far is 2.5 km. Hysteresis stops tiles flapping at the edge. Tiles are ranked by distance, with tiles in front of the camera first.
- **Worker side**: fetch, `JSON.parse`, terrain decode and geometry building for the pure builders (ground ribbons, terrain RTIN, building shells, instance matrices, per-tile canvases through `OffscreenCanvas`). Results come back as transferable `ArrayBuffer`s and `ImageBitmap`s, so the main thread only wraps them in `BufferGeometry` and textures.
- **Main-thread budget**: about 2 ms a frame for wrapping and registration and at most one tile's GPU upload (about 4 MB) per frame, using the same time-sliced job pattern `buildings.js` already uses for near cells.
- **Boot**: the spawn tile is known before data loads (saved spot, resume key or spawn point), so boot fetches the index plus the 3×3 window around it, builds those, shows Play, and streams the rest. Teleports (map, bus) prefetch the destination window behind the existing fade.
- **No new shader programs**: every tile shares one material per category. Per-tile textures are uniforms on material clones with the same defines, so warm-up stays valid and nothing compiles mid-game.
- **Ownership record** per tile: `{ group, colliderGroup, emitters, tags, reserves, physics, surface, dispose() }`. Disposing a tile removes its objects, frees geometry and textures, removes its collider group, removes its emitters and tags, and drops its buildings from physics and surface queries.

### What runs today

- **Data**: `world/tileload.js` fetches `data/world/ubc/index.json` and every tile in it (the release build preloads them with the index) and joins them back into the `data` object the builders read; nothing else loads the map data, and there is no flag. A plain static server needs `node tools/bake-world.mjs` first.
- **Ground** (`world/groundtiles.js`): the area and road mesh of every 512 m tile is made at boot and kept, through `world/tiles.js` (`TileLayer`), and only the tiles within `max(400, lampFar + 128)` m of the player are shown. Each tile is read from this tier's baked chunk (`ground/campus/<i>_<j>`, decoded on the boot worker) when this device has cached it, else draped here. Normals and colours are packed (int8, uint16) and every array and index is freed once uploaded (`keepOnGpu`, `onGpuOnly`), so these meshes aren't raycast. Beyond the radius the terrain's ground-cover texture shows the same areas and roads: a quarter-resolution whole-map canvas, and full resolution for the 3×3 tiles around the player (`world/nearcover.js`). The grass mask uses only the near texture.
- **Ground paint** (`world/painttiles.js`: markings, kerbs, parking, utilities, sports): every tile's mesh is made at boot the same way and kept; a tile is shown within its show range.
- **Near buildings** (`buildings/buildings.js`, `buildings/nearpool.js`): full-detail buildings exist for the 5 × 5 window of 100 m cells around the player. When the player enters a new cell the new window is readied under a frame budget (`BUDGET_MS`, 1 ms of main thread, and `UPLOAD_BYTES`, 256 KB written to the pools): buildings are built in slices (`campus`, `buildHouse`, `flatHouse` and `canopy` are generators that yield between parts, and a ring's walls, bands and inner walls go 32 edges a step, `byEdges` in `buildings/buildkit.js`), each cell's arrays and hit-test BVH are finished in slices of 4096 vertices (the loops in plain functions, since a generator's body can run unoptimized for a whole step), its parts are written into the pools hidden from their draw groups and its colliders are added; then the whole window is swapped in at once (parts shown, far shell cut, door lights on). Retired parts are zeroed and their colliders removed afterwards under the same budget. The pools are allocated once at boot at `NEAR_CAP` vertices (`buildings/nearcap.js`, sized by `tools/near-cells-check.mjs` to hold two neighbouring windows), so streaming never makes a buffer; they are GPU buffers written straight from each part (no CPU copy of the pools, so the pooled meshes aren't raycast). If a jump leaves no room, the shown cells outside the new window fall back to the far shell first. Only the first window, before Play, is built in one go.
- **Boot**: the first frame requests every ground and paint tile, nearest the spawn first, landed 40 ms a frame; `paintSettled` (which the ground holds through `holdPaint`) keeps the warm-up's draw until they have all landed, so the warm-up uploads them all. `pruneChunks` fetches this tier's chunks for the next visit during the warm-up (on a streaming tier only its trees: Low, Medium and Lean drape their ground and paint tiles themselves, so `tools/bake-chunks.mjs` bakes no ground or paint chunks for Low and Medium), and `endPrefetch` waits up to 8 s past the rest of boot for it and aborts what is left; the boot worker (`core/offthread.js`) then closes. Near cover and the grass mask (`world/nearcover.js`) centre where `IntroCam.near` says: on a phone, or wherever the title can only show its still, on the player from the first frame, and `world.near.settle` finishes their painting and upload before `loaded()`, so play starts at the spawn with nothing to paint; where the title may show live (a capable preset off a phone), on the shot's landmark, and `start()` settles them on the spawn at the cut to play, in the frame before play's first draw (about 10 ms of main-thread work for 3 to 9 tiles), so nothing is painted after it. After unlock nothing is fetched, decoded, built or compiled for the ground (`tools/unlock-check.mjs`); on a streaming tier a tile coming in range is draped in steps under the frame budget, and the unlock check's fresh-tile sweep makes every streamed ground and paint tile, and repaints near cover for every ground tile, after unlock.
- **After unlock**: streaming steps that run a slice a frame (near cover and grass mask painting, contact AO, tree refills, plant refills and forest floor (both stage their instances and copy them in when done), yard cells, crowd routes, near buildings) share one allowance, `core/framebudget.js`: 1.5 ms of main-thread time a frame, each step's own budget cut to what is left of it but never below 0.15 ms. Rebuilds that make a new geometry as the player moves (road signs, traffic lights, calming, yard cells, plant-pool growth) claim their bytes from 512 KB a frame, which drawn-instance refills (`render/instanceupload.js`) also count against, and wait a frame when it is spent. A step that can't be split but can wait a frame (the crowd starting over after a teleport, a new near-building window, new yard cells, the grass height grid) takes `takeTurn()`, one a frame, so a teleport sets them off over successive frames; visitors are placed 8 a frame. The frame a teleport lands in (the focus moved more than 60 m) gives the stepped work no time, since the restarts it sets off (the crowd's turn, pool refills, tiles dropped) fill it; the steps start the frame after. A yard cell builds 4 fence runs a step. The collider grid keeps its cells in 32 x 32 blocks (`world/colliders.js`), so streamed shapes never rebuild one big table. Near-building parts accumulate in fixed blocks (`Floats`, `buildings/buildkit.js`), so a cell's arrays never copy themselves to grow. `tools/unlock-check.mjs` holds the world to this (docs/DEVELOPMENT.md, Checks).
- **Still whole-map**: planning data (the boot mutation chain of step 3), terrain, colliders and props, the far building shell (2048 m render batches with distance culling, `render/far.js`), landmarks, trees, the lamp-light, litter and storefront textures. Steps 5 and 7 move these.

#### Unlock watch list

Sites the unlock-check walk has seen doing more than 4 ms of work on the CPU (thread CPU clock, GC aside) in a frame. Each is work to split, whether or not it failed the check (docs/ARCHITECTURE.md, Review boundaries); a new `unlock warning` adds a row here and a comment on AGA-429. A site is done when it passes 3 of 3 runs on CI hardware. Pass counts below are the site's worst frame (±30 frames) in each run of its tiers on GitHub runners, standalone and right after a full verify, with main at 6f757f9a.

| Site (route frame, position) | Tiers | Mostly in | Worst on CI | State |
|---|---|---|---|---|
| Buchanan A cold build, interiors.pump (6020–6060, -704, -890) | Lean, Medium, High | `interiors/kits/parts.js` `added` (prop parts) | 5.8 ms | Split one part a step (#836) |
| Near buildings (1374–1377, 481, -206) | Lean | `buildings/buildings.js` `finishCell`, `advance` | 4.3 ms | Split (#868): finishCell and BVH loops 4096 vertices a slice, walls and bands 32 edges a step. Frames 1330–1420 at most 2.2 ms in 36 of 36 tier passes on 6 runners (main: up to 4.0). Other near-building frames reach 3.6 ms only through one-off stalls in steps that otherwise cost about 0.1 ms |
| First frames after unlock at the origin (79–84, 0, 0) | Medium, High | `world/bake.js` `baking`, `addFar`, world `update` | 5.1 ms | Passes: 14 of 14 under 4 ms (worst 3.3) |
| Chan clip (5680–5770, -749 to -740, -1027 to -1000) | Every tier (CI: High, High staff) | `interiors/clip.js` `into`, `cutOut` | 6.4 ms (profiled pass), 5.5 ms | Real: cutting a slab to the Chan Centre's 96-triangle level outline took 1.5–2.5 ms a step (256 triangles, every one cut). `into` and `cutOut` now yield every `CLIP_STEP` units of work, `rectRegion` fills a row at a time (AGA-515): the site's worst frame went from 2.4–4.2 ms (3 of 25 local passes over 4) to 1.8–3.6 (0 of 25) |
| Crowd (7866, -479, -302) | High | `npc/crowd.js` `stepActive` | 6.0 ms | Passes: 11 of 11 under 4 ms (worst 1.7) |
| Yards (2752, 576, -580) | High | `world/yards.js` `tri` | 4.7 ms, 876 waits in the frame | Not reproduced: 11 of 11 under 4 ms (worst 1.8) |
| Ground paint (9804, 1082, 1382) | Lean | `world/painttiles.js` `join` | 4.7 ms, 1046 waits in the frame | Not reproduced: 11 of 11 under 4 ms (worst 2.2) |
| Interiors pump (6691, -651, -733) | Low | `interiors.pump` | 5.7 ms | Not reproduced: 3 of 3 under 4 ms (worst 0.8) |
| Nest in-place build, interiors.pump (7588–7633, -367 to -380, -689 to -693) | Low, Lean | No one step: V8's main-thread incremental-marking steps (up to 12 ms), which the GC observer doesn't report, charged to whichever build step allocated while the marking cycle the Nest's build starts was running (a 0.2 ms make read as 2–18 ms) | 6.6 ms | unlock-check counts those steps as GC (AGA-515): the run where a make read 17.9 ms read 1.6 ms of work for its frame. The window's mullion runs are now one allocation set (AGA-515) |

## Far-field LOD

- **Far tiles (near radius to 2.5 km)**: one baked mesh per tile: a 33² terrain patch coloured from the cover map per vertex, extruded building boxes with roof colour (no facades), and tree-canopy blobs at reduced density. One or two draws per tile, about 20–40 KB gzipped. This replaces today's whole-map far building shell and lets landmarks drop out of distant views.
- **Beyond 2.5 km**: the camera-centred ring already used for the North Shore skyline (`landmarks/northshore.js`), extended to a baked panorama per region, plus the ocean plane.
- Shadows come only from near tiles, which also removes the whole-map shadow casters that PERF.md shows.

## Origin

Keep **one fixed global origin**: every hard-coded coordinate in landmarks, artworks, fishing zones, farm, parking and traffic stays valid, and saved spots keep meaning the same place. Precision is handled by local coordinates, not by moving the origin:

- **Per-tile mesh origins.** Tile geometry is built relative to the tile's corner, with `mesh.position` set to the corner. Float32 vertices then stay sub-millimetre at any distance.
- **Camera-relative rendering** only when the world reaches about ±16 km: the scene root is offset by minus the current tile's corner whenever the player changes tile, and the camera is placed relative to it. Gameplay, physics and networking stay in absolute JS doubles.

What breaks with a fixed origin today, by distance from the UBC origin:

| Distance | What breaks | Fix |
|---|---|---|
| Any | Builders bake absolute positions into float32 vertex buffers, and shaders hash world positions with `fract(sin(dot(p, …)) * 43758.5)`, whose argument is already about 1.2e6 at 4 km | Per-tile local vertices; hash in tile-local or wrapped coordinates |
| ±16.4 km | The collider hash (`colliders.js`, cell 8 m, `OFF=2048`) aliases | Widen the key (`(ix + 2^20) * 2^21 + …`) or key per tile |
| ±20 km | Float32 vertex jitter becomes visible (about 2 mm at 20 km, 8 mm at 100 km) | Per-tile origins (above) |
| -40 / +120 km | The physics grid key (`(ix+1000)*4000+…`) stops being unique | Same as colliders |
| 100 km | The server drops states past `BOUND = 1e5` (`server/region.js`, `presence.js`) | Raise it with the map; regions bound positions anyway |

Multiplayer positions are absolute float32 in the protocol (`net/protocol.js`): about 0.5 mm resolution at 4 km and 8 mm at 100 km, which is fine. Saved spots (`ubcsim.spot`, the resume key) stay absolute `{x, z, heading}`. Server movement and teleport checks are distance-based, so they don't care where the origin is.

## Making builders tile-safe

The target shape for every builder:

```js
export function buildLamps(slice, ctx) {   // slice: one tile's records; ctx: shared materials, heightAt, tile, budget
  return { objects, colliders, emitters, update(focus), dispose() };
}
```

It reads only its slice (plus neighbours' `spill` for queries), writes nothing at module level, registers colliders under the tile's group and keeps every emitter handle. The per-builder audit is summarised below.

Cross-cutting problems:

1. **Order-dependent mutation of `data`.** About a dozen steps rewrite `data` in sequence at boot (see the pipeline list above), and Physics and Surface only work after all of them. The bake removes this.
2. **Registries with no per-owner removal.** Only `buildings.js` gives its colliders a group (`'bld:'+k`); other builders register ungrouped colliders, `addEmitter` lights and `reserve()` clearances. `world/owner.js` scopes (step 2) now record colliders and emitters per owner so `release(key)` removes them; `reserve()` clearances still can't be removed.
3. **Whole-map textures** (cover, grass mask, litter, lamp light `PAINT.uLampTex`, pool rows, storefront sign atlas, map image).
4. **Whole-set scans**: furniture, vehicles, markings, traffic and the North Shore loop over every item when the focus moves. Trees, lamps, vegetation and grass already use local cells, and `buildings.js` already streams near cells with a budget and eviction.
5. **Array index as identity**: Interiors pairs `data.buildings[i]` with `physics.list[i]`; the crowd's `Campus` and the tree colliders also key on array position.
6. **Door-emitter leak** (fixed): rebuilt near cells in `buildings.js` used to add a door emitter per entrance each time; `tools/emitter-check.mjs` now guards it.

Per builder:

| Builder | Global state or whole-map input today | Verdict |
|---|---|---|
| `buildTerrain`, `drape` | One 1025² inner grid and one triangle bucket index; `heightAt` reads module `levels` | Needs split: per-tile RTIN patch with skirts, `heightAt` as a tile lookup, drape against the tile's triangles plus a margin |
| `tiled()` | Meshes share one attribute set, so one chunk can't be disposed | Small change: per-tile attributes |
| `coverMaterial` | Canvas over `data.bounds` at 0.75 px/m | Needs split: per-tile cover texture |
| `addPools` | Pushes decks into `data.areas`; one pool data texture for every pool | Needs split: decks baked, per-tile pool rows |
| `planStreets` | Whole road graph; pushes sidewalks and street trees into `data` | Bake (kerb meshes are already per 512 m tile) |
| `plantRealTrees`, `pruneRealTrees`, `plantCampus` | Dedupe, spacing and species passes over every tree | Bake |
| `addVegetation` | Module `cells`/`woods`; ungrouped colliders; raster over `data.bounds` | Small change: per-tile cells and raster, grouped colliders |
| `initClearance` | Module `cells`, extended later by `reserve()` | Needs split: per-tile index with margin, tile-owned reserves |
| landmark `prepare`, `prepareNorthShore` | Name-keyed edits to the building list | Bake as flags |
| `addLandmarks`, `addSites`, `addNorthShore` | Ungrouped colliders, emitters, reserves; many hard-coded coordinates | Needs split: each landmark becomes a tile-owned prefab at its fixed coordinates |
| `planSupports`, `indexLots` | Neighbour search over all buildings and lots | Small change, or bake `sup` |
| `addBuildings` | Near cells already streamed and grouped; far LOD is one merged mesh per style for the whole map; writes `b.roof`; door-emitter leak | Needs split: per-tile far shell, roofs baked, emitter fix |
| `addYards` | One merged driveway mesh | Small change: per tile |
| `addStorefronts` | One sign atlas sized by every front; scans all buildings per candidate | Needs split: per-tile atlas, baked plan |
| `addTrees` | One far InstancedMesh of every tree; litter canvas over every leafy tree | Needs split: per-tile far instances and litter; the impostor atlas stays global art |
| `addTreeColliders` | Ungrouped, keyed by array index | Small change: grouped, keyed by tree id |
| `addFurniture` | Ungrouped colliders; update scans every item | Small change |
| `addGrass` | Mask canvas over `data.bounds` | Needs split: per-tile mask; drawing is already focus-relative |
| `addLamps` | Global lamp-light texture in `PAINT`; emitters not kept | Needs split: per-tile texture, kept handles |
| `addMarkings` | Already per 400 m tile | Small change |
| `addVehicles` | Colliders made at boot for every parked car; update scans all | Small change: lazy, grouped, per tile |
| `addCrowd` | Roster, schedules and navgraph over the whole campus | Stays global (simulation); bodies are local |
| `poiMeshes` | One sequential `rng(5)` across every POI | Small change: seed per POI id |
| `Physics`, `Surface` | Grids over all buildings/areas; roof colliders ungrouped | Small change: per-tile add/remove, key by id |
| `Interiors` | Keyed by building index | Small change: key by building id |
| `drawMap` | One canvas over every feature | Stays global as an offline tile pyramid |
| `Wildlife` | Grids over all areas, trees, roads | Small change: per-tile add/remove |

### Rule for new detail

New builders and new detail in existing builders follow this, so streaming doesn't have to unpick it later:

1. A builder takes data records and returns the objects it made. It doesn't push into or rewrite `data`; derived data goes in a new field or a new returned list.
2. Pass a collider group to every `colliders.*` call, and keep every `addEmitter` / `reserve` handle in what you return.
3. Don't add a texture, canvas, `InstancedMesh` or merged mesh sized from `data.bounds` or from "every feature of a kind". Bucket by position (512 m tiles) instead.
4. Seed randomness per feature (its id or a hash of its position), never from a counter shared across features, and identify features by id, not array index.
5. Hard-coded coordinates are fine; they stay valid on the fixed origin.

## What stays global

- **Traffic schedule** (`world/traffic*.js`): poses are a pure function of the server clock over the global road graph. Only the meshes and colliders of vehicles inside loaded tiles exist.
- **Crowd roster, schedules and navgraph**: the simulation is campus-wide by design. At larger scale the navgraph becomes a coarse global graph between tiles plus fine per-tile pieces stitched at portals.
- **Fishing spots, farm, places, spawn points, landmark spots, stops**: small name-keyed registries in the index.
- **Sky, weather, light pool, emitter registry, hit targets**: global services; tiles register into them with handles.
- **The map**: an offline-rendered tile pyramid replaces the boot-time canvas.
- **Server rooms**: see below.

## Multiplayer sharding

Today every player in the world is in one Durable Object region named `regionName(room, 0)`; the `cell` slot in `net/protocol.js` was reserved for exactly this.

- A **region is a 4×4 block of tiles (2 × 2 km)**, `cell = (floor(i/4), floor(j/4))`. UBC stays one or two regions, so nothing changes for it at first.
- The client joins the region it stands in and **subscribes read-only to the neighbouring regions within 200 m** of a border, so players across a border still see each other. Crossing a border with 50 m of hysteresis hands the session over: join the new region, then leave the old one.
- Server checks stay per region. Movement and teleport checks are already distance-based; region DOs only need to accept a handoff from a neighbour with the player's last state.
- Presence, the "everyone" list and friends stay in a small lobby service keyed by room rather than region. Proximity voice stays peer-to-peer and already caps at 40 m.
- Casino tables, races and duels are owned by the region of their venue.

## Migration plan

Small PRs; every step before 8 keeps today's behaviour as the default.

1. **Bake, and load every tile at once behind `?tiles=1`.** `tools/bake-world.mjs` writes `data/world/`. With the flag the client fetches the index and all tiles, reassembles the `data` object and runs today's `buildWorld` unchanged. `tools/world-check.mjs` proves the round trip. Invisible to players. (For this step the bake can slice the raw data without running the mutation chain, since the client still runs it.) *Done: the bake runs in the deploy build and writes `data/world/<district>/index.json` and `t/<i>_<j>.<hash>.json`. Each tile keeps every record's original array index, so the reassembled arrays are identical. Terrain, furniture, entrances, parked cars and the packed vegetation stay in the index for now.*
2. **Hygiene that needs no tiles**: fix the door-emitter leak; give every `colliders.*` call a group; keep emitter handles; key Interiors, the crowd's `Campus` and tree colliders by id. Adopt the rule above. *Done differently: the door-emitter leak was fixed separately (`tools/emitter-check.mjs`), and the rule is adopted. Instead of editing about 160 collider and emitter call sites, `world/owner.js` adds ownership scopes: colliders (ungrouped, or under their own group) and emitters registered inside `own(key, fn)` are recorded under `key`, and `release(key)` removes them. Lazy registrations that a builder makes later from `update()` must run inside the same scope, which the tile manager will do. Ids stay as array indices for now: every tile record keeps its original global index, so `data.buildings[i]` and `physics.list[i]` stay aligned when only some tiles are loaded, as long as the tile manager fills sparse arrays by that index.*
3. **Move the mutation chain into the bake.** Split planning from drawing where needed so the planners run in Node. With `?tiles=1` the client skips the chain. *Deferred: running the whole `buildWorld` in Node showed the chain is not pure data (tree thinning reads `QUALITY.decor`, the farm plan comes from the buildings it removes, landmarks, Nitobe and streets keep module-level plans), so planning data stays global and loaded for now, and only meshes and textures stream. The order is ground first, then landmarks, far building shells and the whole-map canvases. Ground is done: with `?tiles=1`, `world/tiles.js` (`TileLayer`) builds the road and area mesh per 512 m tile within `max(400, lampFar + 128)` m of the player, at most 3 ms a frame, and disposes tiles 128 m past that; the same roads and areas are painted into the ground-cover texture so the distance still shows them. The ground cover (53 MB) is next: with the flag the whole-map cover drops to a quarter of the resolution and `world/nearcover.js` paints full-resolution cover for the 3×3 tiles around the player into one canvas that repeats every 3 tiles, so crossing a tile edge repaints only the tiles that came into range. The grass mask (18 MB) uses the same near texture and no whole-map mask at all, since grass only draws within a few hundred metres. Step 8 made all of this the only path.*
4. **Per-tile textures**: cover, grass mask, lamp light, litter, pool rows, sign atlas. The map becomes an offline pyramid. *Map done (applies without the flag): `tools/bake-map.mjs` runs the steps that change what the map shows (real trees, farm, pool decks, sidewalks, landmark edits) in Node with `@napi-rs/canvas`, draws the map with the browser's `drawMap` over `MAP_RECT` (`HARD` from `world/bounddata.js`; land past the campus data's land polygon is tinted from terrain heights), cuts a 0.35 px/m overview of it into 256 px WebP tiles (43 tiles, 1.1 MB) and writes the drawn features beside them (`features.<hash>.json`, 0.9 MB, 0.3 MB gzipped). `ui/maptiles.js` `loadMap` fetches and decodes both at boot beside the world data (a Lean boot or the iOS boot profile, `IOS_BOOT` in `core/quality.js`, decodes one 512 px raster at a quarter of the overview's scale, `lite.<hash>.webp`, 134 KB, instead of the overview tiles, and its vector tiles go down to 0.175 px/m over it), so neither map loads or decodes anything after unlock (before AGA-437 both fetched and decoded tiles on demand in play). Past 0.7 device px/m the minimap and the Map app draw sharp tiles instead: 256 px canvases `MapTiles` paints from the features at 0.7–11.2 px/m, a few features at a time within 1 ms a frame (`pump`), keeping at most 56 and repainting the least recently drawn; a tile shows the overview until it is done. The Map app pans only within `MAP_RECT`, zooms out until all of `SAFE` (its yellow line) shows with 12 px to spare and keeps it in view on an axis the screen covers, and keeps the map on its own canvas under the markers, redrawn only when the view or a tile changes. Activity icons go through `mapIcon` and are drawn on top at map scale. Without a bake (a plain static server) the game falls back to the whole-map canvas.*
5. **Convert builders** to `build(slice, ctx) → bundle`, a few per PR, cheapest first: markings, yards, furniture, vehicles, POIs, lamps, vegetation, trees, grass, roads/areas, building far shells, storefronts, landmarks and sites, terrain last. *Baking at deploy replaces building on the device, starting with ground paint (AGA-144 plan of 2026-12-05): `tools/bake-chunks.mjs` runs the boot chain and `buildWorld` in Node (`tools/browserish.mjs`) once per quality tier, since the draped meshes follow the tier's terrain detail, and writes each paint tile's mesh (markings, kerbs, parking, utilities, sports) losslessly with meshoptimizer's codecs (`world/chunkcodec.js`) to `data/world/<district>/c/<tier>/`, indexed by `chunks.json`; `pin-release` names the chunk files by content hash inside `chunks.json` instead of listing them in index.html. By default (`?baked=0` turns it off; `world/chunks.js`) the builders still place colliders and props at boot but skip draping; `world/painttiles.js` reads every tile's chunk from Cache Storage (`core/chunkcache.js`, pruned to the running release) as the world builds, decodes it on the boot worker and adds them all before Play (main.js awaits `paintSettled`), so no tile loads in while playing; a tile this device hasn't cached is draped here instead, and `pruneChunks` downloads the tier's chunks after ready for the next visit, so a first visit never waits on them. A tier whose terrain detail or decor the player overrode builds on the device as before. The campus ground (areas and roads draped on the terrain, `world.js` drawGround) is baked the same way as one chunk per tier (`world/bakedground.js`), read from Cache Storage as `buildWorld` starts and used in place of draping it at boot once a previous visit has fetched it. The bake checks that every chunk decodes bit-exact (`--check`), and the loaded tiles hash the same as the device build. Step 6 later made both stream by distance: paint tiles are no longer all resident, and the ground is one chunk per 512 m tile (`world/groundtiles.js`) instead of one per tier.*
6. **Tile manager** behind the flag: build only near tiles, keep the rest as data, dispose by radius. Then move parsing and the pure builders into a worker. *Done for the ground and ground paint, which are what step 5 baked (see What runs today): `TileLayer` takes an async `load` (the baked chunk) and a budgeted `build` (the device drape), and paint tiles are made and disposed by distance instead of all being resident. Chunk decoding already runs on the boot worker; tile JSON is still parsed on the main thread (about 0.1 s for all of UBC), because a structured clone back from a worker costs about as much as the parse. Building on the worker waits on step 3: the builders read module-level plans that only exist on the main thread.*
7. **Far LOD bake** and the skyline ring.
8. **Turn it on by default**, delete the monolithic path and `campus.json` loading. *Done: `?tiles=1` is gone, the client loads only the tiles (`campus.json` and `lots.json` are source data for the bakes and are left out of the hashed release), the whole-campus ground drape and its single baked chunk are replaced by the per-tile ground, and the whole-map grass mask is gone. `?baked=0` remains as a debug switch that builds the same streamed tiles on the device instead of reading chunks.*
9. **Regions**: region sharding by cell.

## Estimate for UBC alone

Assumptions: a 3×3 near window holds 26–31% of the tile-bound data (measured above); far LOD is about 0.2 MB of geometry per tile; atlases and global art stay as they are.

| | Today (desktop, high) | Streamed (estimate) |
|---|---:|---:|
| GPU geometry | 211 MB | about 75 MB (−65%) |
| GPU textures | 328 MB | about 220 MB (−33%): the 116 MB of whole-map canvases become about 10 MB of per-tile textures |
| GPU total | 598 MB | about 355 MB (−40%) |
| JS heap | 760 MB | about 400 MB (−45%): geometry mirrors and the full `data` object shrink with the window |
| World build on the main thread at boot | 3.0 s (4.4 s on 4 cores) | about 1.0 s for the 3×3 window, then about 0.2 s once building moves to a worker |
| Data before Play | 1.4 MB gzipped | about 0.5 MB (index plus 9 tiles) |
| Time to interactive | 17.3 s | about 15 s; the remaining 9.6 s is shader warm-up, which needs its own fix |

These are planning estimates, not measurements. What steps 6 and 8 measured (ground and ground paint streamed; buildings, landmarks, trees and terrain still whole-map) is in [PERF.md](PERF.md#streamed-world-2026-12-06): on the cloud VM at High, GPU buffers 224 → 176 MB and textures 484 → 425 MB on a first visit.

## Risks

- **Bake drift.** The planners have to run identically in Node and the browser. `world-check.mjs` and running the bake in CI (the Workers build) catch drift.
- **Seams.** Clipped ground ribbons, terrain skirts and cover textures must meet exactly; cross-tile buildings must collide from both sides (`spill`).
- **Hitches.** Building and uploading tiles while moving fast (driving, slinging, the drone) can stall frames. The budget, worker building and prefetch along the velocity vector are the mitigations; the existing hitch log in `core/diag.js` measures it.
- **Shader variants.** Any per-tile material that changes defines recompiles mid-game. Tiles must share programs, and warm-up must cover a tile's materials.
- **Parallel work.** Other work keeps adding detail to the same builders. The rule above keeps new code tile-safe; the conversions in step 5 go one builder per PR to keep conflicts small.
- **Gameplay that assumes the whole map exists**: labels, the map, crowd routes, wildlife spawns and fishing all read whole-map data today. Each one has to read from the index or tolerate missing tiles.
- **Safari**: `OffscreenCanvas` in workers needs Safari 16.4+, and iOS has no GPU timer or heap API to measure with.
