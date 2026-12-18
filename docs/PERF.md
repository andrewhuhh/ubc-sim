# Performance profile

Baseline measured 2026-12-03 on main at e51e367 (the streamed world's before and after, 2026-12-06, is under [Streamed world](#streamed-world-2026-12-06)) with the `?perf=boot` / `?perf=bench` hook in `src/core/bootperf.js`, for the chunk-streaming work in [STREAMING.md](STREAMING.md). The world has grown since (the `signage` and `amenities` boot steps didn't exist then), so re-measure before comparing against these numbers.

## How to measure

- `?perf=boot` adds a boot breakdown to the existing `?perf` trace. After the shaders are warm it prints a table over the page (and to the console as `[perf] boot {json}`), stores the report on `window.ubcPerf.boot` and fires a `ubc-perf` window event with it.
- `?perf=bench` does the same, then presses Play, pins the resolution to 100% and visits four fixed vantages (UBC only). At each it waits 5 s, samples 5 s of frames and then tallies one frame's draws by category. The runs below used a 2.5 s wait.
- Players' boot stages: every load posts its coarse boot stages (`BOOT.stages`, `core/bootclock.js`) to `POST /api/boot` (`net/bootbeacon.js`, `server/boot.js`, rate-limited per IP by `BOOT_LIMIT`, D1 table `boot_reports`, no account or IP, pruned after 60 days), with the device class, tier, cores, memory, connection, the share of bytes from the HTTP cache, the GPU family, the GPU probe's software flag and fill time and the loader's first estimate; a load that never unlocks reports the stage it quit in. `ADMIN_KEY=… node tools/boot-report.mjs [--days 7] [--by dev|tier|ret|cache|ect|cores|gpu|sha]` prints p50/p90 per stage, the loaded rate and where loads quit; loads hidden for 1 s or more are left out of the times.
- Players' long frames: every session (never localhost; `SAMPLE` in `core/longframes.js`) reports every frame of 200 ms or more (`core/longframes.js`: long-animation-frame where supported, with the script and function the browser blames (an anonymous function as `@` and its character offset in the script), the player's state, the build sha, the tier and, for a game frame, its slowest `prof` laps from `core/diag.js` and the programs it compiled and bytes it uploaded; per session the GPU family, without driver or device ids, and whether the driver compiles shaders in parallel) (and, as one entry per run, seconds of play with fewer than 20 game frames each: script `jank`, fn the run's frame rate, block its worst frame, laps and uploads summed over it, so sustained low frame rates made of shorter frames show up too) to `POST /api/perf` (`server/perf.js`, rate-limited per IP by `PERF_LIMIT`, D1 table `frame_reports`, no account or IP stored, pruned after 30 days). `ADMIN_KEY=… node tools/perf-report.mjs [--days 7] [--by cause|state|sha|tier|lap|gl|gpu] [--sha …]` sums them, most time first.
- Players' minutes of play: a quarter of sessions (never localhost; `SAMPLE` in `core/playsample.js`) summarise each 60 s of visible, full-pace play: frames, frame-gap p50/p95/max from a fixed histogram, frames over 33, 50 and 100 ms, the game frame's summed CPU work, GPU p50 (`core/gputime.js`), triangles and draw calls p50/p95, live programs, textures and geometries, the dominant state (walk, still, drive, ride, ui), the location (`outdoors` or `interior:<building id>`) and the render scale (mean and lowest over the minute, in % of the display's pixels each way, so Auto's resolution drops can't hide a regression in frame times), a crowd bucket (active NPCs plus connected peers: 0, 1-5, 6-20, 21+), per post the build, tier, lean, device kind and GPU family. Posted to `POST /api/play` (`server/play.js`, rate-limited per IP by `PLAY_LIMIT`, D1 table `play_samples`, no account, IP or user agent, pruned after 30 days) at most every 5 minutes and when the page is hidden. `ADMIN_KEY=… node tools/play-report.mjs [--days 7] [--by tier|gpu|dev|loc|state|sha|crowd]` prints n, minutes, frame times, % over 33 and 50 ms, the CPU share (work ÷ wall), tris, calls, GPU p50 and render scale (median mean / low 5th percentile of minima) per group.
- Add `?quality=low|medium|high|ultra` to pin a preset with no overrides (`PINNED` in `core/quality.js`) and `?touch=1` to get the phone build on a desktop.
- What each number is:
  - **First paint**: the browser's `first-contentful-paint` (the loading screen).
  - **First 3D frame**: the first animation frame after shader warm-up. Until then the frame loop updates the world but doesn't draw it: the backdrop covers the canvas, and a draw would block on every program that is still compiling.
  - **Interactive**: when shader warm-up finishes and the Play button works.
  - **Boot steps**: wall time between `bootMark` calls. World builders are marked inside `buildWorld`, the rest in `main.js`. Each world step also gets the meshes, triangles and geometry megabytes of the objects it added to the world group.
  - **Heap**: `performance.memory` (Chromium only; it is read without a forced GC, so treat per-step deltas as rough).
  - **GPU memory**: every `bufferData`, `texImage*`, `texStorage*` and `renderbufferStorage*` call is tallied by the WebGL object it targets and removed on delete, so it is what the game actually uploaded rather than an estimate. Texture sizes assume 4 bytes per texel unless the format says otherwise and add a third for mipmaps.
  - **CPU frame**: `Quality.begin` to `Quality.end`, the whole main-loop update plus render submission.
  - **GPU frame**: `EXT_disjoint_timer_query_webgl2` around the same span, where the browser has it (desktop Chromium does, Safari doesn't).
  - **Draws by category**: `onBeforeRender` / `onBeforeShadow` counters on every object for one frame. World objects are bucketed by the builder that added them; everything else by its top-level scene object's name (`scene: Mesh` is unnamed top-level meshes: avatars, drone, held items, activity props).

## iPhone reliability

Keep three denominators separate:

- **Arrivals**: `inbound` accounts with `server/funnel.js`'s `ARRIVED` filter (exclude suspected automation and the source of a matched hand-off). Check `milestones` before attributing exits: a name or app-gate hide can be followed by a successful load. `loaded` means unlocked, `play` comes from a visible tick, `m5` accumulates over visits. A null `app` does not establish Safari.
- **Attempts**: one anonymous `boot_reports` row per reported page, not a player. `ret` means a prior saved clean load estimate, not a warm HTTP or shader cache. `cache` describes reported transfer sizes only. A reload is not necessarily a retry, and repeat pages are not deduplicated across accounts or devices.
- **Failure signals**: `load_fails` is account-limited. `crash` is an unhidden orphaned storage marker found on a later visit, not proof of a memory kill; hidden tabs and people who never return are missed. A GL loss can also leave a marker. Its load step is **last completed**; a `link d…` marker is in the warm draw. A `play 0s` marker starts at unlock, not the first gameplay frame. Don't add failure counts to attempts.

Migration `0065_boot_progress.sql` extends the same `/api/boot` row, no account join or new identifier. For iPhone UAs, the browser family is an allowlisted hint (`safari-like` includes embedded Safari views). A recovered marker takes precedence over navigation type in `retry`. The first active checkpoint is after name resolution; earlier hides still report. `quit` on a checkpoint means the **next unfinished** stage; visible partials are excluded from the historical admin quit report. Checkpoints precede game import, data, link, warm and final settle. A higher `pulse` supersedes earlier deliveries. `vis` describes the last received observation, including hides and resumes, not visibility at an inferred death. `at` is the server receipt time. Allow at least ten minutes for right-censoring and keep the same build and window when comparing.

`play_s` is null before a gameplay frame, 0 on the first, then 30 and 300 after that many seconds of visible, focused gameplay frames on this page. Menu/hidden time and gaps over a second earn no credit. A context loss stops credit; a later fault does not erase milestones already earned. These are survival proxies, not a frame-rate target or proof of interaction. Missing beats, an unfinished stage or a hide without `fault` are **unknown**, never confirmed crashes. Only the observed load error, no-WebGL or context-loss signal populates `fault`. The existing 30 requests/IP/minute limit applies, including shared networks.

```sql
SELECT ios_browser, ret, retry, coalesce(quit, 'unlocked') stage, vis, fault,
       count(*) attempts, count(play_s) first_frame,
       sum(coalesce(play_s >= 30, 0)) reached30,
       sum(coalesce(play_s = 300, 0)) reached300
FROM boot_reports
WHERE pulse IS NOT NULL AND at >= :from_ms AND at < :to_ms
GROUP BY 1,2,3,4,5,6;
```

### Private first-minute benchmark

Use a clean checkout with dependencies installed. Run `node tools/bake-world.mjs && node tools/bake-terrain.mjs && node tools/bake-map.mjs && node tools/bake-chunks.mjs`. Then:

- `node tools/ios-bench.mjs` builds a temporary pinned release, serves it on loopback only and runs Chromium with an iPhone viewport, touch and SwiftShader. Set `BOOT_CHROMIUM` to a full Chromium executable if needed. It prints cold (new context) and warm (same origin and profile) JSON, fails on an unexpected HTTP request, page error or new in-play program and removes the bundle. Software rendering measures harness correctness, not iPhone frame rate, Metal or memory pressure.
- `node tools/ios-bench.mjs --build /path/to/new-dir` writes a **static-only** test site. Never serve the checkout or point a tester at a Workers PR preview. Review the output first. Require an isolated, access-controlled HTTPS origin with authentication on **every** file, no production cookies, bindings, secrets, API, analytics or request logging. Honor `_headers` and cache `/h/*` and `/r/*` immutably. Do not publish until approved. Remove access and delete the site after testing.
- On the private root page, tap Start test. The lab bypasses name entry and onboarding, uses local networking, a seeded random stream, clear noon and an idle spawn. Keep foregrounded. A result stays on that origin until overwritten or deleted. Copy manually **before** starting again. On a tab disappearance reopen the root; an interrupted checkpoint does not identify the cause. No USB, Web Inspector, sign-in to the game, player identity or automatic upload. Check the consent surface without loading the world via `node tools/capture.mjs ui=iosbench --viewport 390x844 --touch`.
- Use a fresh isolated profile or origin per cold pair, warm immediately on the same build. Record browser, hardware vs emulator and cold/warm separately. Use the same orientation, power and thermal conditions. Keep the reported canvas arm fixed across comparisons; don't change the live trial. Alternate baseline/candidate order across pairs and change one variable only. Report sample counts, interruptions, timings in ms, frame gaps, draw counts and late links; upload bytes are estimates, not resident memory. The idle lab minute is not the five-minute field outcome.

## Devices

| Run | Device | GPU | Preset | Viewport |
|---|---|---|---|---|
| Desktop GPU | Andrew-PC, Ryzen 9 5900X, Windows 11, headless Chrome 158 | NVIDIA RTX 2070 SUPER (ANGLE D3D11) | high | 1584×805 @1x |
| Cloud, high | 4 vCPU Linux VM, headless Chromium 158 | SwiftShader (CPU) | high | 1280×577 @1x |
| Cloud, phone build | same VM, `?touch=1` | SwiftShader | medium / low | 500×772 @1x |
| Phones | — | — | — | Not measured, see [Phones](#phones) |

The desktop run loaded from the cloud VM over a preview tunnel, so its startup and fetch times include tunnel latency for 258 modules and are slower than Cloudflare. SwiftShader frame times are meaningless (seconds per frame); its CPU-side build times and every count and byte figure are real.

## Boot

Times in ms from navigation start.

| | Desktop GPU (high) | Cloud (high) | Cloud phone (medium) | Cloud phone (low) |
|---|---:|---:|---:|---:|
| First paint (loading screen) | 1,108 | 680 | 672 | 704 |
| First 3D frame | 10,125 | 10,786 | 11,364 | 12,346 |
| Interactive (Play works) | **17,269** | 51,279 | 47,861 | 49,367 |

Where the time goes, in ms per step:

| Step | Desktop GPU (high) | Cloud (high) | Cloud phone (medium) | What runs |
|---|---:|---:|---:|---|
| startup | 2,833 | 2,212 | 1,643 | Module graph, renderer, baked textures, avatar, phone UI |
| fetch+parse | 560 | 53 | 78 | campus.json 1.9 MB, lots.json 0.4 MB, terrain.bin 0.6 MB |
| prepare data | 40 | 41 | 47 | Real trees, farm plan |
| **terrain** | 465 | 592 | 527 | RTIN mesh, cover canvas, ocean |
| **roads/areas** | 523 | 743 | 571 | Pools, streets/kerbs, area and road ribbons draped on terrain |
| **buildings** | 269 | 446 | 312 | Landmark prepare, clearance, supports, lots index, far shells |
| **lots/yards** | 6 | 7 | 8 | Driveways |
| **storefronts** | 161 | 139 | 132 | Fronts, sign atlas, labels |
| **landmarks** | 524 | 924 | 1,156 | Fountain, clock tower, gardens, artworks |
| **sites** | 19 | 9 | 12 | OSM sites |
| **trees** | 375 | 500 | 543 | plantCampus, impostor atlas, instancing, colliders |
| **grass** | 115 | 256 | 82 | Mask canvas and blade tiles |
| **vegetation** | 60 | 136 | 124 | Shrubs, hedges, understory |
| **lamps** | 84 | 118 | 169 | Lamps and the lamp-light texture |
| **props** | 200 | 269 | 296 | Markings and furniture |
| **parked cars** | 78 | 118 | 144 | Parked vehicles |
| **crowd** | 105 | 181 | 117 | Navgraph, roster, bodies |
| **pois** | 3 | 2 | 3 | Small POI meshes |
| *buildWorld total* | *2,987* | *4,440* | *4,196* | |
| physics | 7 | 20 | 9 | Building grid |
| interiors | 10 | 14 | 27 | Surface, splash, wake, interiors |
| sky/shore | 158 | 247 | 272 | Sky, light pool, North Shore |
| map image | 83 | 115 | 94 | Whole-map canvas |
| systems | 985 | 2,055 | 3,157 | Every activity and UI system up to warm-up |
| **shaders** | **9,607** | 42,083 | 38,341 | `warmUp`: 392–404 programs compiled and one forced draw |

Findings:

- On a real GPU, **shader warm-up is 56% of time to interactive** (9.6 of 17.3 s) and the world build is 17% (3.0 s). Streaming shortens the build; it does nothing for warm-up, which is driven by the program count (404 on high). Fewer material variants is a separate, larger boot win.
- Lazy warm-up (2026-12-17, `LAZY_WARM` in `core/flags.js`, `core/perf.js` `lazyWarm`): where the driver links in the background (KHR_parallel_shader_compile) and off the iOS boot profile, `warmUp` and `warmLate` build only objects within `WARM_NEAR` (250 m) of the spawn and the title shot, and `warmRest` builds the rest after Play in 4 ms tasks, nearest first. In the software-rendered CI boot (low, `?warm=lazy`) Play came at 45 s instead of 56 s (forced draw 20 s instead of 35 s). `?warm=all` turns it off for one load; `tools/boot-test.mjs --warm lazy` checks it.
- The world build is one synchronous 3–4.5 s main-thread block. The heaviest builders are landmarks, roads/areas, terrain and trees, which together are 63% of it.
- Data download is not the bottleneck: 2.9 MB raw, 1.4 MB gzipped (campus.json 734 KB, lots.json 96 KB, terrain.bin 613 KB, already compressed).

## Memory after boot

| | Desktop GPU (high) | Cloud (high) | Cloud phone (medium) | Cloud phone (low) |
|---|---:|---:|---:|---:|
| JS heap used | 760 MB | 915 MB | 639 MB | 630 MB |
| GPU buffers | 211 MB | 208 MB | 168 MB | 160 MB |
| GPU textures | 328 MB | 321 MB | 291 MB | 292 MB |
| Render targets | 59 MB | 35 MB | 1 MB | 1 MB |
| **GPU total** | **598 MB** | 564 MB | 461 MB | 453 MB |
| Scene meshes / instances | 3,339 / 48k | 2,708 / 48k | 2,833 / 41k | 2,652 / 38k |
| Triangles resident | 2.01 M | 2.06 M | 1.63 M | 1.51 M |
| Programs | 404 | 392 | 397 | 397 |

The phone build saves only 18% of GPU memory, because most of it doesn't scale with the preset:

- **Whole-map textures, 116 MB**: the terrain cover canvas (2997×3484 with mips, 53 MB), the map image (2048×3168 with mips, 33 MB), the grass mask (1998×2323, 18 MB) and a 1548×2150 canvas (13 MB). Each is sized from `data.bounds`, so each grows with the map's area.
- **Atlases**: two 2048² storefront maps (32 MB), two 2048×1024 atlases with mips (21 MB) and a run of 1024² textures.
- **Geometry by builder** (CPU-side bytes, which three.js also keeps in the JS heap):

| Builder | Geometry MB (high) | Triangles (high) | Geometry MB (medium) |
|---|---:|---:|---:|
| landmarks | 36.0 | 378k | 35.8 |
| roads/areas | 32.2 | 313k | 24.5 |
| grass | 31.6 | 230k | 6.0 |
| buildings | 27.3 | 190k | 24.1 |
| trees | 9.9 | 95k | 8.1 |
| props | 7.8 | 76k | 7.1 |
| terrain | 5.5 | 191k | 2.1 |
| parked cars | 4.1 | 40k | 4.1 |
| storefronts, lots, lamps, sites, pois, vegetation, crowd | 4.7 | 55k | 4.6 |

On a phone, Chrome and Safari start evicting a tab at roughly 1–1.5 GB combined, so 640 MB of heap plus 460 MB of GPU memory is already close. Doubling the world at the same density would double both.

## Steady state

Desktop GPU, high preset, 100% resolution. Frame times are p50/p95 in ms. Headless Chrome on Windows ran unsynced at about 144 Hz.

| Vantage | FPS | Frame | CPU | GPU | Draw calls | Triangles (incl. shadow) |
|---|---:|---|---|---|---:|---:|
| Main Mall (street level, looking up the mall) | 141 | 7.0 / 7.1 | 5.0 / 7.1 | 6.6 / 8.5 | 371 | 1.23 M |
| Aerial, 320 m over campus | 111 | 7.0 / 14.0 | 7.9 / 12.3 | 6.7 / 12.1 | 527 | 1.46 M |
| Pacific Spirit (forest floor) | 144 | 6.9 / 7.1 | 4.7 / 5.5 | 6.6 / 7.9 | 204 | 1.04 M |
| Wesbrook (residential street) | 136 | 7.0 / 13.8 | 7.0 / 8.3 | 6.9 / 8.0 | 508 | 1.37 M |

The cloud phone build (medium, SwiftShader) gives exact counts at a phone tier: Main Mall 225 calls / 660k triangles, aerial 378 / 766k, forest 127 / 481k, Wesbrook 221 / 567k.

Draw calls (main pass) and main-pass triangles by category on the desktop, high preset:

| Category | Main Mall | Aerial | Forest | Wesbrook |
|---|---|---|---|---|
| landmarks | 118 / 140k | 122 / 141k | 4 / 97k | 131 / 146k |
| buildings | 13 / 166k | 13 / 176k | 11 / 156k | 13 / 188k |
| grass | 28 / 169k | 38 / 220k | 29 / 174k | 29 / 174k |
| roads/areas | 33 / 95k | 75 / 190k | 38 / 40k | 57 / 181k |
| trees | 10 / 104k | 9 / 103k | 10 / 122k | 9 / 99k |
| terrain | 7 / 59k | 15 / 118k | 26 / 63k | 12 / 89k |
| parked cars | 4 / 40k | 4 / 40k | 4 / 36k | 4 / 37k |
| scene: Mesh (avatars, activity props) | 41 / 92k | 83 / 54k | 31 / 18k | 95 / 52k |
| shadow-pass draws, all categories | 76 | 72 | 59 | 80 |

Findings:

- The desktop GPU is nowhere near its limit; streaming is about memory and boot, not frame rate, on desktop.
- **The far building shell (about 165k triangles in 13 draws) and the landmarks (100–140k) are drawn from every vantage**, including 1.5 km away in the forest, because each is one merged mesh covering the whole map. Per-tile far LOD fixes both.
- Landmarks cost 118–131 draws from anywhere on campus: one mesh per part, not merged.
- Shadow casters are the same large merged meshes (11 building shadow draws everywhere).

## Streamed world (2026-12-06)

Before and after [STREAMING.md](STREAMING.md) steps 6 and 8 (one world-build path: tiles only, ground and ground paint streamed by distance), measured on the 4 vCPU cloud VM with headless Chromium 159 on SwiftShader at 1280×577, `?perf=boot` then `?perf=bench`, `?quality=high`, against `PIN_RELEASE=1 wrangler dev` (the release bundle). Before is main at 6749c7b. A cold boot is a fresh profile; a warm boot is the next load, after `pruneChunks` has cached the tier's chunks. SwiftShader makes shader warm-up 90–110 s and its run-to-run spread about ±15 s, so interactive times are not comparable here; boot-step times are main-thread CPU and vary about ±25% between runs. Memory and counts are exact.

| High preset | Before, cold | After, cold | Before, warm | After, warm |
|---|---:|---:|---:|---:|
| JS heap used | 893 MB | 743 MB | 774 MB | 771 MB |
| GPU buffers | 224 MB | 176 MB | 196 MB | 165 MB |
| GPU textures | 484 MB | 425 MB | 484 MB | 425 MB |
| Triangles resident | 2.33 M | 1.87 M | 2.28 M | 1.77 M |
| Scene meshes | 2,088 | 1,822 | 2,090 | 1,815 |
| `roads/areas` step | 921 ms (32.2 MB) | 404 ms (12.8 MB) | 393 ms (15.1 MB) | 196 ms (6.5 MB) |
| `buildWorld` total | 8.1 s | 7.6 s | 6.2 s | 5.7 s |
| Map data fetched | 12 files, 1.59 MB | 68 files, 1.69 MB | same | same |

- The textures drop by 58 MB in both: the whole-map ground cover is a quarter of the resolution (the full-resolution cover is one 3×3-tile canvas around the player) and the whole-map grass mask is gone.
- Geometry drops 31–48 MB: the ground mesh holds only the ground tiles within about 530 m of the player (of 55) and paint tiles out of range are freed. The cold heap is 150 MB lower, most likely because a first visit drapes only those tiles; the heap is read without a forced GC, so treat the warm-boot heap (no change) as noise.
- Data: the tiles are 98 KB more on the wire than `campus.json` plus `lots.json` (raw, as `wrangler dev` serves them), in 56 more requests that the release page preloads with the index.

Draw calls at the bench vantages (main pass; shadow calls are unchanged):

| Vantage | Before | After | Triangles before → after |
|---|---:|---:|---:|
| Main Mall (street) | 413 | 393 | 1,437k → 1,437k |
| Aerial over campus | 572 | 522 | 1,596k → 1,497k |
| Pacific Spirit (forest) | 239 | 209 | 894k → 878k |
| Wesbrook (residential) | 505 | 459 | 1,350k → 1,204k |

After the four vantages GPU buffers are 166 MB against 196 MB before: tiles behind the player are disposed rather than accumulating.

Not measured here: real-GPU frame times, interactive time on a real GPU, and hitches while crossing tile edges fast (driving, the drone). The streamed ground and paint land in a few frames from Cache Storage and drape at most 3 ms a frame on a first visit; `core/diag.js`'s hitch log and the long-frame reports (`tools/perf-report.mjs --by lap`) will show it in play.

## Phone-tier memory (2026-12-07)

The iOS funnel showed WebContent kills mid-load, so this measured Low on a phone build: headless Chromium 159 on SwiftShader with Playwright's iPhone 15 Pro emulation (393×659 at DPR 3, touch, iPhone user agent), `?perf=boot&quality=low`, against `PIN_RELEASE=1 wrangler dev` on the 4 vCPU cloud VM, cold profile. Before is main at 8be0948; lean is `?lean=1` (below). Heap is `performance.memory` at the end of warm-up (no forced GC), with the forced-GC split from `Runtime.getHeapUsage`: Chromium's figure counts ArrayBuffer backing stores, so it includes geometry and data arrays. GPU is the bootperf tally. RSS is the page (renderer) process, sampled every 250 ms; about 400 MB of it is Chromium and the shell before the game starts.

| Low, iPhone emulation | Before | After | Lean |
|---|---:|---:|---:|
| JS heap at interactive | 666–696 MB | 459–474 MB | 431 MB |
| after a forced GC: objects + array buffers | 416 + 343 MB | 238 + 238 MB | 238 + 216 MB |
| GPU buffers / textures / targets | 135 / 385 / 8 MB | 135 / 238 / 8 MB | 116 / 213 / 8 MB |
| **Heap + GPU** | **1,194 MB** | **840 MB** | **767 MB** |
| Live canvases after a forced GC | 239 MB | 83 MB | 80 MB |
| Page-process RSS, peak | 1,374–1,405 MB | 1,236–1,258 MB | 1,195 MB |
| Page-process RSS, at interactive | 1,300 MB | 1,017 MB | 990 MB |

Heap (MB, at the end of each step) / GPU (MB) / peak page RSS within the step (MB, blank where no sample fell in it):

| Step | Before | After | Lean |
|---|---|---|---|
| buildings | 172 / 25 / 694 | 171 / 25 / 658 | 195 / 25 / 701 |
| landmarks | 340 / 25 / 776 | 253 / 25 / 725 | 204 / 25 / 712 |
| trees | 414 / 35 / 928 | 300 / 35 / 793 | 277 / 35 / 765 |
| lamps | 413 / 35 / 999 | 396 / 35 / 873 | 373 / 35 / 839 |
| props | 499 / 35 / 1,058 | 404 / 35 / 925 | 340 / 35 / 988 |
| drawn colliders | 540 / 35 / 1,113 | 471 / 35 / 1,008 | 412 / 35 / 977 |
| sky/shore | 609 / 35 / 1,114 | 500 / 35 / 1,030 | 436 / 35 / 999 |
| systems | 674 / 41 / 1,249 | 547 / 41 / 1,128 | 490 / 41 / 1,077 |
| shaders (warm-up) | 666 / 528 / 1,374 | 459 / 381 / 1,236 | 431 / 336 / 1,195 |

Nearly all GPU memory is uploaded during warm-up (35 MB is resident before it), so the peak is the warm-up step, as the world's arrays and the build's garbage meet the uploads; heap at the end of `systems` plus the final GPU is the pessimistic peak: 1,202 MB before, 928 MB after, 826 MB lean.

What held the memory, and the cuts:

- **Build arrays kept alive by closures** (every tier, no visual change). After a forced GC, 160 MB of plain JS number arrays from the merged-mesh accumulator in `world/beach.js` (south shore, beaches, north shore, Nitobe, the Asian garden) were still referenced; also the far-building accumulators in `buildings.js` (15 MB), the lamp-pool bake's four 12.7 MB fields (`world/lamps.js`), the drawn-collider generator's 30 MB triangle buffer (`world/drawn.js`) and the interior clip's work arrays (`interiors/clip.js`, 20 MB). Each is released once its mesh is built. The accumulator now grows Float32 arrays instead of JS arrays, which halves its transient peak.
- **Canvases and data arrays kept after upload** (every tier, no visual change). A CanvasTexture holds its canvas and a DataTexture its array for the life of the page. `uploadOnce` (`render/canvasart.js`) frees them once the texture is on the GPU, for textures that are never redrawn: the pylon, banner and storefront sign atlases, landmark and fountain canvases, the yard and farm atlases, the leaf litter, the lamp-pool field and the far-facade arrays. A lost context reloads the page, so nothing needs them again.
- **Canvas art resolution on Low** (`art` 0.5). The nine wayfinding-pylon atlases (2048 × 830–1408 each, 100 MB of GPU plus 67 MB of canvas), the storefront sign atlas (2048 × 2880), the stall papers and the landmark and fountain canvases are drawn at half resolution through `artCanvas`. At Low's 1× render scale a phone draws a fascia or pylon face at a few hundred pixels at most, so text stays legible; up close it is visibly softer (`node tools/capture.mjs "model=prop:signs&quality=medium" "model=prop:signs&quality=low"`).
- **Lean** (`?lean=1`, or the `lean` store key the shell sets after a crash during load). Low plus `art` 0.35, icosahedron detail 0 instead of 1 for garden and shore rocks and shrub mounds (−19 MB of geometry on both CPU and GPU; flatter, more faceted, `model=prop:rocks&lean=1`), grass at twice the spacing, 10 townsfolk and 6 visitors, 30% traffic and shorter draw distances (trees 70 m, landmarks and far buildings 450 m). It keeps Low's `terrainError` and `decor`, so the baked chunks still apply.

Not cut: CPU-side geometry (135 MB, the same as GPU buffers). Posters raycast every visible mesh, contact AO and the collider builders read positions, so freeing the arrays after upload needs an owner per mesh first. Render scale was already 1× on Low at any DPR (393×659 here).

Not measured: iOS itself. WebKit has no `performance.memory`, Safari's WebGL lives in its GPU process with its own limit, and JavaScriptCore's GC timing differs from V8's, so the iOS footprint is inferred from these Chromium numbers, not observed.

## Phones

Not measured. The cloud phone-build runs above give the phone tier's memory, triangle and draw counts, but not its build or frame times.

To measure one, open the game with `?perf=bench` (add `&quality=low` for the low preset) and read the overlay once the bench finishes. iOS has no `performance.memory` or GPU timer, so its heap and GPU-time readings are blank; the GPU-memory tally still works.
