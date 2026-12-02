# Architecture

How the game is put together, where each piece lives, and where features meet. It covers the parts that change slowly: the layout, the boot sequence, the shared state, and the arbitration rules that decide which feature gets a key press or a prompt. The parts that change with every feature (each module's exports and users, saved-state keys, multiplayer messages, key bindings and who handles them) are generated into [MODULES.md](MODULES.md) by `node tools/arch-check.mjs --write`.

## Ground rules

- A static site with no build step: `index.html` loads `src/main.js` as an ES module, and the import map in `index.html` provides `three` (vendored in `vendor/`) and `trystero` (esm.sh). Every other import is a relative path inside `src/`.
- Two districts (UBC and downtown) share the code. Downtown is switched off for now by `DOWNTOWN_OPEN` in `core/district.js`, which then always picks UBC and leaves the bus stop suspended. `core/district.js` picks an open district from `?district=` or the last trip, and each loads its own `data/*.json` and terrain on a fresh page load. UBC-only systems are built only when `DISTRICT === 'ubc'`. Elsewhere `main.js` swaps in the inert stand-ins from `activities/absent.js`, so the rest of the code never has to check the district.
- Deploys: Cloudflare Workers Builds runs `wrangler deploy`, which runs the custom build in `wrangler.jsonc` (`node tools/stamp-version.mjs`) to write `version.json` (gitignored) from `WORKERS_CI_COMMIT_SHA`. `core/version.js` reads it at boot and polls it to notice new deploys. `_headers` makes the page, `src/` and CSS revalidate on every load (`no-cache`, the same as Cloudflare's default) and `version.json` uncacheable, so a reload always gets one consistent build. A page load that overlaps a deploy can still mix modules (Cloudflare doesn't pin a page to one version), which shows up as an import error until the next reload.
- Checks (also in AGENTS.md):
  - `node tools/arch-check.mjs`: every relative import resolves to a real export, there are no import cycles, every multiplayer message has a sender and a handler, no two actions share a default key unless they declare it, and `docs/MODULES.md` is current.
  - `node tools/prices-check.mjs`: every collectible has a price.
  - `node tools/casino-check.mjs`: casino rules.
  - `find src -name '*.js' -print0 | xargs -0 -n1 node --check`: syntax.

## Layout

Folders are listed bottom-up. A folder should import from folders above it in this list, not below. The real graph is in [MODULES.md](MODULES.md#folder-dependencies), with the known exceptions listed under "Known couplings" below.

| Folder | Owns |
| --- | --- |
| `core/` | Game-agnostic services: key bindings (`bindings.js`), localStorage access (`store.js`), activity counters (`stats.js`), quality presets and adaptive resolution (`quality.js`, `perf.js`), the diagnostics log and frame profiler (`diag.js`, imported first by `main.js` so it sees errors from every other module), the loading screen (`loading.js`), the district switch (`district.js`), random player names, and `targets.js`, the registry of everything a paintball can hit. |
| `economy/` | Money and the backpack: `wallet.js` (meal-plan balance), `inventory.js` (the backpack), `prices.js`, the one price table every sellable item derives from, and `actions.js`, the economy's rules, which the server runs as the authority and the client runs to predict (see Backend). |
| `render/` | Shaders and the look: the paint post-process and shared materials (`paint.js`), baked textures, looks, sky and weather, wind, water materials, paint splats and body paint, splashes, a triangle BVH for ray tests, and , which renders a model offscreen into an icon or a backdropped photo (the notebook dex photos). |
| `world/` | The physical world: `world.js` builds the district from the OSM data. Around it sit terrain heights (`terrain.js`, which also owns `GROUND` and `WATER_LEVEL`), collision (`physics.js`, `colliders.js`), path clearance (`clear.js`), ground surfaces (`surface.js`), trees, grass, lamps, street furniture and seats, parked vehicles, wildlife, the 99 B-Line stop (`transit.js`) and the campus bus stops (`busstops.js`: every OSM stop in `data.stops` is a fast-travel point, with the route board UI and the discovered set). Also `places.js` (the searchable place index and spawn points) and `ground.js` (water and open-ground queries and spawn picking). |
| `buildings/` | Building meshes: footprint extrusion, facades, houses, storefronts, and the supports under raised walkways. `buildkit.js` holds the geometry helpers and the seeded `rng`. |
| `landmarks/` | Hand-modelled landmarks and public art (clock tower, fountains, artworks). |
| `interiors/` | Walkable interiors (currently switched off with `INTERIORS`): floor plans, props and room data. |
| `npc/` | Students and other people: the crowd and its schedules (`crowd.js`, `students.js`, `navgraph.js`), NPC bodies, NPC paintball fights, NPC name tags, `cast.js` (scripted NPCs used by clubs and shops) and `bystander.js` (how scripted NPCs flinch at paintball hits). |
| `player/` | The local player: avatar and bike meshes, the camera rig, traversal (climbing, vaulting, tricks, web sling, and the body's pitch and roll in the air in `tumble.js`), driving, and collision impulses. |
| `combat/` | Paintball: weapons, ballistics, the first-person viewmodel, gun sounds and the killcam. |
| `net/` | Multiplayer: the transport (`net.js`, with the server relay in `relay.js`), remote players, chat, proximity voice (`voice.js`), and `multiplayer.js`, which ties them together. Also the account client (`account.js`), the cloud save (`saves.js`, with its conflict rules in `savemerge.js`) `social.js` (friends, messages and the presence socket, see Social below), and `protocol.js`, the API contract shared with the Worker (see Backend). |
| `audio/` | The ambient soundscape and music. `Soundscape` owns the one `AudioContext` and its master gain; other systems (voice included) take `sound` through their options and hang their own buses off `sound.master`, so the Sound switch mutes everything. |
| `ui/` | HUD and panels: `ui.js` (the shared UI kit helpers), the HUD, friends in the world (`friendmarks.js`), minimap and full map, the controls panel, the backpack (`backpack/`: the I bag, items laid out in 3D inside the held bag prop), the notebook (`notebook/`: the J handbook and its pure `notebookdata.js` activity registry), waypoints, touch controls, the quick cursor (`quickcursor.js`), the resource view (`devpanel.js`), floating labels (`labels.js`) and the location readout (`location.js`). |
| `activities/` | Gameplay features, one folder each: `fishing/`, `farm/` (UBC Farm and planting), `foraging/` (fungi), `clubs/` (archery, gun club, cairn, hackathon, plus the `Clubs` hub that owns every club and venue), `venues/` (dance club, Blue Chip, bookstore, the Wreck Beach night market), `rec/` (Totem Park, Storm the Wall, Wreck Beach), `casino/` (game rules plus the table presentation: 3D cards, chips and felt layouts in `kit.js`, the table rail overlay in `rail.js`), `shops/` (selling), `trials/` (time trials and the fountain hop). `kit/` holds the building blocks they share: `clubkit.js` (ground snapping, signs, map icons, panels, best scores), `socialkit.js` and `venuekit.js` (venue props and NPC crews). |
| `main.js` | The composition root. It builds every system, owns the game state and the input and frame loops, and wires the systems together through callbacks. |

Registries are pure data modules that import nothing but other registries, so tools can load them in Node: `*data.js`, `*loot.js`, `farmproduce.js`, `shopdata.js`, `trialroutes.js`, `casino/rules.js` and `casino/holdem.js`. Item registries must be listed in `economy/prices.js` (AGENTS.md).

### Known couplings

These are the places where the layering above doesn't hold. Before adding another, prefer moving the shared piece down a layer.

- `economy/prices.js` imports the item registries from `activities/` on purpose, so the price table derives from them.
- `activities/kit/clubkit.js` has become a general helper module: `world/transit.js`, `npc/cast.js` and `activities/shops/` use its ground snapping and panels. Generic helpers in it (`ground`, `clamp`, `isTyping`, `ClubUI`) are candidates for `core/` or `ui/`.
- `world/world.js` builds the crowd (`npc/crowd.js`) and imports `polyPath` from `ui/map.js`.
- `ui/notebook/` reads registries from `activities/` (fish, fungi, clubs, rec, trials, venues, shops) and the saved bests of every activity (see the shared keys in MODULES.md). Counters that no activity saves on its own (casino hands, sales, bus rides, paintball knockouts, distances) go through `core/stats.js`, which activities bump and the notebook reads.
- `render/looks.js` imports facade materials from `buildings/`.

## Backend (`server/`)

A Worker script deployed with the static assets. `wrangler.jsonc` sets `assets.run_worker_first` to `/api/*`, so only API requests run the script and every other path is served from the assets as before; an API outage can't take the game down.

- `server/index.js` hands `/api/*` to `server/api.js`, a method-and-path route table. Errors become JSON (`{ error }`): 4xx for bad requests, 503 for anything unexpected (D1 down). Requests may send `X-UBCSim-Protocol`; a different `PROTOCOL` gets 426.
- `src/net/protocol.js` is the contract: paths, limits, JSDoc types for each request and response, and the `cleanName`, `cleanLook` and `cleanSave` sanitizers. It imports nothing, so the browser loads it as is (no build step) and the Worker imports it from `../src/net/protocol.js`.
- D1 (`DB`) holds `accounts`, `sessions`, `saves`, `magic_links`, `anomalies`, `casino_tables`, and the social tables `friends`, `friend_requests`, `blocks` and `messages`. Migrations live in `server/migrations/` and run with `wrangler d1 migrations apply`.
- Sessions (`server/session.js`): `POST /api/session` creates a guest account on the first visit and rotates the cookie on every call. The cookie (`ubcsim_session`) is a random 256-bit token, HttpOnly, Secure, SameSite=Lax, scoped to `/api`, for 400 days; D1 stores only its SHA-256. A rotated token keeps working for 60 s so two tabs loading at once stay on one account. New guests are rate-limited per IP (`GUEST_LIMIT`).
- Profile: `PUT /api/profile` writes the name and look.
- Magic links (`server/magic.js`): `POST /api/auth/email` stores the SHA-256 of a one-time token (15 min, single use; 3 per account per 15 min, 5 per email per hour) and mails `/?signin=<token>` through Cloudflare Email Service (the `EMAIL` `send_email` binding, from `EMAIL_FROM`, `signin@ubcsim.ca`; `wrangler dev` simulates it and writes each message under `.wrangler/tmp/email/`). The link opens the game, which posts the token to `POST /api/auth/consume` and strips it from the address bar, so mail scanners that prefetch links can't use it up. Consuming attaches the email to the account that asked, or, when another account already has that email, signs this browser into that one (merging comes later; the guest's local progress stays on the device for the import). Using a link retires the email's other open links. "Save your progress" in the phone's Settings (Online tab, `ui/phone/account.js`) asks for the link and shows the signed-in email.
- Saves (`server/save.js`): one versioned save per account, split into the sections listed in `SECTIONS` (`protocol.js`): wallet, backpack, fishing, fungi, notebook (handbook, stats and every activity's bests), farm, shops, held, waypoints (with the discovered bus stops) and wardrobe (owned outfits and the records toward the locked ones, kept apart from the economy). Each section carries its own shape version `v` for migrations. `GET /api/save` returns `{ v: 2, sections }` with an `ETag` of its version (a shape-1 blob from the first import is sorted into sections on read). `PUT /api/save` needs `If-Match` with the version the client last saw (`0` for none), answers 412 with the current version on a mismatch, and replaces only the sections it sends. Every write goes through `cleanSave`: unknown sections and keys are dropped, each key and the whole save are size-capped, and the wallet, backpack and other numbers are clamped.
- Economy (`server/econ.js`, `economy/actions.js`, `net/ledger.js`): the server owns the `OWNED` keys: the wallet, backpack and shops' memory, the fish notebook (`fishbook`), the mushroom log (`fungi`) and the plants in the ground (`plots`). `PUT /api/save` never writes them (the other keys of their sections stay the client's): a PUT that carries them logs an `owned_put` anomaly and gets the server's copy in `adjusted`. There is no import of local progress, so a new account starts with an empty economy. They change only through `POST /api/econ { cid, acts }`: each act (`earn`, `spend`, `buy`, `ride`, `stash`, `take`, `pack`, `sell`, `cast`, `land`, `forage`, `plant`, `tend`, `harvest`) runs through `apply` in `actions.js` with the server's clock, prices and random rolls. Fishing rolls the catch on `cast` from the spot's table (`fishing/fishzones.js`) and keeps it on the line until `land`; mushrooms are sized by the server on `forage`; crops grow on the server's clock (one tend per `TEND_MS`) and are sized on `harvest`. Only produce and seeds go in the backpack as sent (`stash`). Payouts are capped per source (`PAYOUTS`: a per-claim max and a per-minute bucket; a `server` source such as `pvp`, the paintball knockout bounty, is refused here and paid only by the region), finds are capped by value per item kind (`FINDS`), items are checked against their registry with sizes held to range, and shops price sales from `prices.js` and their own memory. Acts are numbered per `cid`, so a replayed or retried batch applies once. Refused and clipped acts are logged to `anomalies`. The response carries the new sections, and the save version moves with it.
- Casino (`activities/casino/house.js`, run only by the server): `roulette` and `dice` acts carry the bets, and the server checks them against the table limits, draws the outcome with crypto randomness and stakes and pays from `rules.js` in one step, returning the outcome in the result's `out`. Blackjack (`bj` acts: `look`, `deal`, `hit`, `stand`, `double`, `split`) keeps each account's shoe and hand in the save blob's server bookkeeping (`econ.house`, never sent to clients); a move out of turn is refused, the dealer plays out and settles with `bjSettle` as soon as every hand is done, and the hole card is only in `out` after that. The browser never runs these acts (`apply` refuses them without the server's `house`). Poker still runs on the hosting client, but buy-ins and cash-outs are `poker` acts on a table id (`<room>/pk`): D1 `casino_tables` keeps each table's bank of chips bought in, and a cash-out is paid from that bank, then from a small per-account house float (`POKER_HOUSE`, which covers winnings from the bots), so chips can't be minted beyond that float. A host client can still misreport who won a hand, which moves chips between the players at that table. Refused and clipped acts are logged to `anomalies`. The response carries the new sections, and the save version moves with it.
- Client economy (`net/ledger.js`): `wallet.js` and `inventory.js` are views over it. `act(action)` applies the action to the shown state with the same rules (rolls use a seed kept with the action, so replaying it gives the same prediction), queues it (`ubcsim.ledger`) and sends the queue to `/api/econ` 0.4 s later; each answer replaces the server copy and the shown state is that copy with the unsent actions replayed on top, so the game never waits and anything the server refused disappears. `request(action)` does the same but sends at once and resolves with the server's result, for rolls the game shows (a catch, a mushroom, a harvest). Acts only the server can run (the casino games, which apply refuses locally with server_only) go the same way with no prediction, and resolve offline and are dropped when the server can't be reached; the casino tables start their animation and land on the answer. `net/saves.js` hands it the server's copy through its `owner` hooks. Actions made offline are sent on the next connection and checked like any other; the device's own copy is never uploaded.
- Client (`net/account.js`): `connect()` runs at boot without blocking it. It starts the session and returns the account's look when the server copy should replace the local one (a new device). `saveProfile` is called wherever `main.js` saves the look. Every failure is logged to the diagnostics log and the game carries on local-only.
- Cloud save (`net/saves.js`): the one in-memory copy of every saved key. Systems read it with `saves.get(key)`, write with `saves.set(key, value)` (which also mirrors the key to localStorage) and register `saves.onReplace(key, fn)` to reload when the account's copy replaces theirs. `main.js` calls `startSaves()` once `connect()` is online and waits up to 3 s for it before building the systems. Writes are debounced for 2 s and flushed on `pagehide` and when the tab is hidden (`keepalive`). On a 412 it fetches the server save, merges each changed section with `savemerge.js` against the last synced copy (`ubcsim.cloud.base`) and retries: counters add, bests keep the better record, discoveries union, and anything else keeps the local value. The OWNED sections are never merged: the server's copy goes to the ledger. The first sync on a device has no base, so counters keep the larger side; a new device with nothing local adopts the account's copy. Signing in to a different account replaces the local copy (the old one is kept in `ubcsim.saveBackup`). While the API is down, changed sections wait in `ubcsim.cloud` and sync on the next connection. Settings, key bindings, tips, the look, photos, the spawn spot and the poker seat stay local.
- Tests: `npm test` runs `server/test/` in the Workers runtime (`@cloudflare/vitest-plugin`), with the migrations applied to a fresh D1. `saves.test.js` runs the client save module against the Worker with stubbed `localStorage` and `fetch`, one module instance per simulated device.

### Friends and messages (`server/social.js`)

Players address each other by a public friend code (`accounts.code`, 7 characters from `SOCIAL.codeAlphabet`, given on first use by `ensureCode`). Account ids never leave the server. The region sends each player's code with their hello (`['+', tid, hello, fresh, code]`), which is how "add nearby player" finds them.

- `GET /api/friends` returns your code, friends, incoming and outgoing requests and the players you blocked. `POST /api/friends` takes `{ action, code }` (`add`, `accept`, `decline`, `cancel`, `remove`, `block`, `unblock`) and answers with the new listing. Adding someone who already asked you makes you friends. Friendships are stored one row each way. Blocking ends the friendship and any requests, and the blocked player then gets `not_found` for requests and messages, as if the blocker didn't exist. Limits (`SOCIAL`): 200 friends, 50 pending outgoing requests and 30 new requests an hour.
- `GET /api/messages` lists the newest conversations with unread counts. `GET /api/messages?with=CODE[&before=id]` pages one conversation, newest first. `POST /api/messages` `{ to, body }` stores a message (control characters stripped, 500 characters at most), and `POST /api/messages/read` `{ with }` marks a conversation read. Anyone who isn't blocked can be messaged, but at most 20 messages a minute, and only 5 to a non-friend until they answer.
- Every change that matters to someone online (a request, an acceptance, a removal or block, a new message) is passed to the Presence object (`changed(ids)`, `deliver(id, message)` over RPC). A Presence failure never fails the request; the client refetches on its next open.

### Presence (`server/presence.js`)

One `Presence` Durable Object (the `PRESENCE` binding, named `global`) knows who is online, for friends only. `GET /api/presence` upgrades to a WebSocket there, separate from the region socket, so friends are found in any region or room and at any distance.

- Each tab reports `['p', room, x, z, away]` about once a second (room is null while multiplayer is off). Once a second, at most, each player gets `['f', [[code, room, x, z, away], ...]]` for the friends who moved, came online or changed state; a new tab gets every online friend at once. `['x', code]` says a friend went offline.
- `['r']` tells the tabs to refetch `/api/friends` after a friendship changed; `['m', message]` carries a new message (with the sender's name).
- `['c', code, signal]` relays a call signal to a friend, both ways, and nothing else. When a callee's tab answers (`ok`) or declines (`no`), the callee's other tabs get `taken` so they stop ringing.
- Friend lists are loaded from D1 when an account connects and reloaded on `changed`. A tab may send 5 messages a second (20 burst); an account may hold 6 tabs.

### Realtime (`server/region.js`, `net/relay.js`)

Multiplayer runs through the server. Each room is a region, one `Region` Durable Object (the `REGION` binding, declared in `wrangler.jsonc` `exports`) named by `regionName(room)` in `protocol.js`; the cell slot in the name is where chunk groups go later. Rooms are `world` (UBC), `world` plus the district suffix, and `room-<code>` for private invites.

- Connecting: `GET /api/rt?room=…` must be a WebSocket upgrade with the session cookie (401 without, 403 from another origin). The Worker hands it to the region, which accepts it with the hibernation API, gives the socket a 16-bit connection id (`tid`) and answers `['w', tid]`. A region holds at most `RT.regionMax` sockets. `ping` gets `pong` from the runtime without waking the object.
- Wire format (`RT` and the codec in `protocol.js`): JSON text frames carry net.js's own messages (`h` hello, `a` away, `e` events, `q`) as `[to, msg]`. Movement is binary: a 25-byte state (time, position, heading, mode, speed, teleport count, pose, optional vehicle pose) goes up, and once per tick (`RT.tick`, 80 ms) each client gets one frame with every changed state it can see, each prefixed by the sender's `tid`.
- Interest: every fourth tick the region works out each player's view, the nearest `RT.viewMax` (64) players within `RT.view` (160 m), kept until they pass `RT.viewLeave` (200 m). A player coming into view arrives as `['+', tid, hello, fresh]` and one leaving as `['-', tid, gone]`; net.js raises `join` and `leave` for them with the reason `near` or `far`, which `multiplayer.js` doesn't announce. `['n', count]` carries the region's population for the phone's online count.
- Events: `chat` (`RT.global`) goes to the whole region, tagged with the sender's id and name so players out of view can show it. Every other broadcast event goes only to the players who can see the sender, and targeted events go to their one target. Each socket has a message budget (80 burst, 40/s); extra messages are dropped.
- Paintball (`RT.combat`): the region checks every `shot`, `hit` and `out` and relays only what it vouches for, marked `v: 1`; clients on the relay ignore unmarked hits and knockouts. A shot needs a known weapon (`combat/weapondata.js`) within its fire rate (3 at once, then one per 0.9 × the weapon's `rate`), and the region records it with the shooter's position. A hit must name a recorded shot (one hit per pellet per target, within 4 s), a target the shooter can see, within the weapon's range plus 12 m of the shooter's recorded or current position; its damage is held to `damageCap`. The region keeps each player's health from vouched hits with the game's regeneration (`PAINTBALL`), so an `out` is relayed only when that health is spent and the named shooter hit within 6 s. It then credits the shooter's account itself through `grant` in `server/econ.js` (the server-only `pvp` payout, once a minute per pair of accounts, never between one account's tabs) and sends the shooter a `paid` event, after which `ledger.sync()` fetches the new balance. Student knockouts stay a client `earn` capped by `PAYOUTS.paintball`, because only the client simulates those fights.
- Movement checks: each binary state is checked against the last one the region allowed. It may cover 1.5 × its mode's top speed (from `player/movedata.js` and `world/vehicledata.js`, so faster vehicles or swimming raise the limits on their own; air takes the fastest of them, with the terminal fall speed vertically) over the time banked since the last state, up to 2 s, plus 0.25 s for jitter. A longer jump needs the state's teleport counter to move, and either a trip the client announced with `['t', x, z]` (`net.travel`, sent by `teleport()` in `main.js` for respawns, waypoints and bus-stop rides; 4 at once, then one per 8 s, landing within 30 m) or a teleport token (3, then one per 15 s). A refused state isn't relayed and is logged to `anomalies` as `rt_speed`, `rt_teleport` or `rt_jumps` (at most once per 30 s per kind and connection, with a count); nobody is kicked, and after 3 s of refusals a teleport token takes the new position. The first state after connecting sets the baseline, as the hello does.
- Voice: the relay carries WebRTC signalling (`['v', …]`) only between players the region places within `RT.voice` (60 m). Audio stays peer-to-peer. `GET /api/rt/ice` returns Cloudflare TURN credentials when the `TURN_KEY_ID` and `TURN_KEY_TOKEN` secrets are set, and STUN only otherwise (the current state, so players behind symmetric NATs may not hear each other).
- Client (`net/relay.js`): implements the transport interface net.js already used for Trystero (`send`, `addStream`, `removeStream`, `stop`, and the `message`/`join`/`leave`/`stream`/`error` handlers, plus `up` when the socket is welcomed). It waits for the account session before connecting and reconnects with backoff up to 15 s, showing "Cannot reach other players, retrying" meanwhile. `?net=p2p` switches back to the Trystero mesh and `?net=local` to BroadcastChannel tabs until the relay reaches parity.
- Out of view means out of the client: Near me, map dots and invite links (`?near=`) only find players within the view radius. Friends are the exception: their positions come from presence (below) at any distance.
- Failure: only `/api/*` runs the Worker, so a region error never stops the game from loading; multiplayer stays offline and keeps retrying.
- Load test: `node tools/rt-load.mjs --url http://localhost:8787 --bots 100 --seconds 60` (against the "API dev server") holds headless players in one region and reports server message rates, client bandwidth, view sizes, relay latency and, with `--pid`, the workerd CPU.

## Boot sequence (`main.js`)

1. Settings and the look load from `core/store.js`, `net/account.js` starts the session in the background, the renderer and paint post-process are created, and the district data and terrain are fetched.
2. `buildWorld` builds the static world. Then `Physics`, `Surface`, `Interiors`, `Sky` and the map image are created.
3. The place index is built (`world/places.js`) from farm places, buildings, POIs, named areas, club, venue, trial, rec and festival places, and storefronts, in that order. The first entry with a name wins. Fountain-hop targets and spawn points are resolved from it by name.
4. The spawn point is chosen: a transit arrival, then the saved spot, then a random open spot near one of `SPAWN_POINTS`.
5. The player state `P`, camera state `cam`, avatar and bike are created (the avatar takes the account's look if the server has a newer one). Then every system is built in dependency order: paintball, multiplayer, HUD, waypoints, fishing, fungi, farming, seats, clubs, farm, shops, trials, driving, traversal, handbook, killcam, camera rig, touch controls, labels, location and wildlife.
6. Shaders are warmed up, the frame loop starts, and the Play button unlocks.

## Shared state

- `P` (in `main.js`) is the one player object every system reads: `pos`, `vel`, `heading`, `grounded`, `riding`, `driving`, `swimming`, `climbing`, `seat`, `crouch` and so on. Systems receive it as `player` in their options and may set the flags they own (`driving` belongs to `player/driving.js`, `seat` to `world/furniture.js`). `main.js`'s `step()` owns everything else.
- `cam` holds yaw, pitch, the view index, shoulder and ADS. The camera rig, paintball, fishing, touch and the killcam read and write it.
- `state` is `'intro' | 'play' | 'character'`. The phone, notebook and backpack are held objects (below); the full map is the phone's Map app (`FullMap` in `ui/map.js` draws into it while it is open). Farming's seed picker and the shop panel are modal on their own (`farming.open`, `shops.open`). Systems get `state: () => state` rather than the variable.
- `settings` is persisted as `ubcsim.settings`. Systems read it live, and `setOption` writes it.

### The options-object (`ctx`) pattern

Systems are classes built with one options object, `new Fishing({ scene, player: P, sound, toast, state: () => state, busy: … })`, which they keep as `this.ctx`. Anything that changes over time is passed as a callback rather than a value. Systems don't import each other's instances. Everything they need comes through `ctx`, so `main.js` is the one place to see who depends on whom. The exceptions are module-level singletons that are effectively global services: `colliders` (`world/colliders.js`), the wallet, the backpack and the key bindings. When a dependency is built later, `main.js` adds it afterwards (`Object.assign(clubs.ctx, { bike, trav, … })`, `transit.ctx.player = P`) or passes a getter.

## Where features meet

These are the conflict points. Each new feature that takes input, shows a prompt or locks the player has to be added to every one that applies.

### Who is busy (`engaged` in `main.js`)

`main.js` names every activity that can occupy the player in one `engaged` table (`indoors`, `fishing`, `club`, `seated`, `seatNear`, `paintball`, `driving`, `vehicleNear`, `farmStand`, `table`, `held`). Each system's `busy` option is built from it with `busyWith(...)`. The current rules:

| System | Blocked while |
| --- | --- |
| Transit (bus stop) | indoors, fishing, club, seated, table, held |
| Bus stops (route board) | indoors, fishing, club, seated, table, held, paintball, driving (riding the bike or swimming also hides it) |
| Driving (enter a car) | indoors, fishing, club, seated, table, held |
| Farming (planting) | club, fishing, paintball, seated, seatNear, driving, vehicleNear, table, held |
| Farm (stalls and chores) | club, fishing, paintball, seated, seatNear, driving, vehicleNear, table, held |
| Shops (selling) | club, fishing, paintball, seated, farmStand, driving, table, held |

The killcam (`allowed`) and the plant key in the keydown handler have their own inline conditions, and both also stay out while `table` is set.

### Camera takeover (`table`)

`table` is set while the player is playing at a festival table (`clubs.table`, the festival's active booth). Opening a table releases the pointer and hands the camera to the table: the festival exposes a focus pose (`clubs.focus`: `eye`, `at` and a blend `k` from 0 to 1), and `CameraRig` (`player/camera.js`) blends its normal pose toward it as the last step of `update` and hides the local avatar once the blend passes 0.4. `Festival.frameTable` fits that pose to the screen: it slides the eye and target sideways and up, and dollies back, until the booth's `fit` points (the felt outline) land in the area above the table rail, so the rail never covers the felt, cards or chips. Leaving (E, Esc, the rail's Leave button, or moving more than about a metre) runs the blend back to 0 over the same 0.8 s, so the camera returns smoothly to wherever the rig is. While `table` is set, a canvas click does not re-capture the pointer and a drag does not turn the camera, because clicks on the felt place bets (a raycast against each game's `pads`). Any other system that wants the camera must check `engaged.table()` first.

### Held objects (`held`)

The notebook, the phone and the backpack are held objects run by `player/held.js`: one at a time, registered with `{ id, key, prop, pose, view, clicks, root, onKey, onOpen, onClose, anyState }`. A click on the world puts the object away unless it sets `clicks` (the backpack takes clicks on its items). `view` is an optional camera eye in the avatar's local space (the backpack looks down into the open bag); without it the camera eases over the shoulder. The backpack also takes the worn bag off the avatar (`avatar.wearPack`) while it is out, and lets go of the hands when `Carry` (`activities/carry/`) takes them for a Hold. Opening one releases the pointer, shows its DOM `root`, blends an arm pose and a prop into the avatar (`avatar.attachToHands`) and exposes `held.focus` (`eye`, `at`, `k`) over 0.45 s. `CameraRig` takes the table focus first, then the held focus (unless the selfie view is on), and keeps the avatar visible for it. While one is out, a capture-phase keydown listener in `main.js` sends every key to `held.keydown` (Esc or the object's key closes it, else its `onKey`) and stops it there, movement input is ignored, and the quick cursor and canvas click don't re-lock. Driving, riding, swimming and touch get a plain overlay with no pose or camera.

### The interact key (E)

`main.js` handles E first, in this order: get in or out of a vehicle, then the bus stop (the route board first, then the 99 B-Line stand, which in UBC only rides from the board), then the bike, then interiors, shops, the bus stop again, fungi and farming, falling back to the bike. Clubs, the farm, shops, seats and the killcam also listen for E themselves (see "Handled in" in MODULES.md) and rely on their `busy`/prompt state to stay out of each other's way.

### The prompt line (`updatePrompt`)

Only one prompt shows, and none while the route board is open. The first match wins: driving, riding, seated, fishing rod out, a vehicle is closer than the bike, the bus stop (route board, then the 99 B-Line stand), the bike, interiors, shops, fungi, clubs, farm, fishing spot, seats, trials, farming. A new interactable needs a `prompt` getter and a place in this list.

### Shared keys

H means horn, then race, then close popups; R means reload in paintball and the rod at a fishing spot. Bindings declare these with `shares`, and `tools/arch-check.mjs` rejects any other default overlap.

### Paintball targets (`core/targets.js`)

Everything other than players that a paintball can hit registers a source with `hitTargets.add(source)`. `source.targets()` returns its live targets every frame, and the optional `source.near(point)` hears about balls that land close by without hitting anything. `Paintball.gather` collects the targets near the player, traces each ball against them and calls `target.hit(info)` with the point, direction, colour and shooter. This is the one hit path for every NPC type and animal:

| Source | Targets | Reaction |
| --- | --- | --- |
| The crowd (`npc/crowd.js`) | Students | `npc/npcfight.js`: health, flinch, flee, hide, fight back or knockout |
| `npc/cast.js`, `activities/kit/socialkit.js` (`Cast`), `activities/kit/venuekit.js` (`Crew`) | Shopkeepers, festival dealers and stall keepers, club, venue and rec crews | `npc/bystander.js`: a short flinch, body paint, a glare and an annoyed line; they never leave their post or stop the activity they run |
| Wildlife (`world/wildlife.js`) | Birds and squirrels | Paint tints the animal; it scatters, takes off, flits or bolts up its tree, and near misses startle it too |

A target with a `matrix`, `pose` and `st` (the shared NPC body) is ray-tested against the body's limbs and keeps body paint in `target.paint`; any other target is a cylinder of `radius` and `height`. Remote players' balls are simulated locally and hit the same targets, so everyone sees NPCs and animals react to every shot. A new shootable thing registers a source; it should not patch `Paintball`.

### Proximity voice (`net/voice.js`)

Push-to-talk on the `voice` action (Q). `main.js` builds `Voice` with `net`, `mp.players`, `sound`, `settings`, `toast` and the HUD chip, calls `press`/`release` from its key handlers and `update(camera, P.pos)` right after the multiplayer update.

- Mic: `getUserMedia` runs on the first press only, with echo cancellation, noise suppression and auto gain. A denial sets `mic = 'denied'`: later presses show the hint at most every 10 s and only ask again if the Permissions API says the mic is now granted. Talking flips `track.enabled` instead of adding or removing the track, so a press never renegotiates, and a `talk` message (1 or 0) tells peers to show the indicator.
- Transport: `net.addStream(stream, id)` and `net.removeStream(stream, id)` map a player id to its connection and add or remove the track on a per-player `RTCPeerConnection` that the relay negotiates through the region (perfect negotiation; the lower `tid` is the polite side), or on the Trystero peer with `?net=p2p`. Every 0.5 s the stream is added for peers within 40 m and removed past 48 m (hysteresis), so the mesh only carries voices between players who can hear each other. Incoming streams arrive as the `stream` system event; one that arrives before the peer's hello is held until it. The BroadcastChannel transport has no media, so there only the `talk` indicators work.
- Playback (audio): each remote stream goes through a muted `<audio>` element (Chrome needs one for WebRTC audio to reach WebAudio), a `MediaStreamSource` and an HRTF `PannerNode` (linear distance model, silent at 40 m) placed at the speaker's interpolated position, into one voice bus (`settings.voice`, zero with `settings.voiceMute`) on `sound.master`, so the master volume and Sound switch apply. The rig camera drives the `AudioListener`.
- Cleanup: a peer's `leave` (every peer leaves when multiplayer is switched off) drops its playback, indicator and outgoing stream. `pagehide`, which a district change triggers, stops the mic.

### Social (`net/social.js`, `ui/friendmarks.js`, phone apps)

`main.js` builds `Social` after multiplayer with a `where()` getter (room, position, away; room null while multiplayer is off). It loads `/api/friends` and `/api/messages` once the account is online, holds the presence socket (reconnecting with backoff up to 30 s), reports where you are when you move more than 2 m or every 15 s, and raises `friends` (with any new incoming requests), `presence`, `online`, `threads`, `message` and `signal` through `social.listen`.

- Players are matched to friends by `peer.code`, which the relay takes from the region's `+` message. `RemotePlayers.isFriend` colours an in-view friend's name tag.
- `FriendMarks` draws every online friend in your room: within 160 m of an in-view friend the region's player tag is used, and otherwise its own label with the distance, at the presence position (the y comes from the terrain). Tracked friends (Track in the Friends app, two at most, saved as `friendPins`) get an edge-of-screen arrow while off screen. Its `markers()` add friends out of view to the minimap and map, and the Friends app's Map button centres the map on a friend and pulses a ring there (`FullMap.ping`). This replaces the star pins of the old Tab list.
- Phone apps: Near me (`ui/phone/near.js`, the `players` action, Tab) lists players in view by distance with Add or Accept and Message. Friends (`ui/phone/friends.js`) has requests, friends with their status (distance in your room, elsewhere, a private room, offline), Message, Track and Map, Remove and Block behind a tap on the name, your code and add-by-code, sent requests and the block list. Messages (`ui/phone/messages.js`) lists conversations and shows one with a reply box. A new message you aren't looking at becomes a quiet phone notification, and the Messages and Friends tiles carry a dot for unread messages and waiting requests.

### Calls (`net/call.js`, `ui/phone/call.js`)

A friend can be called from the Friends app while they're online. `Calls` sends `ring`, `ok`, `no`, `busy` and `end` signals and the WebRTC offer, answer and ICE candidates (`sdp`, `ice`) through `social.signal`, so the Presence object relays them in any region and only between friends. Incoming signals are handled one at a time in order. Unanswered rings stop after 30 s, and the callee's other tabs stop ringing when one of them answers (`taken`).

- Audio: one `RTCPeerConnection` per call, with ICE servers from `/api/rt/ice`. The friend's voice plays without a panner through a gain on `sound.master`, at the voice volume.
- Your side is the proximity-voice mic. `voice.ready()` asks for the mic if needed, and `voice.hold(true)` keeps the track enabled for the whole call (Mute releases it), so players within 40 m hear your half of the call through proximity voice and see you talking. The friend's voice is never sent to them.
- UI: the hidden `call` phone app shows the name, state or timer, Accept/Decline or Mute/End. While a call is ringing or live, N opens the phone straight to it, an incoming call opens it if the phone is out, and `#call-chip` at the top of the HUD shows the name and state and opens the call when clicked. A short WebAudio ringtone (incoming) or ringback (outgoing) plays while ringing.

### Saved state and messages

The localStorage keys and multiplayer message types are listed with their modules in MODULES.md. A key used by more than one module (the notebook reads every activity's best score) is a contract between them.

## Frame loop (`frame` in `main.js`)

The order matters wherever one system reads what another wrote in the same frame:

1. `step(dt)` (once, or twice when the frame is slow) moves the player, bike and seats, applies traversal and swimming, and resolves collisions.
2. Killcam, camera rig, traversal visuals, multiplayer (sends local state, interpolates peers), driving (`tick`, remote cars, engine audio).
3. Sky (returns `lit`: daylight, window glow, cloud cover), then world window glow.
4. Gameplay systems: paintball, fishing, handbook, fungi, farming, clubs, farm, shops, transit, trials, wildlife.
5. World animation (crowd, water, wind, vehicles), then interiors.
6. Shared shader uniforms (`PAINT.*`), the soundscape, and post-process inputs (scope, speed effects). `render/speedfx.js` turns the player's measured speed into one amount (linear from 90 km/h to full at 400 km/h, the same in every mode) that drives the FOV kick in `CameraRig` and the edge blur, chromatic aberration and speed lines in the paint post-process.
7. Render, then the HUD outside the intro: minimap, labels, location, prompt, HUD, waypoints, touch, crowd name tags, the phone's Map app.

The loop is bracketed by `prof.frame(now)` and `prof.end()` from `core/diag.js`, with a `prof.lap('name')` after each system. Laps are always recorded (a few dozen `performance.now()` calls a frame) so that a hitch over 50 ms logs which systems ran long; per-system averages are only accumulated while the full resource view is open. A new system in the loop gets its own `prof.lap` so its time isn't billed to the next one.

## Adding a feature

1. Put it in the folder that owns it: a new activity gets `activities/<name>/`, with its data in a pure `<name>data.js` registry.
2. Take what it needs through its options object, not by importing another system's instance.
3. If it can occupy the player, add it to `engaged` and to the `busyWith` lists of the systems it should block. If it has an interaction, give it a `prompt` and a place in `updatePrompt` and in the E-key order.
4. New key? Add an action to `core/bindings.js`. New saved state? Use a `ubcsim.` key that isn't taken. New network message? Make sure something handles it. New item? Price it in `economy/prices.js`.
5. If it is UBC-only, build it behind `UBC` in `main.js` and add an inert stand-in to `activities/absent.js` if other code calls it.
6. Run `node tools/arch-check.mjs --write` and the checks above, then load both districts (`/` and, with `DOWNTOWN_OPEN` on, `/?district=downtown`).
