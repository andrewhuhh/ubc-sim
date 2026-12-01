# UBC Simulator

A walkable, stylised UBC Point Grey campus in the browser, in the spirit of [Stanford Simulator](https://stanfordsimulator.com/). Every building, path, field and fountain comes from OpenStreetMap, so the campus has its real layout and building names, and the ground follows real lidar elevation.

## Play

It is a static site with no build step. Serve this folder and open it:

```sh
cd ubc-simulator
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` straight from disk will not work, because the game loads ES modules, `data/campus.json` and `data/terrain.bin`.

## What is in it

- Real terrain from lidar: Point Grey is a plateau about 70 to 100 m above the sea, with the Wreck Beach and Spanish Banks bluffs dropping to the beaches, ravines on the north side and gentle slopes across campus. Buildings sit on the ground with a plinth, interiors put their ground floor level with the main entrance, roads and fields are draped over the hills, and walking and biking slow down uphill and speed up downhill. Feet and bike wheels sit on the ground you see: ground height is read from the same triangles the terrain mesh draws, plus the thin road and field layers on top, and the bike pitches to match the slope under both wheels.
- About 1,270 buildings extruded from OSM footprints and heights, with lit windows at night. Facades come in a few material families based on photos of campus: grey granite Collegiate Gothic, white concrete, blue-green glass curtain walls and Brock Commons' timber panels, with Place Vanier's red brick and Buchanan's light grey brick.
- Detailed buildings within a few hundred metres of you, built from each footprint and height: floor counts from OSM levels (or the height), window grids that follow real floor heights with recessed frames, mullions and sills drawn in the shader, glazed ground floors and entrances with canopies facing the nearest path, plinths, cornices and parapets, setback towers, rooftop plant and stair housings, and OSM roof shapes. Gothic buildings get ashlar stone, paired pointed windows, buttress piers and crenellations; glass buildings get spandrels and fins. Further away the cheaper single-prism buildings take over.
- Houses and townhouses built from a small set of templates (gable, hip, cross-gable and front-gable roofs with eaves, porches, chimneys, corner boards, lap siding, shutters and coloured front doors), fitted to each footprint and facing the street.
- Hand-built landmarks: the Ladner Clock Tower in pale board-formed concrete with its louvred belfry (its clock shows the in-game time), the Gothic core of Irving K. Barber with its tall traceried window, pointed entrance and corner pinnacles, the AMS Student Nest's sawtooth roof, glulam columns on its glazed west wall and zinc cowl, Koerner Library's stepped glass terraces and skylight, the Museum of Anthropology's concrete frames, the Chan Centre's zinc cylinder, the Iona tower, the Rose Garden beds and pergola, and waving flags, cairns, monuments and the Reconciliation Pole.
- Martha Piper Fountain, where you spawn, rebuilt from photos of the 2013 PFS Studio plaza at its OSM size (17.8 m across). It has a seat-height concrete rim with a notched weir lip, ipe slat benches, steel "THE UNIVERSITY OF BRITISH COLUMBIA" letters and an engraved "MARTHA PIPER PLAZA", plus the offset still mirror pool. A centre ring of ten tall jets stands inside a ring of 28 small ones. The jets are cheap instanced shader columns with falling droplets and mist, and the water ripples and foams where each jet lands. The "Mad Dash" runs too: in the last ten minutes of every hour the jets climb higher as classes change. You can step up onto the rim and wade in the pool. Around it are running-bond unit pavers, curved benches and banner light poles. At night the rim glows from LED strips at its base and the jets are lit from below.
- A light illustrated look: soft watercolour-blotch toon shading, thin ink outlines that fade with distance, a soft glow and a moody colour grade with vignette, and trees that dither out of the way of the camera. It can be turned off in Settings.
- A procedural sky with drifting, sun-lit clouds whose cover follows the weather, shader stars, and cloud shadows that roll across campus.
- The North Shore mountains, Howe Sound and a downtown skyline on the horizon, and an ocean with moving waves and sun glints.
- A persistent student body: about 340 seeded characters, each with a name, look, major, year, home residence (or a bus commute) and a weekly class timetable in real campus buildings. Whoever's schedule puts them outdoors right now is where you'll find them: walking to class, lunch at the Nest or another food spot, the library, the gym, sitting on a lawn, chatting in small groups, or heading home at night. Campus is busiest between classes, nearly empty late at night and quieter in the rain, when people stay in and the rest walk under umbrellas.
- Students follow the real path and road network (A* over a graph built from the map), keep to the right, wait at road crossings, step around each other and you, come and go through building doors, and turn their heads to look at you. They come in a mix of hairstyles (short, long, bun, ponytail), T-shirts, hoodies and jackets, some with backpacks, and in the rain they hold their umbrellas by the handle. Their knees and elbows bend as they walk and run, and on lawns some sit with a knee up. Press G near someone to say hi and see their name, major, home and what they're doing right now. People you've met keep their name tag, and how they feel about you (including being hit with paint) is saved between sessions.
- Street lamps that light warm pools at night.
- Pitched shingle roofs on houses and small buildings, and rooftop units on larger flat roofs.
- Shoreline foam and turquoise shallows along the coast, and wet, glossy paving with puddles in rain.
- Ambient sound: wind, rain, quiet footsteps in time with your stride and bike sounds (a rolling tyre hum, freewheel ticking when you coast, the odd chain rattle and a wind rush that grows with speed) that change with the surface (pavement, grass, forest dirt, sand, shallow water and indoor floors), birds by day, splashing water at Martha Piper Fountain and the clock tower chiming the hour, both placed left or right of you.
- Habitat-aware fungi to discover and harvest across campus. Species follow broad Pacific coast ecology: shaggy manes favour lawns, shelf fungi and lion's mane grow by mature trees, and rare chanterelles hide deep in the forest. Rain produces more and larger finds, season changes the odds without making anything unavailable, and each six-hour spawn stays stable across reloads. Cluster mass and personal bests are saved locally. The fictional Legendary Thunderbird's Nest is an enormous navy bird's-nest fungus with golden "eggs," found only by old cedars in the rain.
- Generative background music, made live with Web Audio (no audio files), that follows where you are: warm pads and a sparse pentatonic melody around Main Mall and the campus core, airy drones with bells and wood tones in Pacific Spirit, slow swells at the beaches, a gentle pulse by the Nest and plazas, a muffled version indoors and a darker, slower one at night. It crossfades over a few seconds when you move between zones and ducks during paintball. Settings has Music (default 40%, 0 turns it off) and Effects volume sliders.
- Far trees drawn as camera-facing impostors rendered from the real tree models at startup, with full 3D trees within about 180 m of the player.
- Swaying grass tufts near the player on every lawn and patchy lawn colour. Trees come in five species based on UBC's campus tree inventories: the big red oaks that line Main Mall, maples, small ornamentals (cherries, dogwoods, purple plums and Japanese maples), Douglas-firs and western redcedars. Each tree gets its own size, rotation and colour, foliage follows the real season in Vancouver (autumn colour in October and November, cherry blossom in March and April), and crowns sway in the wind. Campus buildings have foundation shrubs and clipped hedges at their corners.
- Roads, paths, fields, gardens, beaches, ponds and the coastline, plus roughly 20,000 trees: OSM trees, Pacific Spirit forest (mostly Douglas-fir and redcedar), rows of oaks along Main Mall, street trees along the malls and boulevards, and ornamentals scattered over campus lawns. Stairways are built as real steps, and the trail stairs down to Wreck Beach are wooden with handrails.
- Walkable interiors. Buildings have entrances on the ground floor (a framed door and canopy on the facade), and walking through one, or pressing E next to it, takes you inside. Interiors are generated from each building's footprint and height when you get close and thrown away when you leave, seeded so a building always has the same layout. Academic buildings get corridors, classrooms, offices and tiered lecture halls; libraries such as Koerner and Irving K. Barber get book stacks and study tables; the AMS Nest and other student centres get a food court; residences get dorm rooms, lounges and study rooms. Every multi-storey building has a stair core you can walk up floor by floor, and taller ones have an elevator. Interiors are lit at night, and the camera goes to first person inside so it never ends up behind a wall.
- Real floor plans for the big ones. The AMS Student Nest, Irving K. Barber Learning Centre, Koerner Library and Buchanan Block A are laid out from their published floor maps and directories (`src/interior-data.js`): the Nest's lower-level Commons and Agora terraces, Great Hall, climbing wall, Lev Bukhman Theatre, AMS offices and Michael Kingsmill Forum; IKB's heritage entrance hall with the Ridington and Lillooet rooms, the Learning Commons atrium, Ike's Cafe, the Victoria Learning Theatre and the Music, Art and Architecture Library; Koerner's seven levels from the stacks below Main Mall up to the Research Commons; and the A-block classrooms in Buchanan. Their doors sit where the real entrances are (from OpenStreetMap), on whichever floor meets the ground there, with outdoor steps where the street is lower than the floor. These buildings have several stair cores, open stairs and atriums, and their rooms are labelled as you walk in. Chemistry, Chemistry Physics, Hennings and Buchanan Block D use their real entrance positions with generated rooms.
- Walk, sprint, jump and climb buildings; ride or summon a bike; swim if you go over the cliff at Wreck Beach. You keep your momentum when you leave the ground: running or riding off a ledge, roof, bluff or the crest of a hill carries you on an arc, including the speed the slope gave you, and you land with a small camera dip. Slopes that are too steep to stand on make you slide. Grass, dirt and sand are a little slower than pavement (sand and shallow water much slower on a bike), and wading through ponds, the shoreline or Martha Piper Fountain splashes.
- Close, wide, drone and first-person views that F cycles through, with a quick eased camera move between them instead of a hard cut. The camera switches to first person while you are inside a building and goes back to your chosen view when you step outside. There is a field of view slider in Settings for first person, a minimap, and a full map with search and teleport.
- Adaptive resolution. With Resolution on Auto (the default) the game measures your display's refresh rate and frame times and lowers the 3D view's internal resolution in steps (100%, 85%, 75%, 63%, 50%) when frames run long, then slowly raises it again when there is headroom. On high-DPI screens Auto starts at 75% (1.5x) and only climbs higher when it holds the refresh rate there. The HUD, text and map stay sharp, and ink outlines and glow keep the same size at every scale. Settings also has fixed 100%, 75% and 50%. Shaders for both shadow settings, including shadow casting, are compiled while the game loads, so turning shadows on or off, dusk, new buildings and picking up a marker don't stall a frame. Nearby detailed buildings are built a few at a time and only the newly entered blocks are uploaded, and interiors are built a little each frame, with the ground floor of buildings within about 40 m prepared before you reach the door. Add `?perf` to the URL to log slow frames to the console with their CPU time, draw calls, triangles and newly compiled shaders or uploaded geometry.
- Several spawn points around campus (Martha Piper Fountain, Main Mall by the Ladner Clock Tower, the Nest, Koerner Library, the Rose Garden, MOA, Brock Commons and War Memorial Gym). You start at a random one, facing the landmark, and paintball respawns pick a new one.
- Live Vancouver time and weather from Open-Meteo (it is usually raining), with menu overrides.
- A fountain hop speedrun from Martha Piper Fountain to the MOA reflecting pool, with a saved best time.
- Paintball mode (P, or Paintball mode in Settings) works in every view. Four markers, each with its own model, rate of fire, spread, ball speed, hopper size, reload and sound: the **Marker** (1, full-auto, 40-ball hopper, red-dot sight), the **Pistol** (2, fast semi-auto, 12-round magazine), the **Scatter** pump (3, seven smaller balls per shot in a tight cone, 6 shells) and the **Longshot** (4, hold the trigger to charge, release to fire; a full charge is a very fast, very precise ball that tags a player out in one hit, with a peep sight and the strongest zoom). Press 1 to 4 or scroll the mouse wheel to switch; pressing a number outside paintball mode jumps straight in with that marker. In first person you see the marker in hands and sleeves that match your character's skin tone and top (hoodie or T-shirt), with weapon bob, sway, a pump or slide that cycles and a bolt that pulls back while you charge; in third person your character holds it, faces where you aim and fires from the hands along the crosshair, and other players see you holding the marker you just fired for a few seconds. Right mouse or Z aims down the sights; Settings has a **Paintball aim** option for Hold (the default) or Toggle (click once to zoom in, again to zoom out), handy on laptops and trackpads. Balls fly at 95 to 320 m/s with a faint paint-coloured tracer, still drop a little under gravity, and are aimed so they land on whatever is under the crosshair; hits are tested against a slightly padded body, and a soft two-tone tick plus a hit marker confirm each hit (once per shot, even for the Scatter). The crosshair shows each marker's real spread and blooms only slightly, with no camera kick. Paintballs leave bright splats on buildings, ground, trees and people, with the oldest fading out. Each marker has its own ammo, and a small HUD shows the loadout, ammo, charge, hits, score and health. Glowing ammo crates sit on paths and lawns near you; walk into one to refill every marker, and another turns up elsewhere a little later. Students who get hit flinch, wear the paint and run off, and some turn around and lob paintballs back at you.
- Characters are small low-poly rigs (pelvis, spine, chest, neck, head, shoulders, elbows, hands, hips, knees and feet) drawn as one skinned mesh each, with blended idle, walk, run, jump, fall, landing, climbing, treading water, front crawl and riding animations. On a bike your hands stay on the handlebars and your feet on the pedals, which turn with the wheels while you pedal and stop level when you coast, and you lean into turns. In paintball mode both hands hold the marker. Press G to wave.
- Fishing at Wreck Beach, Tower Beach, Acadia Beach (the west end of Spanish Banks) and the Nitobe Garden pond, each marked with a small wooden fish sign and a fish icon on the map and minimap. Press C at a spot to take out the rod (C, Esc, walking away, getting on the bike or starting paintball puts it away). Hold left mouse or Space to charge a cast and let go, wait for the bobber to dip, click or press Space to hook, then hold to lift the green bar and keep the fish inside it until the meter fills. Catches are real local species (chinook, coho, pink and chum salmon, cutthroat trout, lingcod, copper rockfish, starry flounder, Dungeness and red rock crab, shiner surfperch, Pacific herring and the Nitobe koi, which you let go), some campus junk (a lost UBCcard, a soggy MATH 100 textbook, a Blue Chip cookie, a Compass card, a bike lock, an old boot, a traffic cone) and a very rare Golden Thunderbird. What bites depends on the spot (sand, rocks or fresh water), the live Vancouver time of day, month and weather, and rarer fish fight harder. A small catch card shows each one with its weight and your personal best, which is saved in the browser, and other players see your rod and a chat line when you land something.
- Fun mode, character customisation (build, hoodie, T-shirt or jacket, short, long, bun, curly or no hair, an optional backpack and colours), and controls that mirror Stanford Simulator.
- A HUD that stays out of the way. F1 hides all of it, labels and name tags included, for clean screenshots. A small km/h speedometer shows next to the minimap while you ride, move fast or fall. The map (M) opens as a panel over the live game with search, pan, zoom and click to teleport, and M, Esc or a click outside closes it. **Labels** in Settings turns the floating names off or picks which kinds show: buildings, landmarks (fountains, art and monuments) and people (players and students you have met).
- Settings open as a tabbed side panel (Controls, Display, World, Online) on the right, from Esc or the gear button, and the game keeps running behind it: you can still walk, sprint and jump while it is open, and the mouse is free to click it. Esc, the close button or a click on the world closes it and takes the mouse back. Floating building names are plain outlined text that fades out towards 150 m (280 m in the drone view), and landmark names fade out towards 80 m.
- Real-time multiplayer with no server: other players appear with their own character, name tag and the same animations, including pedalling and leaning on their bikes and waving when they press G. See [Multiplayer](#multiplayer).

The other online pieces of the original (sign-in, notes, tag) need a backend and are not included.

## Multiplayer

Players connect directly to each other over WebRTC using [Trystero](https://github.com/dmotz/trystero), loaded from esm.sh. Trystero finds other players through public Nostr relays. It tries several of a large relay pool at once, so one relay going down does not break matchmaking, which makes it more reliable than the small set of public WebTorrent trackers. Game data goes peer to peer and never passes through the relays, so the game stays a static site that works on GitHub Pages.

- Everyone joins one shared world room. Add `?room=<code>` to the URL to play in a private room, and use **Copy invite link** in Settings to share it.
- You start with a random UBC-flavoured name such as Sleepy Raccoon or Caffeinated Crow. Change it in Settings (it is the same name as in Character) or press the reroll button next to it for a new one, and turn **Multiplayer** off there to play alone. The HUD shows how many players are online.
- Press T or Enter to chat with everyone in your room, Enter to send and Esc to cancel. Messages show in a small log in the bottom left that fades after a few seconds (it shows fully while you type) and as a speech bubble over the speaker, including you. Joins and leaves show up in the log too. Messages are plain text, capped at 140 characters with control characters stripped. You can send about one message a second with a burst of three, and a player who floods the room is muted for a minute on your side. Chat works with nobody else around, and **Chat** in Settings turns it off.
- Positions go out about 12 times a second while you move and twice a second while you stand still, as small rounded arrays. Other players are drawn about 150 ms in the past so their movement can be smoothly interpolated, and a teleport snaps them instead of sliding them across the map.
- Only the 8 nearest players within 220 m are drawn, and only those within 45 m cast shadows.
- A player whose tab is hidden shows as away. Players who stop sending for 9 seconds (3 minutes if away) are removed.
- Hold Tab for the player list: everyone in your room with their top colour, you marked, how far away each player is (or that they are away), and the room and connection type.
- If the Trystero script cannot load, the game falls back to a BroadcastChannel transport that connects tabs in the same browser. Add `?net=local` to force it, which is handy for testing with two tabs.

`src/net.js` exports `createNet(opts)`, which returns `{ selfId, peers, send, on, update }`. `peers` maps a player id to `{ name, look, state }`, where `state` is the interpolated `{ x, y, z, heading, mode, speed }`. `send(type, data, to?)` sends a game event to everyone, or to one player id, and `on(type, cb)` receives it as `cb(data, fromId, peer)` and returns an unsubscribe function. The chat uses a `chat` event whose data is the message text, and pressing G sends an `emote` event with `'wave'` so other players see you wave (older builds ignore it). Paintball uses `shot` (`{ from, id, o, v, c }` plus `w`, the weapon id, `p`, extra pellet velocities for the Scatter, and `k`, the Longshot's charge; a shot without `w` from an older build is drawn as the default Marker), `hit` (with the damage the shooter's weapon dealt) and `out`. `join`, `leave`, `profile` and `status` are local events from the network layer and cannot be sent. `main.js` creates the connection as `net`. Fishing sends `fishrod` (`{ on, b }`, whether the rod is out and where the bobber floats) and `fishcatch` (`{ id, kg }`, shown as a chat line); older builds have no handler for them and ignore them.

## UI kit

All HUD and menu surfaces share one small kit in `ui.css` (tokens and components) and `src/ui.js` (helpers for UI built in JS), so new features look like part of the same game. The look is "paper and ink": warm translucent paper with a thin navy ink outline and a small hard drop shadow, echoing the ink outlines of the painted world, with UBC gold as the only accent (on and active states, progress). `.ui-ink` is the dark variant for short-lived things over the world, such as toasts, chat lines and tooltips. `style.css` only places things on screen and holds game-specific pieces.

- Tokens are CSS custom properties on `:root`: colours (`--ui-paper`, `--ui-navy`, `--ui-ink`, `--ui-line`, `--ui-gold`, ...), radii (`--ui-r-sm` to `--ui-r-pill`), spacing (`--ui-s1` to `--ui-s5`), shadows (`--ui-shadow`, `--ui-shadow-sm`, `--ui-border`), type (`--ui-t-xs` to `--ui-t-xl`) and stacking layers (`--ui-z-world`, `--ui-z-hud`, `--ui-z-panel`, `--ui-z-overlay`, `--ui-z-top`).
- Components: `.ui-card`, `.ui-panel` (with `.ui-panel-head`, `.ui-tabs`, `.ui-panel-body`), `.ui-chip`, `.ui-key` (and plain `kbd`), `.ui-btn` (`.primary`, `.icon`, `.ghost`; plain `button` gets the same look), `.ui-switch`, `.ui-slider`, `.ui-select`, `.ui-input`, `.ui-seg`, `.ui-h`, `.ui-group` with `.ui-row` (`.stack` for slider rows) and `.ui-sub`, `.ui-list`, `.ui-toast`, `.ui-prompt`, `.ui-tip`, `.ui-meter` (`.good`, `.bad`, `.thin`), `.ui-swatch`, `.ui-dot` and `.ui-hudtext` for text drawn straight over the world. The active item in tabs and segmented controls has the class `on`.
- New settings go in the matching Settings tab as a `.ui-row` inside that section's `.ui-group`. Volume sliders belong in the Audio group (`#opt-audio` in the Display tab) as `<label class="ui-row stack">` rows like Field of view.
- The comment at the top of `ui.css` lists every token and component.

## Controls

| Action | Key |
| --- | --- |
| Move | W A S D |
| Sprint | Shift |
| Jump / climb | Space (hold it against a wall to climb) |
| Get on / off bike | E |
| Enter / leave a building, take the elevator | E (at a door or inside the elevator) |
| Harvest a fungi cluster | E (near fungi) |
| Call bike | B |
| Next view (close, wide, drone, first person; first person only indoors) / swap shoulder | F / Q |
| Map / minimap north-up | M / Y |
| Fountain hop | H (hold to give up) |
| Wave / say hi to a student | G |
| Chat | T or Enter (Enter sends, Esc cancels) |
| Paintball mode | P |
| Fire / reload (in paintball mode) | Left mouse / R |
| Aim down sights (in paintball mode) | Right mouse or Z (hold or toggle, set in Settings) |
| Pick a marker | 1 to 4 or mouse wheel (1 to 4 also start paintball mode) |
| Take out / put away the fishing rod | C (at a fishing spot; Esc also puts it away) |
| Cast / hook / reel | Hold left mouse or Space (while fishing) |
| Settings panel (including field of view) | Esc or the gear button |
| Show FPS, render scale and refresh rate | Backtick |
| Player list | Tab (hold) |
| Hide the UI for screenshots | F1 |
| Player name and reroll, multiplayer and chat on/off, invite link | Esc, then the Online tab |

### Phones and tablets

On a touch screen (a coarse pointer with touch points; add `?touch=1` or `?touch=0` to the URL to force it) the game shows touch controls from `src/touch.js` and `touch.css`, and desktop is unchanged:

- Put your left thumb anywhere on the left half for a joystick; push past the ring to sprint. Drag on the right half to look (Settings → Controls has a look speed slider).
- The arrow button jumps (hold it against a wall to climb, or cast and reel while fishing). The column under the gear has next view, call bike, paintball and chat, and tapping the minimap opens the map, where you pinch to zoom, drag to pan and tap to teleport.
- Buttons for the current prompt (Ride bike, Enter a building, Elevator, Say hi, Fish, the fountain hop) appear at the bottom centre.
- In paintball mode: fire (hold it and drag to aim while firing), aim (toggles), reload and a button that switches markers.
- The HUD moves out of the bottom corners, settings open as a bottom sheet on narrow screens, and the page never scrolls or zooms.

Touch devices use a lighter preset from `src/quality.js`: pixel ratio capped at 1.5 (lower on big tablets), no MSAA, a 1024 shadow map, shadows and the painted look off by default (both can be turned back on in Settings), sparser grass, at most 40 active students, a shorter 3D tree range and a coarser terrain mesh. Show FPS also reports draw calls and triangles. If the browser drops the WebGL context (iOS does this under memory pressure), the game offers a reload that puts you back where you were.

## Rebuilding the map data

`data/campus.json` is generated from an Overpass export by `tools/build_campus_data.py`:

```sh
cd ubc-simulator
uv run --with shapely tools/build_campus_data.py --fetch
```

Besides footprints and heights, each building keeps the OSM tags the renderer uses for detail when they are present: `l` (building:levels), `rl`/`rh` (roof:levels, roof:height), `rs` (roof:shape), `mt` (building:material), `c`/`rc` (building and roof colour), `rm` (roof:material), `a` (amenity) and `pt` for building parts.

`--fetch` downloads a fresh export to `tools/osm-export.json` (ignored by git) using `tools/query.overpassql`. Without it, the script reuses the existing export.

`data/terrain.bin` is generated by `tools/build_terrain.py`, which reads the HRDEM 2 m DTM over HTTP range requests (no full download) and needs `data/campus.json` for the coastline:

```sh
cd ubc-simulator
uv run --with shapely --with rasterio --with scipy tools/build_terrain.py
```

It samples the bare-earth DTM onto the game's local metre grid: a 1025 x 1025 grid at 3.8 m covering the whole map, plus a 129 x 129 grid at 60.8 m for the surroundings out to about 3.9 km. It smooths away lidar noise, makes the coastline match the OpenStreetMap coast used for the map, slopes the seabed away from the shore, and writes heights in centimetres above sea level as gzipped int16 row deltas behind a small JSON header (about 0.7 MB). In the game, land height is `WATER_LEVEL + elevation`. `src/terrain.js` loads it and exports `heightAt(x, z)` (bilinear while loading, then the exact triangles of the ground mesh), `normalAt(x, z)`, `slopeAt(x, z)` (the local triangle normal) and `baseOf(building)`, and builds the ground mesh, an error-bounded triangulation of the 3.8 m grid that is draped with the roads and areas.

## Deploying

The site deploys to Cloudflare Workers as static assets on every push (Workers Builds). `wrangler.jsonc` serves the repo root, and `.assetsignore` leaves out the tools, README and git files. `npx wrangler deploy --dry-run` checks the config locally.

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the ODbL. Elevation from the [High Resolution Digital Elevation Model (HRDEM), CanElevation Series](https://open.canada.ca/data/en/dataset/957782bf-847c-4644-a757-e383c0057995), Natural Resources Canada, contains information licensed under the [Open Government Licence - Canada](https://open.canada.ca/en/open-government-licence-canada). Rendering by [three.js](https://threejs.org/) (MIT, vendored in `vendor/`). Peer-to-peer networking by [Trystero](https://github.com/dmotz/trystero) (MIT). Weather from [Open-Meteo](https://open-meteo.com/). Look textures, watercolour terms, wind, water, surf and wet-sand shaders adapt studies from [glsl-studies](https://github.com/gokayfem/glsl-studies) (MIT); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Unofficial fan project, not affiliated with the University of British Columbia.
