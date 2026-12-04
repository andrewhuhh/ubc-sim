# Development

Reference for working on UBC Simulator. Start with [ARCHITECTURE.md](ARCHITECTURE.md) before adding a feature.

## Code layout

`src/` is grouped by domain (`core`, `world`, `player`, `combat`, `npc`, `net`, `ui`, `activities/<feature>`, and so on), with `src/main.js` as the composition root. [docs/ARCHITECTURE.md](ARCHITECTURE.md) explains what each folder owns, the boot sequence, the frame loop and where features meet. `docs/MODULES.md` is the generated map of every module, saved-state key, multiplayer message and key binding; it is not committed, so run `node tools/arch-check.mjs --write` to write it (CI also uploads it as the `module-map` artifact).

## Downtown Vancouver and the 99 B-Line

Downtown is switched off for now (`DOWNTOWN_OPEN` in `src/core/district.js`): the stop at UBC Exchange says the service is suspended and `?district=downtown` opens UBC. The code and data stay in the repo, and flipping the flag brings it back. When it is on, a second, separate district sits behind the bus stop at UBC Exchange: press E at the stop to take the 99 B-Line to Granville Station in downtown Vancouver, and E at the stop there to ride back. Each district is its own world (`data/campus.json` + `data/terrain.bin`, or `data/downtown.json` + `data/downtown-terrain.bin`), loaded on a fresh page load, so the rest of the game stays as light as before. Downtown has the OSM buildings, roads, shops, street trees, parked cars and lidar terrain, its own multiplayer room, and none of the UBC-only content (students, farm, clubs, shops, races). `?district=downtown` opens it directly (while the flag is on). Rebuild it with:

```sh
DISTRICT=downtown uv run --with shapely tools/build_campus_data.py --fetch
DISTRICT=downtown uv run --with shapely tools/build_campus_data.py --vehicles --fetch
DISTRICT=downtown uv run --with shapely --with rasterio --with scipy tools/build_terrain.py
```

## Multiplayer

Players connect directly to each other over WebRTC using [Trystero](https://github.com/dmotz/trystero), loaded from esm.sh. Trystero finds other players through public Nostr relays. It tries several of a large relay pool at once, so one relay going down does not break matchmaking, which makes it more reliable than the small set of public WebTorrent trackers. Game data goes peer to peer and never passes through the relays, so the game stays a static site that works on GitHub Pages.

- Everyone joins one shared world room. Add `?room=<code>` to the URL to play in a private room, and use **Copy invite link** in Settings to share it. The link also carries `near=<your player id>`, so whoever opens it gets a waypoint where you are once your position arrives (older builds ignore it).
- You start with a random UBC-flavoured name such as Sleepy Raccoon or Caffeinated Crow. Change it in Settings (it is the same name as in Character) or press the reroll button next to it for a new one, and turn **Multiplayer** off there to play alone. The HUD shows how many players are online.
- Press T or Enter to chat with everyone in your room, Enter to send and Esc to cancel. Messages show in a small log in the bottom left that fades after a few seconds (it shows fully while you type) and as a speech bubble over the speaker, including you. Joins and leaves show up in the log too. Messages are plain text, capped at 140 characters with control characters stripped. You can send about one message a second with a burst of three, and a player who floods the room is muted for a minute on your side. Chat works with nobody else around, and **Chat** in Settings turns it off.
- Hold Q to talk to players within 40 m (proximity voice chat). The first press asks for your microphone, never earlier; if you block it, a short hint says how to allow it and Q stops asking. Your voice only goes to players within 40 m (it stops once they are past 48 m), and you hear others from where their character stands, fading to silence at 40 m. A gold mic sits on the name tag of anyone talking near you, and a Talking chip shows in the HUD while you talk. Settings → Display → Audio has a Voice chat volume, Mute other players, and Hold or Toggle for the key. Voice needs peer-to-peer; with `?net=local` only the talking indicators travel.
- Positions go out about 12 times a second while you move and twice a second while you stand still, as small rounded arrays. Other players are drawn about 150 ms in the past so their movement can be smoothly interpolated, and a teleport snaps them instead of sliding them across the map.
- Only the 8 nearest players within 220 m are drawn, and only those within 45 m cast shadows.
- A player whose tab is hidden shows as away. Players who stop sending for 9 seconds (3 minutes if away) are removed.
- Hold Tab for the player list: everyone in your room with their top colour, you marked, how far away each player is (or that they are away), and the room and connection type. While it's open the mouse is free, and each player has **Locate** (opens the map centred on them, where you can click next to them to set a waypoint) and a star to pin them.
- Other players show on the map and minimap as dots in their top colour with their names; pinned players get a gold ring. Up to two pinned players also get an arrow at the edge of the screen pointing their way with their name and distance, and when they are in view but too far for a name tag, the arrow hangs over them instead.
- If the Trystero script cannot load, the game falls back to a BroadcastChannel transport that connects tabs in the same browser. Add `?net=local` to force it, which is handy for testing with two tabs.

`src/net/net.js` exports `createNet(opts)`, which returns `{ selfId, peers, send, on, update }`. `peers` maps a player id to `{ name, look, state }`, where `state` is the interpolated `{ x, y, z, heading, mode, speed }`. `send(type, data, to?)` sends a game event to everyone, or to one player id, and `on(type, cb)` receives it as `cb(data, fromId, peer)` and returns an unsubscribe function. The chat uses a `chat` event whose data is the message text, and pressing G sends an `emote` event with `'wave'` so other players see you wave (older builds ignore it). Paintball uses `shot` (`{ from, id, o, v, c }` plus `w`, the weapon id, `p`, extra pellet velocities for the Scatter, and `k`, the Longshot's charge; a shot without `w` from an older build is drawn as the default Marker), `hit` (with the damage the shooter's weapon dealt, plus `b`, where on the body it landed as `[part, x, y, z, nx, ny, nz, dx, dy, dz]` in the body's rest pose, so every client paints the same spot; older builds ignore `b`, and a `hit` without it is painted by tracing its point and direction against the local copy of that player's body) and `out`. Locally, `paintball.onHit((hit) => ...)` reports every ball that hits a target that isn't a remote player as `{ target, point, dir, color, shooter, damage, local, npc }` (`local` when this player fired it, `npc` when a student threw it) and returns an unsubscribe function; returning `'ko'` from a hook (or from the target's own `hit(info)` callback) awards the knockout bonus and the KO hit marker. The crowd uses it for student reactions. `join`, `leave`, `profile`, `status` and `stream` are local events from the network layer and cannot be sent. Voice (`src/net/voice.js`) streams the mic with `net.addStream(stream, id)` and `net.removeStream(stream, id)` (no-ops on the local transport), receives `stream` as `cb(mediaStream, fromId)`, and sends `talk` (`1` or `0`) when the player starts or stops talking. `main.js` creates the connection as `net`. Fishing sends `fishrod` (`{ on, b }`, whether the rod is out and where the bobber floats) and `fishcatch` (`{ id, kg }` plus `s: 1` for a shiny, shown as a chat line and as the catch the player holds up); older builds have no handler for them and ignore them, and older fishing builds ignore `s` and any catch id they don't know. The Nest poker table has no server either, so the lowest player id seated at it deals. That host shuffles, runs the hand and broadcasts `pkstate` (the public table: seats with names, stacks, bets and folds, the board, button, whose turn it is with the time left, the pots won, `o`, the stacks paid out to players who just left, and `h`, the host id). It sends each player their own hole cards with `pkhole` (`{ n, c }`, the hand number and two cards) through `send(type, data, to)`, so nobody else's cards reach a client until a showdown shows them in `pkstate`. Players send the host `pksit` (`{ nm, buy }`, already taken from their meal plan; a full table answers `pkno` and the client refunds it), `pkact` (`{ n, a, to }`: fold, check, call or raise to an amount), `pkleave` and `pkbots`, and `pkask` on opening the table to get the current state. A player who disconnects is folded and their seat closed, and their stack goes back to them from the copy their own client keeps. If the host disconnects, the lowest remaining seated id takes over. A hand in progress is called off and its bets are returned when two or more people are still seated. Between hands the deal moves to the lowest seated id. Older builds have no handlers for these events and ignore them. The clubs send `clubscore` (`{ c, s }`: `c` names the club, such as `'archery'` with `s` the round total or `'cairn'` with `s` the repaint score, shown as a chat line), which older builds also ignore. The clubs lend their gear through `paintball.lend({ weapons, fire, leave, empty })`: the listed weapons replace the paintball loadout and HUD, `fire` receives every trigger pull (`{ eye, dir, far, hit, muzzle, charge, weapon }`) instead of a paintball being thrown, `leave` runs when the player puts the weapon away, and `paintball.endLoan()` gives the normal markers back.

## UI kit

All HUD and menu surfaces share one kit, so new features look like part of the same game. The look is "Varsity": night-navy surfaces with a light hairline edge, UBC gold for actions and state, and Barlow Condensed for titles, labels and numbers over Barlow body text. [docs/UI-SYSTEM.md](UI-SYSTEM.md) has the scales, roles and component anatomy.

- Tokens are CSS custom properties in `src/ui/kit/tokens.css`: surfaces (`--ui-surface`, `--ui-surface-hud`, `--ui-sunken`, `--ui-raised`), text (`--ui-text`, `--ui-text-2`, `--ui-hud-ink`), brand colours (`--ui-navy`, `--ui-gold`, ...), spacing roles (`--ui-inset-*`, `--ui-gap-*`, `--ui-section`), type, radii, shadows, layers and motion.
- Components: `.ui-card`, `.ui-panel` (with `.ui-panel-head`, `.ui-tabs`, `.ui-panel-body`), `.ui-chip`, `.ui-key` (and plain `kbd`), `.ui-btn` (`.primary`, `.icon`, `.ghost`, `.sm`; plain `button` gets the same look), `.ui-switch`, `.ui-slider`, `.ui-select`, `.ui-input`, `.ui-seg`, `.ui-h`, `.ui-group` with `.ui-row` (`.stack` for slider rows) and `.ui-sub`, `.ui-list`, `.ui-toast`, `.ui-prompt`, `.ui-tip`, `.ui-meter` (`.good`, `.bad`, `.thin`), `.ui-swatch`, `.ui-dot` and `.ui-hudtext` for text drawn straight over the world. `dismissable(el, close, esc)` in `src/ui/ui.js` makes a HUD card closable: it keeps a `.ui-x` close button in the corner (an H key chip when it closes on the hotkey) (re-added whenever the card's content is replaced), closes the card on a click, and registers it so `dismiss()`, called on the first Esc, closes every visible one. `esc = false` leaves a card out of Esc, and a card with the `data-live` attribute (a run in progress) hides its × and ignores both. The active item in tabs and segmented controls has the class `on`.
- New settings go in the matching Settings tab as a `.ui-row` inside that section's `.ui-group`. Volume sliders belong in the Audio group (`#opt-audio` in the Display tab) as `<label class="ui-row stack">` rows like Field of view.
- The comments at the top of `src/ui/kit/tokens.css`, `ui.css` and `src/ui/kit/kit.css` list every token and component.

## Item prices

Every collectible or resource type needs a price in `src/economy/prices.js`, either derived from its registry or set in `OVERRIDES`. `node tools/prices-check.mjs` imports every item registry (`src/activities/fishing/fishloot.js`, `src/activities/farm/farmloot.js`, `src/activities/farm/farmproduce.js`, `src/activities/foraging/fungiloot.js`) and the shops in `src/activities/shops/shopdata.js`, and fails if anything sellable has no price, an override or species entry matches nothing, a category has no shop that buys it, or a shop uses an unknown category or time and weather modifier.

## Rebuilding the map data

`data/campus.json` is generated from an Overpass export by `tools/build_campus_data.py`:

```sh
cd ubc-simulator
uv run --with shapely tools/build_campus_data.py --fetch
```

Besides footprints and heights, each building keeps the OSM tags the renderer uses for detail when they are present: `l` (building:levels), `rl`/`rh` (roof:levels, roof:height), `rs` (roof:shape), `mt` (building:material), `c`/`rc` (building and roof colour), `rm` (roof:material), `a` (amenity) and `pt` for building parts.

`--fetch` downloads a fresh export to `tools/osm-export.json` (ignored by git) using `tools/query.overpassql`. Without it, the script reuses the existing export.

OSM often maps a wing or tier as its own building inside another outline (UBC Archives inside Irving K. Barber, Meson and Electron Hall inside the Accelerator building, the stacked `building:levels` parts of residence towers), and their shared wall lines would render as two coplanar walls that z-fight. Before writing, `separate_parts` resolves every footprint that lies 90% or more inside a larger one and shares a wall line with it: a part hidden inside the other's volume is dropped, stacked tiers are trimmed so one starts where the other ends instead of overlapping by the extra metre of roof allowance, and a taller part standing inside a lower block is cut out of the block. `--overlaps` runs only this step on an existing `data/campus.json`, and `node tools/overlaps.mjs` lists any remaining pairs of buildings with coplanar walls, roofs or floors (it also runs in the browser on the final building list via `findOverlaps(buildings, baseOf)`).

`data/terrain.bin` is generated by `tools/build_terrain.py`, which reads the HRDEM 2 m DTM over HTTP range requests (no full download) and needs `data/campus.json` for the coastline:

```sh
cd ubc-simulator
uv run --with shapely --with rasterio --with scipy tools/build_terrain.py
```

It samples the bare-earth DTM onto the game's local metre grid: a 1025 x 1025 grid at 4.75 m covering the whole map and a few hundred metres past its edge (x -2432 to 2432, z -2554 to 2310, aligned to the outer grid), plus a 129 x 129 grid at 60.8 m for the surroundings out to about 3.9 km. It smooths away lidar noise, makes the coastline match the OpenStreetMap coast used for the map, slopes the seabed away from the shore, and writes heights in centimetres above sea level as gzipped int16 row deltas behind a small JSON header (about 0.7 MB). In the game, land height is `WATER_LEVEL + elevation`. `src/world/terrain.js` loads it and exports `heightAt(x, z)` (bilinear while loading, then the exact triangles of the ground mesh), `normalAt(x, z)`, `slopeAt(x, z)` (the local triangle normal) and `baseOf(building)`, and builds the ground mesh, an error-bounded triangulation of the 4.75 m grid that is draped with the roads and areas. The terrain and the draped road and area layer are split into tiles (800 m and 320 m) that share one vertex buffer, so parts behind the camera are culled instead of drawing the whole map every frame.

## Deploying

The site deploys to Cloudflare Workers on every push (Workers Builds). `wrangler.jsonc` serves the repo root as static assets, and `.assetsignore` leaves out the tools, server code, `node_modules`, README and git files. A small Worker script (`server/`) answers `/api/*` only, with a D1 database for guest accounts and saves; every other path is served straight from the assets, so the game keeps working if the API is down (it falls back to saving in the browser). The deploy build pins each page to its own release under `r/<sha>/` (`tools/pin-release.mjs`), so a deploy never mixes modules from two builds; local builds skip it. `npx wrangler deploy --dry-run` checks the config locally.

### Backend (local dev)

```sh
npm install
npm run db:migrate:local   # applies server/migrations to the local D1 in .wrangler/
npm run dev                # wrangler dev: the game and /api on http://localhost:8787
npm test                   # API tests (vitest in the Workers runtime via Miniflare)
```

`wrangler dev` simulates the sign-in email: it logs each message and writes its text (with the link) under `.wrangler/tmp/email/` instead of sending it. The plain static server from the README still works for everything except accounts. Schema changes go in a new numbered file in `server/migrations/`, applied to production with `npm run db:migrate:remote` before the code that needs it deploys.

