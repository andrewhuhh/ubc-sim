# Asset and render audit

Measured on 2026-12-01 against `main` at 70dccc0. Everything below is measured, not estimated, with the caveats in [Method](#method).

## Method

- Headless Chromium (Playwright 1.x) on SwiftShader (`--use-angle=swiftshader`), 4 vCPU and no GPU. Settings were the defaults except: resolution fixed at 100% (so Auto does not rescale between samples), time 13:00, weather clear, multiplayer and sound off. No URL parameters.
- A temporary test hook (injected by the harness at serve time, not committed) tagged every scene object with the `src/*.js` module that added it. That gives per-system draw calls and triangles (main pass and shadow pass, using `onBeforeRender` / `onBeforeShadow`), geometry bytes and texture sizes.
- `renderer.info` was read after each frame for calls, triangles, geometries, textures and programs. The JS heap (`performance.memory`) was read after a forced GC.
- **Render cost** is the median time of `post.render(scene, camera)` followed by a 1-pixel `readPixels`, at 480x270. The `readPixels` forces SwiftShader to finish the frame. Wall-clock frame time (rAF deltas) was useless in this environment: the headless compositor delivered a frame every 1 to 4 s whatever the scene cost, and the GPU process leaked about 1 GB per 10 s of rendering, so each sample ran in a fresh browser.
- Run to run, the render-cost numbers move about 10 to 20%. Treat them as a software-GPU proxy. The triangle and call counts are exact and repeatable, and they are the main evidence.
- Locations: Martha Piper Fountain, Main Mall (Ladner Clock Tower), the Nest, the Rose Garden, MOA and a drone view over Koerner Library. Per-system toggles were measured at Main Mall.

## Ranked table

Ranked by measured cost before this change. Tris are main-pass triangles at Main Mall; the shadow column counts shadow-pass draws. Fidelity is 1 (looks bad) to 5 (looks great) at normal play distance.

| # | Asset / system | Cost before (Main Mall) | Fidelity | Verdict |
|---|---|---|---|---|
| 1 | Ground drape (roads, paths, plazas, fields draped on terrain; `world.js`) | 1 draw, 236k tris, 24.9 MB non-indexed VBO, whole campus every frame (bounding radius 2.4 km, so never culled) | 4 | **Fixed**: split into 320 m tiles that share one buffer, so off-screen tiles are frustum-culled |
| 2 | Grass (`grass.js`) | 1 draw, 184k tris (553k vertices running a 5-fetch wind/height vertex shader), 25.9 MB, `frustumCulled = false`. Toggle: -186k tris, about -28% render | 4 | **Fixed**: 36 blocks; blocks behind the camera or entirely past the 45 m grass radius are skipped. Same blades, same look |
| 3 | Terrain (`terrain.js` RTIN mesh plus 3.9 km outer ring) | 1 draw, 173k tris, 5.1 MB, always fully drawn | 4 | **Fixed**: split into 800 m tiles over the shared index (no vertex duplication) |
| 4 | Street lamps (`lamps.js`) | 2,082 lamps x 3 instanced meshes, all drawn every frame: 162k main tris plus about 87k shadow tris. Toggle: -253k tris, about -15% render | 2 (6-sided posts, 6x4 heads) | **Fixed**: only lamps within 400 m drawn; within 90 m full detail at higher fidelity (10-sided post and trim, 10x8 head) with shadows; 90 to 400 m a 5-sided post and head without trim or shadows. Halo glow still covers all 2,082 lamps at night. 162k to 11k tris |
| 5 | Buildings and facades (`buildings.js`, `facade.js`) | 13 draws, 164k tris, 22 MB geometry, 10.7 MB textures; already split into near detailed blocks and a far merged shell | 4 | Keep. The far shell's shadow casters have an 800 m bounding radius, so the shadow pass draws the whole shell. Splitting the far shell into tiles is the next shadow win |
| 6 | Shadows (2048 PCF directional, 150 m box) | Off: -310k tris, -54 draws, about -17% render | 4 | Keep. Most of the cost is large merged casters (buildings, landmarks) passing the shadow frustum as a whole. Tiling those (see #5) is cheaper than a smaller shadow map |
| 7 | Landmarks, monuments, public art (`landmarks.js`) | 12 draws, 76k tris (95k total, 592 instanced roses), 5.7 MB. Toggle: -154k tris incl. shadow, about -12% render | 4 | Measured only: another agent is rebuilding these models |
| 8 | Painted post-processing (`paint.js` ink look) | Full-screen down/blur/composite passes with 8-tap AO and ink edges. Clean look: about -14% render | 5 (signature look) | Keep. Adaptive resolution already scales this pass |
| 9 | Trees (`trees.js`) | 11 draws, 47k tris; 18,626 far impostor quads (37k tris) plus full meshes within 70 to 180 m; 640 KB atlas | 4 | Keep. Already LOD'd and instanced |
| 10 | UBC Farm props, hedgerows, fence, film, signs (`farm.js`) | 46k tris drawn from Main Mall, about 1.5 km away; 4 shadow casters | 4 | **Fixed**: hidden beyond 1.1 km from the farm's bounds (46k to 2k tris at Main Mall). Field ground colours stay |
| 11 | Storefronts (`storefronts.js`) | 3 draws, 16.6k tris, but 26 MB of canvas textures (sign atlas and interior day/night maps) | 4 | Keep geometry. Texture memory is the largest of any system; halving the interior map size is a future option |
| 12 | Vehicles (`vehicles.js`) | 1 draw, 12.9k tris, never culled | 3 | Out of scope (being rebuilt by another agent) |
| 13 | Fountain (`fountain.js`) | 8 draws, 9.5k tris, 12 MB textures (paving) | 5 | Keep. The paving texture is large for its footprint |
| 14 | Wildlife (`wildlife.js`) | 2 draws, about 10k tris, no shadows | 4 | Keep |
| 15 | Crowd / students / NPC bodies (`crowd.js`, `npcbody.js`, `students.js`) | 2 instanced draws, 6.6k tris (8 of 90 slots active), shadows | 3 | Keep. Cheap; most cost is CPU steering |
| 16 | Sky dome, ridges, rain and snow (`sky.js`) | 2 draws, 6.7k tris; rain is 5,000 line segments, snow 5,000 points, only drawn in that weather | 4 | Keep |
| 17 | Fungi (`fungi.js`) | 458 separate meshes (34k tris), all shadow casters, hidden beyond 220 m | 4 | Keep for now. Near the woods this is dozens of draws; merging each spawn into one mesh is the fix if it shows up |
| 18 | Avatars (`avatar.js`) | 26 meshes, 2.5k tris, up to 15 shadow draws for the player | 4 | Keep. Merging body parts would save about 20 draws per avatar |
| 19 | Ponds and ocean (`water.js`) | 2 draws, 4.1k tris plus a 2-triangle ocean plane | 4 | Keep |
| 20 | Furniture and props (`furniture.js`) | 1 draw, 1.4k tris near you (rebuilt by distance) | 3 | Keep |
| 21 | Decals and paint splats (`decals.js`) | 1 instanced draw, 0 tris until you paint | 4 | Keep |
| 22 | Particles (splash, ballistics, ammo) | 0 to 2 draws, only while active | 3 | Keep |
| 23 | Fish models (`fishmodels.js`) | Rendered off-screen once per catch to a small target; nothing per frame | 4 | Keep |
| 24 | Building interiors (`interiors.js`) | 5 draws, 5.4k tris near entrances | n/a | Out of scope (being disabled) |
| 25 | Textures overall | 96 textures; largest: storefronts 26 MB, fountain 12 MB, buildings 10.7 MB, farm 4.2 MB (RGBA estimates, excluding mipmaps) | n/a | See #11 and #13 |
| 26 | Data files | `data/campus.json` 1.31 MB (425 KB gzipped, served compressed by Cloudflare), 14 ms to parse; `data/terrain.bin` 681 KB, already gzipped int16 deltas. Both fetch in under 30 ms locally. Time to a playable Play button: 10 to 16 s headless, dominated by shader compilation on SwiftShader | 5 | Keep. Not a bottleneck |
| 27 | JS heap | 305 MB after GC (unchanged by this work) | n/a | Worth a heap snapshot; not investigated here |

## Before and after

480x270, fixed 100% resolution, 13:00, clear. Render cost is the SwiftShader proxy described above.

| Location | Draw calls | Triangles | Render cost (ms) |
|---|---|---|---|
| Martha Piper Fountain | 318 → 382 | 1,388k → 918k (-34%) | 1900 → 1730 |
| Main Mall | 254 → 368 | 1,403k → 987k (-30%) | 1715 → 1477 |
| The Nest | 331 → 373 | 1,422k → 847k (-40%) | 1601 → 1258 |
| Rose Garden | 196 → 224 | 1,385k → 795k (-43%) | 1287 → 1164 |
| MOA | 152 → 179 | 1,282k → 604k (-53%) | 1113 → 1034 |
| Drone over Koerner | 200 → 162 | 1,366k → 767k (-44%) | 999 → 600 |

Per system at Main Mall (main pass):

| System | Before | After |
|---|---|---|
| Ground and terrain (`world`) | 84 draws, 427k tris | 161 draws, 262k tris |
| Grass | 1 draw, 184k tris | 24 draws, 123k tris |
| Lamps | 3 draws, 162k tris (+87k shadow) | 5 draws, 11k tris |
| UBC Farm | 9 draws, 46k tris | 4 draws, 2k tris |

Memory: renderer geometries go from 547 to 738 (tile geometries share their buffers, so GPU memory does not grow). The JS heap is unchanged at about 305 MB, and textures (96) and shader programs (331 to 333) are the same.

Draw calls rise by 30 to 110 at ground level because the ground, terrain and grass are now several meshes. Each extra call is a cheap state-sharing draw (same material and program), while triangles fall by 0.4 to 0.7 million. In the drone view, calls fall too.

## Changes

- `src/world/world.js`: `tiled()` sorts a mesh's triangles into square tiles and gives each tile its own geometry with a draw range over one shared buffer, plus a tight bounding box. It is used for the terrain (800 m tiles) and the draped ground layer (320 m tiles). Lamps are updated with the player's position.
- `src/world/lamps.js`: two instanced tiers refilled from a 40 m grid when you move 10 m. The near tier has higher-detail geometry and casts shadows; the far tier is a lighter post. The halo instances still cover every lamp.
- `src/world/grass.js`: tuft geometry is generated block by block, and each of the 36 blocks is drawn with its own draw range. Its bounding sphere follows the wrapped block position, so the camera frustum culls it. Blocks fully outside the grass radius are hidden.
- `src/activities/farm/farm.js`: props, hedgerow leaves, hoop-house film, fence and signs are hidden beyond 1.1 km.
- `src/core/quality.js`: `lampNear` and `lampFar` (90 m and 400 m on desktop, 60 m and 250 m on touch).

## Not changed, and why

- Logarithmic depth buffer: it disables early-z on every material, but the painted post reads it for ink edges and AO, so removing it means rewriting `paint.js`.
- Shadow map size and type: the cost is in caster triangles (see #5 and #6), not map resolution.
- Landmarks, vehicles and interiors: other agents own them.
