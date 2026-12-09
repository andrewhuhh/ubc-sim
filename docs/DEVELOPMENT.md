# Development

Read [ARCHITECTURE.md](ARCHITECTURE.md) before adding a feature: it says which folder owns what and where features meet. `docs/MODULES.md`, the generated map of every module, saved key, multiplayer message and key binding, isn't committed; `node tools/arch-check.mjs --write` writes a local copy, and CI uploads one as the `module-map` artifact.

## Running locally

```sh
npm install
npm run db:migrate:local   # applies server/migrations to the local D1 in .wrangler/
npm run dev                # wrangler dev: the game and /api on http://localhost:8787
```

`wrangler dev` runs the Worker (`server/`) with its D1 database and Durable Objects, so accounts, saves, multiplayer, the casino and races all work. Sign-in emails aren't sent: each is logged, with its link, under `.wrangler/tmp/email/`. `TURN_KEY_ID` and `TURN_KEY_TOKEN` in `.dev.vars` give voice chat TURN relays; without them it uses STUN only.

A plain static server (`python3 -m http.server 8000`) runs the game without the API, after `node tools/bake-world.mjs` has cut the map into the tiles the client loads (`data/world/`, gitignored; rerun it after rebuilding the map data). `wrangler dev` bakes them itself. Every API call fails soft, so the game saves to the browser and multiplayer stays offline; `?net=local` connects tabs of the same browser instead.

### URL parameters

| Parameter | Effect |
| --- | --- |
| `?room=<code>` | Play in a private room. Settings → Online → Copy invite link adds `near=<player id>`, which sets a waypoint on the inviter |
| `?net=local` / `?net=p2p` | Use the BroadcastChannel transport (tabs in one browser) or the peer-to-peer Trystero transport instead of the server relay |
| `?touch=1` / `?touch=0` | Force touch controls on or off |
| `?quality=<tier>` | Pin a graphics preset with no overrides; with `?perf=boot` or `?perf=bench` for profiling ([PERF.md](PERF.md)) |
| `?baked=0` | Build the world on the device instead of reading the deploy-time chunks ([STREAMING.md](STREAMING.md)) |
| `?backdrop=live` | Render the title backdrop live instead of the still |
| `?fishseed=<n>` | Seed fishing's random rolls |

On `localhost` and `127.0.0.1` only: `?autostart` skips the title and onboarding, `?time=<hour>`, `?weather=<kind>`, `?season=` and `?snow=<0–1>` override game time and weather, `?residences` opens the residences, and `?ambush` / `?fabled` force a legendary ambush or a Fabled fight on the next cast.

## Checks

`node tools/verify.mjs` is the merge gate, run by the `verify` job in `.github/workflows/ci.yml` on pull requests and the merge queue. It syntax-checks every `.js` and `.mjs` under `src/`, `server/` and `tools/`, runs every `tools/*-check.mjs` (a new check joins by being added; `unlock-check`, which times frames, runs alone after the rest), checks the changelog fragments and runs the API tests (vitest in the Workers runtime). `--no-api` skips the API tests; `node tools/verify.mjs ui rods` runs only the checks whose names contain those words. CI also fails if a check changes a tracked file.

The `boot (desktop)`, `boot (door)` and `boot (phone)` jobs run beside it: each serves the pinned release bundle with `PIN_RELEASE=1 npx wrangler dev` and runs `node tools/boot-test.mjs [--walk door | --phone]`, which plays in headless Chromium and fails on a page error, a failed session, save or realtime connection or a blank canvas. Desktop then walks into a building wall, slides along it and backs off (failing if the player tunnels in or sticks), and door walks through a doorway. On failure the screenshot, console log and `wrangler.log` are uploaded as the `boot-<view>` artifact.

The ones to know before touching their area: `prices-check` (below), `arch-check` (folder ownership), `bindings-check` (default keys never clash, rebinding survives a reload), `data-check` (the generated data against `origin/main`) and `unlock-check` (after unlock nothing is fetched, decoded or compiled, and no frame's world or interiors update does over 4 ms of work on the CPU or uploads over 1 MB, on Low, Lean, Medium and High; work is read from the main thread's CPU clock, GC aside (wall time less GC where Linux's `/proc/thread-self/schedstat` is missing), so time off the CPU is listed but never fails; each slow frame is listed with the GC, lost CPU, waits and page faults inside it and the entry points it ran; a run that fails only on frame times is repeated, the second pass under V8's sampling profiler to name the function each slow frame ran in, and a slow frame's site (it and the 30 frames either side) fails when it is over 4 ms in at least two of up to three passes or over 6 ms in any one, with every pass and each site's work in every pass printed, and a site over 4 ms that doesn't fail prints as an `unlock warning` for the watch list (docs/ARCHITECTURE.md, Review boundaries); `--report` names the worst frames and what they ran).

## Item prices

Every item that can land in the backpack needs a price in `src/economy/prices.js`: a registry entry in `REGISTRY` that derives it, or an entry in `OVERRIDES`. `node tools/prices-check.mjs` imports the registries, the cosmetics (`src/player/cosmeticdata.js`) and the shops (`src/activities/shops/shopdata.js`), and fails if anything sellable has no price, an override or species entry matches nothing, a category has no shop that buys it, or a shop names an unknown category or time modifier.

## Multiplayer

Each tab holds one WebSocket to its room's `Region` Durable Object (`src/net/relay.js` → `/api/rt` → `server/region.js`). The server decides who is in view (within 160 m, out past 200 m, at most 64, nearest first), fans out movement at 12.5 Hz and checks it against each movement mode's top speed. Clients send position 12 times a second while moving and twice a second standing still, and draw others 150 ms in the past to interpolate. Only the 8 nearest players within 220 m are drawn, and those within 45 m cast shadows. A player silent for 9 s (3 min if their tab is hidden) is dropped.

`createNet(opts)` in `src/net/net.js` returns `{ selfId, peers, send, on, update }`. `send(type, data, to?)` sends a game event to the room or one player; `on(type, cb)` receives it as `cb(data, fromId, peer)` and returns an unsubscribe function. `join`, `leave`, `profile`, `status` and `stream` are local events and can't be sent. Message types and their modules are listed in MODULES.md; the realtime contract shared with the server is `RT` in `src/net/protocol.js`.

Other rooms are their own Durable Objects: `Casino` deals every table (`/api/casino`), `Race` runs race lobbies and runs (`/api/race`) and `Presence` tracks friends online and coin-flip duels.

- **Voice** (`src/net/voice.js`) stays peer-to-peer over WebRTC, signalled through the region only between players within 60 m. It links at 40 m, drops at 48 m and fades with distance. The mic is asked for on the first press of the voice key.
- **Chat** (`src/net/chat.js`) is plain text, at most 140 characters, about one message a second with a burst of three. The server replaces a line with a slur or harassment (`harass` in `src/net/chatfilter.js`) with a generated one (`src/net/silly.js`) and records the offence. On the client, `ChatSafety` (`src/net/chatsafety.js`) masks profanity unless Unfiltered chat is on, mutes players for the session and sends reports (`POST /api/report`) with the reported player's last lines.

## Accounts and saves

A browser signs in as a guest on first load (`src/net/account.js`). The account block in Settings → Online sends a one-time email link (`server/magic.js`) that ties the guest's progress to an email or signs in to the account that has it. Progress syncs per section (`SECTIONS` in `protocol.js`) through `src/net/saves.js`; the server owns the economy keys (`server/econ.js`).

## UI kit

Every HUD and menu surface uses the kit: tokens in `src/ui/kit/tokens.css`, components in `src/ui/kit/kit.css`. [UI-SYSTEM.md](UI-SYSTEM.md) has the scales, roles and components, and `ui-kit.html` renders them. New settings go in the matching tab of the phone's Settings as a `.ui-row` in that section's `.ui-group`; sliders are `<label class="ui-row stack">` rows, and volume sliders go in the Audio group (`#opt-audio`).

## Rebuilding the map data

From the repository root:

```sh
uv run --with shapely tools/build_campus_data.py --fetch                          # data/campus.json
uv run --with shapely --with rasterio --with scipy tools/build_terrain.py         # data/terrain.bin
uv run --with shapely tools/build_lots.py --fetch                                 # data/lots.json
```

`--fetch` downloads a fresh Overpass export (`tools/query.overpassql`) to `tools/osm-export.json` (gitignored); without it the script reuses the last export. `--furniture`, `--vehicles`, `--stops` and `--vegetation` each refresh one key of an existing `campus.json`, and `--overlaps` reruns only `separate_parts`, which trims or drops building parts that share a wall line with the building around them so they don't z-fight. `node tools/overlaps.mjs` lists any coplanar walls, roofs or floors left. The script's docstring has the details.

Never hand-merge `campus.json`: regenerate it, run `node tools/data-check.mjs` and diff against main so only your keys change.

`build_terrain.py` reads the HRDEM 2 m DTM over HTTP range requests and needs `campus.json` for the coastline. It writes a 1025 × 1025 grid at 4.75 m over the map plus a 129 × 129 grid at 60.8 m out to about 3.9 km, as gzipped int16 centimetre deltas behind a JSON header. `src/world/terrain.js` loads it and exports `heightAt`, `normalAt`, `slopeAt` and `baseOf(building)`; land height is `WATER_LEVEL + elevation`.

## Testing

Don't load the full map to test or show a change (docs/CONSTITUTION.md, Testing standard). Capture the one thing you changed in isolation instead:

```sh
npx playwright install chromium          # once
node tools/capture.mjs --examples        # the examples below, into captures/ (gitignored)
node tools/capture.mjs ui=inventory model=piece:tidewater.hoodie.solid.kelp --out /tmp/shots --viewport 390x844
node tools/capture.mjs ui=onboard --viewport 1280x900 --dpr 2   # at devicePixelRatio 2
node tools/capture.mjs ui=loadgate --viewport 390x844 --ua "<an in-app browser's user agent>"
```

`tools/capture.html` mounts one target on a blank page with the kit tokens and the game's stylesheets, importing only what that target needs; `tools/capture.mjs` serves the repo, loads it in headless Chromium under software GL and writes a PNG per target in a few seconds. A capture fails when the page requests the world build, `main.js`, campus or lot data, terrain or baked world tiles (`FORBIDDEN`), or throws while mounting. The page also opens from the Static server at `/tools/capture.html?ui=inventory`.

| Target | Renders |
| --- | --- |
| `ui=inventory[&arg=key\|expired\|graded]` | The real inventory panel with a seeded backpack (fish graded Great and Excellent, a shiny, a mushroom, a Stylebox, a Compass card) and its baked tiles; `key` or `expired` adds a Brock Commons lease whose key the save cleaner backfills, open on its detail page; `graded` opens the Great coho's page |
| `ui=rods[&arg=peek\|swap\|tools\|sheet][&rod=<id>][&aboard=<m/s>][&touch=1]` | The rod card (`activities/fishing/rodcard.js`, the statline and pros and cons from `rodstats.js`) for the Predator rig or `<id>`: over the prompt as at a fish buyer's stall (`peek`, the default), under the rod quickswap with every rod (`swap`), on the rod's page in the backpack's Tools (`tools`), or every rod's card side by side (`sheet`; run touch with `--viewport 844x1150`; stats: `compiled` (0)), with `aboard` seated in a boat at that speed (`offshore.js` `rodWhy`: Equip greyed under way) |
| `ui=deepsea[&touch=1]` | The deep-sea heads-up over the real HUD markup: the location line (`ui/location.js`) at a deep-sea mark off Tower Beach and the toast `fishing.js` gives on the way in (`offshore.js` `DEEP_SEA.note`) |
| `ui=fishhud[&arg=jig\|sink\|nib\|dead]` | The fishing HUD over a bobber (`activities/fishing/fishhud.js`): the jig's water column falling through the green (`jig`), sinking toward a snag (`sink`), a nibble on it (`nib`), or the dead-line chip (`dead`) |
| `ui=fishstreak[&arg=<rod>:<sk>[>...]][&hand=<n>][&tip=1][&bg=sky\|water][&touch=1]` | The fishing catch-streak number and its caption in the corner stack: each step repaints it as rod `<rod>` (`starter` for the starter rod) at server streak `<sk>`, e.g. `glass:8>glass:0` (a reset, hidden), `glass:8>surf:8` (a swap) or `glass:4>dredge:4` (no chip); hidden at 0, gold on the Glass Rod from 3; `hand` adds a spoon's hot hand over the bobber, `tip` the first-use tip (only while it shows), `bg` a bright sky or lake behind it |
| `ui=fabledhud[&arg=hooked\|sounding\|fray\|coils\|ink\|bite\|pinch\|veiled\|breach\|final\|run][&tip=0][&touch=1]` | A Fabled fight's reel over the bobber, no creature in frame (`activities/fishing/fishhud.js` `paintReel`): each stage, each Fabled's signature stage (`veiled` before it is named), the line fraying and a final-stage run, each with its cue and the hint under it; `hooked` adds the first-fight tip. Reports each part's box |
| `ui=findcard[&arg=common\|rare\|top\|toxic\|graded]` | The found nudge (`ui/kit/findcard.js`) as fishing's catch card (`activities/fishing/catchfind.js`) over foraging's find card (`activities/foraging/fungifind.js`): a coho and an oyster mushroom, a chinook and a first-find chanterelle (`rare`, the default), a shiny sturgeon and the Thunderbird's Nest, or a lost line and a toxic fly agaric, or (`graded`) a chinook once the server grades it Great, with its graded price and the first-graded-catch tip |
| `ui=fieldguide[&arg=<spot>[@<page>\|@last][!hud]]` | The field guide on a fishing spot's sign (`activities/fishing/signboard.js`) opened, closed and reopened at a spot (`fishzones.js` id, default `spanish`), at a spread, with the HUD hidden (`!hud`); `window.guide` reports each step's page text and sketches and any throw |
| `ui=notebook[&arg=new\|full\|legacy[@<page>\|@event\|@last][!hud]]` | The notebook (`ui/notebook/notebook.js`) opened, closed and reopened on a new save, one with most fish caught (no Fabled) or a v1 handbook, at a page (`@event`: the sky-event fish); `window.notebook` reports each step's page text and sketches |
| `fungi=<left\|right\|gap\|harvest\|touch>` | Mushroom targeting (`activities/foraging/fungitarget.js`) among two clusters side by side and one at the player's heels: the faced pick's choice outlined alone, aiming left, turning right, aiming at the gap (held), after harvesting the chanterelle, and walking straight ahead with no aim; fails if any of it compiles a program after the warm-up |
| `npcrim=<lie[@deg]\|sit\|stand>` | One cast NPC (`npc/cast.js`) picked for talk by `Cast.nearest` and rimmed by `render/highlight.js` from the pose-aware `bodyAxis`: Ray lying on his towel at a heading in degrees, a seated or a standing control, the player beside the body; fails if the NPC isn't selected or the rim compiles a program after the warm-up; stats: `selected`, the rim's centre, axis and length, `compiled` (0) |
| `ui=display[&arg=<tier>\|advanced]` | Settings, Display with the preset switched from the boot tier (High) to Medium or `<tier>`, showing the Applies on reload row; `advanced` also opens Advanced with its On reload tags |
| `ui=controls[&arg=<sens>][&touch=1]` | Settings, Controls: the Camera group (Look sensitivity, or Touch sensitivity on touch, and Invert Y) over the key bindings; `<sens>` sets the sensitivity and turns Invert Y on |
| `ui=loader[&arg=<stage>]` | The title loader (`ui/loader.js`) over the clock tower shot, with every boot stage before `<stage>` (default `world`) done: its line, time left and bar |
| `ui=loadgate[&arg=inapp\|lowmem\|hold]` | The first-load shell's screens over the Clock Tower backdrop: the in-app browser's way out for the `--ua` user agent (fails when it isn't an in-app browser), the low-memory note while a load retries on the memory floor, or the note waiting on Keep trying |
| `ui=onboard[&arg=clock\|chan\|fountain\|wait]` | The loader phone's first onboarding step over that title shot's wallpaper (`wait`: Play pressed in the onboarding while the warm-up still runs, its button's Starting… over the loader's bar); pair with `--dpr 2` to check it at retina density |
| `ui=apps[&arg=home\|posters]` | The phone home grid with every app tile, or the Posters app (stock, 4 of 4 up, three drafts) |
| `ui=decor[&arg=home\|away\|item\|new]` | The Decor app on a Brock Commons lease (five pieces out, a bookshelf packed): in the room, away from it (Go home), the beanbag's page with its fit checked, or in the room with nothing owned |
| `ui=decorbar[&arg=buy]` | The decorating dock: the decor box's tray (your packed pieces, then the shop) over the bar, with one of your pieces in hand, or (`buy`) a piece you don't own yet: Buy and its price |
| `unit=<id>[@view]&decor=<piece>[,bad][&hold=1]` | A residence room with a rug, plant and poster out and that piece's ghost where it fits (`bad`: where it is blocked, red), then put down unless `hold`; fails if the ghost or the rebuilt decor compiles a program the warm-up missed |
| `unit=<id>&hour=<h>[&lights=0][&lamp=on\|off][&quality=<tier>]` | A residence room at that game hour (window light and glass from the clock, under a stand-in sky), the ceiling light off with `lights=0`, a floor lamp placed, moved and lit or not, with the game's light pool in the scene from the warm-up; draws the lamp's placing, its move and every switch and lamp combination, and fails on any program compiled in any of them (`phases`) |
| `unit=<id>[@view]&sit=<chair:<n>\|sofa:<n>:<m>\|bed>` | A residence room with the player sat on one of its seats (`activities/residences/seating.js`) or resting on the bed, posed as `Seats.hold` poses them |
<<<<<<< HEAD
| `unit=<id>[@view]&acts=<preset\|JSON acts>` | A residence room after running economy acts on a bought home there (`ARRANGE` presets in `tools/capture.js`; `brock`: a stock chair put away for a gaming chair, a stack of two fridges and a desk lamp, a raised LED strip and a scaled plant), drawn as `units.js` furnishes it, with each act's answer |
=======
>>>>>>> origin/main
| `home=door` | Your own residence entrance as it stands until you first walk in (outlined, under its column of light) on a stand-in wall, with the minimap and the Map app showing your door's house marker; fails if the glowing door compiles a program the warm-up missed |
| `home=channel\|arrive\|bar` | The home key's recall: the player 5 s into the channel lifting in its column of light beside a peer starting one (`channel`), or both coming down (`arrive`), failing on any program the warm-up missed and reporting Brock Commons' room built a slice a frame as during the channel (frames, longest frame and slice); `bar` is the top bar's house button ready and cooling down with the channel's countdown pill |
| `lights=<kind\|bike>[@night][&on=0\|1][&touch=1]` | Vehicle lights (`player/vehiclelights.js`, drawn by `player/flashlight.js`) on one vehicle kind from `world/vehicles.js` or the bike on a stand-in road, by day or at night, front and back side by side: automatic unless `on` is given, after drawing every switch state (automatic by day, toggled on, a new ride at night, toggled off), failing if any compiles a program after the first frame; `touch=1` lays the touch HUD with its Lights button over it (shoot with `--viewport 844x390`); stats: `compiled` (0), `lit`, `mode` and the lamps |
| `fight=puff[&season=snow\|leaf\|balloon\|petal]` | The ball fight's knockout puff going up from a knocked-out peer on a stand-in pitch, failing if it compiles a program after the warm-up draw; stats: `compiled` (0) and the particles drawn |
| `charter=<deck\|stern>` | A charter boat (`world/charters.js`) at its Spanish Banks anchorage on a stand-in sea: the player in the cockpit and a remote walker placed from a deck-local movement state through `player/aboard.js` (`deck`), or a swimmer at the ladder and a walker on the swim platform (`stern`), failing if the hull or a walker on it compiles a program; stats: each walker's feet above the floor under them (0), whether the remote walker is inside the rails, `compiled` (0) |
| `fish=events` | The sky-event fish (`activities/fishing/eventfish.js`) on the catch view, each plain over its shiny finish, after the fishing materials are drawn on stock catches as the warm-up does, failing if one compiles a program; stats: `compiled` (0), the fish and the shapes built |
| `fish=line[&arg=<rod>,...[@<m>,...]][&rtt=<frames>]` | The fishing line across a cast's landing (`activities/fishing/fishing.js` placeBobber and drawLine on a stand-in rig): a side view per rod (default starter, surf, jig, redline, predator, glass) and distance (default 8, 25, 50 m), 6 frames before the landing to 12 after at 60 fps, the server's line arriving `rtt` frames (4) after it; stats: each cast's largest frame-to-frame jump (m) of the line's middle from the landing on, and `compiled` (0). Run with `--viewport 3920x2300` |
| `ui=phone[&arg=me\|edit\|other\|friend\|flip\|friends\|home\|messages]` | The real phone open on Nearby with stand-in players (a busy room), or on your profile (`me`), its editor (`edit`), a stranger's (`other`), a friend's (`friend`), a friend's scrolled to the coin flip with a stake filled in as `/flip` opens it (`flip`), Friends or the home screen; a profile arg ending `.stats` (`me.stats`) scrolls to its Stats; `messages` opens the Messages app on a 40-message thread |
| `ui=chatcmds[&arg=name\|pick][&touch=1]` | Chat open with the command list after `/`, the names `/pay lu` offers (`name`), or the pick list an ambiguous name raises (`pick`) |
| `ui=phonehome&arg=<new\|resident\|staff>[.<view>][&touch=1]` | The phone wired as `main.js` wires it (`tools/capture-phonehome.js`) for a fresh account, a returning resident (residence, a poster bought, Progress, a friend request, a party invite, a transfer waiting) or a moderator: the home screen, or `people`, `friends`, `near`, `party`, `settings`, `about`, `mod`, `me`, `transcript`, `camera`, `photos` or `bank`; `tools/phonehome-test.mjs` drives the same page |
| `ui=bank[&touch=1]` | The Bank's send form as `/pay` opens it, friend, amount and memo filled in |
| `ui=fightmap[&arg=<season 0-3>]` | The minimap and the Map app canvas around the Spanish Trail ball fight zone before joining, tinted for the season (default fall), on plain land |
| `ui=feedback[&arg=bug\|idea\|other\|kudos][&touch=1]` | The feedback dialog, optionally with a kind picked, on desktop or touch |
| `ui=chat[&arg=closed\|noparty\|nearby\|long][&touch=1]` | The chat's channel tabs with stand-in Global, Party and Nearby lines: open on Global (the default) with a news line, a ball fight call, unread counts and the first-time tip, closed with the unread chips, on Party out of a party, on Nearby, or open on Nearby after 40 more lines (`long`, what `tools/chatscroll-test.mjs` scrolls) |
| `ui=chatmix[&arg=staff][&touch=1]` | Every chat channel in one log, then Dev, Mod and Helper lines beside plain ones on Global, Nearby, Party and DM, a staff mention line and a wrapped staff line (`arg=staff`: you are a Dev); `tools/chipline-test.mjs` checks that each name line leads with one chip (a staff badge in place of the level) and that chips keep the line's padding |
| `ui=sysmix[&arg=more][&bg=water\|night][&touch=1]` | System and feed lines with no backing between player, mention, Party and DM lines, with the log closed, over a bright sky (default), the lake or night: a busy room feed, or (`more`) every other coloured run and the lines that keep a backing; `tools/contrast-audit.mjs --fail chat-log` holds them to AA in CI |
| `ui=profile&arg=<staff\|staffbare\|player>[&touch=1]` | A stranger's profile card head: a Dev with a program, standing and level, a Dev with no campus identity, or a player; the staff and level chips share the identity row |
| `ui=kick` | The staff kick screen: a Presence socket on a stand-in WebSocket, `window.kickTest.drop(4004)` closes it as a kick does (`tools/kick-test.mjs`) |
| `ui=mod[&arg=log]` | The Mod app as a mod against stand-in admin routes: the Players tab after a search, its first row tracked, or the Log tab with locate, kick and mute rows |
| `ui=chatjoin[&touch=1]` | Roster news in the chat log: a first-time join named in its own line beside the plain joins, a burst of four first-timers coalesced into one line, and a join beside a leave from an older server, which shows no line |
| `ui=report[&arg=menu][&touch=1]` | The report reason picker with a reason picked, in its dialog (Profile, Messages) or inside the chat-name menu, on desktop or touch |
| `ui=fighthud` | The ball fight HUD over a fighter, full, low (a pip just lost, charges reloading, a KO) and regenerating: the charges' arc under the crosshair, your pips at the bottom, the fighter's pip stack on their left |
| `ui=touch[&arg=fight\|gear\|foot\|bounds]` | The touch layout over the real HUD markup: in a ball fight (default: throw, swing, jump, leave), holding club gear, on foot, or on foot with the out-of-bounds count at 3 s (`bounds`); shoot with `--viewport 844x390` |
| `ui=fightround[&arg=podium\|hud\|announce\|positions][&season=snow\|leaf\|balloon\|petal]` | A ball fight round's end at Thunderbird Stadium: the podium in that season's skin with the top 3 cheering, names and KOs over their heads, your pay and the next round's count in the letterbox; `hud` is the round strip, the countdown, the solo line and the board; `announce` is the solo line with Announce in Global as the bottom-centre prompt; `positions` is the countdown with throws held (dim crosshair) beside Buchanan's first 8 start spots facing the middle |
| `ui=charge` | The charge ring around the crosshair at a few fills (with a mark, on the mark, full, the gold flash) and the ball fight's out-of-zone countdown |
| `ui=notes[&arg=hud\|phone\|tray\|stale\|who\|whotray\|fixed\|fixedtray][&touch=1]` | Actionable notifications with stand-in friends, party, call and flip: a party invite on the HUD toast holding the interact key (`hud`), a friend request on the phone's banner (`phone`), the tray with every kind and an ended call (`tray`), the toast after accepting a withdrawn request (`stale`), or the identity question on the HUD toast (`who`) and in the tray (`whotray`), or the fixed-feedback notice on the HUD toast (`fixed`) and two in the tray (`fixedtray`) |
| `ui=derby[&arg=soon\|live\|over\|tip\|note\|hud][&touch=1]` | The Fish Derby app against stand-in events routes: 2 d out, live (your rows marked, one below the top 3), over; `tip` adds the first-open nudge, `note` and `hud` show the login notice on the phone's banner or the HUD toast. `ui=inventory&arg=award\|badge` and `ui=phone&arg=me.award\|edit.award` add a derby trophy and badge; `model=prop:derby` is a poster stand and a sign post's countdown placard |
| `ui=news[&arg=issue\|midweek\|past\|live\|note\|hud][&touch=1]` | The Newsletter app against stand-in newsletter routes: issue No. 12 (ties, the anonymous loss, new fish records, race bests), the midweek tally, the past list, the Live tab, or the publish notice on the phone's banner (`note`) or the HUD toast (`hud`) |
| `ui=guide[&arg=<topic>][&seen=<id,...>][&chapter=<n>]` | The Tips guidebook in the phone, on one topic (e.g. `chatcmds`) or the index; `seen` marks those tips shown (unlocking locked topics), `chapter` opens that chapter of the index |
| `ui=hudbtns` | The desktop HUD buttons from `index.html` with their live key chips |
| `ui=terms[&bg=sky\|water][&touch=1]` | Game terms in copy: the real tips naming grades, tiers and mechanics in the corner stack, a toast and a paper card, over a bright sky or a lake |
| `ui=tips[&arg=paper\|phone\|hud\|hwaccel\|bounds][&touch=1]` | A first-time guided tip on each host surface: the inventory's paper (the real locks tip, with the locked fish's page open on a narrow screen), the phone screen, or the bare nudge and a toast over a sky (`bounds` shows the map edge tip there); `hwaccel` is the passive toast a software-rendered browser gets |
| `ui=bounds[&arg=4\|3\|2\|1][&touch=1]` | The out-of-bounds count (`ui/boundshud.js`, the kit's `.ui-count`) over a sky with its edge vignette at that many seconds left (default 3). |
| `ui=venue[&arg=bluechip\|dabao\|dance\|spin\|choir]` | A venue's HUD mid-run in the club HUD: a lunch-rush counter shift with half an order made, or a rhythm venue's lanes mid-routine (shoot with `--viewport 420x300`) |
| `ui=racegrid[&arg=<course>]` | A course's starting grid from data alone, top-down for 1, 2, 6 and 12 entrants (Grand Loop by default) |
| `model=piece:<id>[@<variant>]` | A garment from `PIECE` (`player/cosmeticdata.js`), framed as its tile |
| `model=item:<kind>:<id>[*]` | A backpack item as its tile model (`*` for shiny), e.g. `item:catch:coho`, `item:fungi:oyster` |
| `model=rod:<id>\|starter` | A rod (`activities/fishing/roddata.js`) lying flat with its lure at six times size, e.g. `rod:deep` |
| `sky=jet[@zoom\|@night]`, `sky=heli`, `sky=seaplane[@land]`, `sky=sweep[&quality=<tier>]` | Aircraft (`world/aircraft.js`) at a moment of the shared schedule over a stand-in sea and sky: a jet and its contrail from the ground (`@zoom` through a 1.5° lens), a helicopter on the Helijet route, a floatplane's takeoff run or landing (`@land`) with its wake; `sweep` times `update` over two hours of the schedule and reports its cost, the draws and triangles added and anything compiled or uploaded after the warm-up draw |
| `sky=meteors`, `sky=aurora`, `sky=bioglow[@off]`, `sky=snowfall`, `sky=lightning`, `sky=events[&quality=<tier>]` | A rare sky event (`render/skyevents.js`) forced on and drawn with the real sky dome over the real ocean material on a stand-in shore: shooting stars, the aurora over the North Shore, glowing surf (`@off` without it), a cold-front snowfall, a lightning strike at its peak; `events` forces them all with a thunderstorm and times `SkyEvents.update` over two hours of the clock, the draw with the events on and off, and anything compiled or uploaded after the first draw |
| `ui=chatsky` | The Global lines for the rare sky events starting |
| `model=prop:ubcsign` | A world prop's builder run against a stand-in world context, re-centred in an empty scene |
| `model=prop:newsboard` | The newsletter's bulletin board with the stand-in midweek tally pinned to it |
| `model=prop:signs[&quality=<tier>\|&lean=1]` | Storefront fascia signs from the real sign atlas at the tier's `art` scale |
| `model=prop:rocks[&lean=1]` | Garden and shore rock and shrub prototypes merged as their builders merge them; `lean=1` shows the lean floor's lower-poly ones |
| `interior=<place>@plan:<level>[,<cut>]\|iso:<level>[,<cut>]\|zoom:<level>,<s>,<t>[,<span>]\|eye:<s>,<t>,<level>,<yaw>[,<pitch>[,<eye>]]\|ext:<s>,<t>,<y>,<yaw>[,<pitch>]` | A place layout (`PLACES` in `tools/capture.js`: `allard`, `beaty`, `bookstore`, `buchanan`, `chan`, `ikb`, `life`, `nest`, `rosegarden`) built against a stand-in entry copied from campus data, with its indoor shops: a plan cut under the next floor (or at `<cut>` m over the level) with room labels, the same cut at an angle, the plan cut unlabelled round (s, t), `<span>` m either side (8 by default), a camera 1.6 m (or `<eye>` m) over a floor, or (a place with an `outside`) a camera y m over the door level outside, with its landmark on flat ground and the interior's glass standing in for the shell. `&venues=1` binds the venues (`activities/venues/`) to the layout's `venue` spots as an open interior does and runs them for ten seconds, so their cast stands on its marks; `&shell=<rise>` adds a stand-in shell open at the doors (each on its own level) and cuts, flat ground `<rise>` m under the door level and the doors' frames and stoops down to that ground, for the approach; `&colliders=1` shows the layout's colliders as see-through red boxes. `ikb`'s outside is its heritage core (`landmarks/ikb.js`) with the landmark's granite blocks as plain prisms, holed at the doors as an open interior holes them |
| `fp=<shot>[@dressed]` | Your own avatar in an empty scene through the first-person `CameraRig` eye, hide mask and near plane: `ahead`, `down`, `sprint`, `sprintdown`, `ride`, `rideside`, `sit`, `swim`, `shadow` (`@dressed`: high collar, scarf, wide hat, backpack); `backflip`, `tumble`, `roll`, `jump`, `throw` (four ball fight throws 0.2 s apart; `throwside` is the same run seen from outside, as other players see it) step a scripted move through the whole `CameraRig.update` and draw a strip of frames, and the run logs the camera's angular velocity and eye speed (max, p95) |

Models render through the dressing room's studio lights and framing (`render/dressroom.js`) on a neutral backdrop; `--size` sets the shot's pixels (512 by default). A new target is an entry in `UI`, `MODEL`, `PROPS` or `PLACES` in `tools/capture.js`: it may seed `localStorage` and import modules, but never the world.

`node tools/contrast-audit.mjs [target ...] [--all] [--md file]` mounts every `ui=` target but `racegrid` on desktop (1280 × 800) and phone (390 × 844, `touch=1`) and lists each text element under WCAG AA: 4.5:1, or 3:1 for large text (24 px, or 18.66 px bold). It shoots the page twice, once with every glyph transparent, and measures each text colour against the pixels under its glyphs, so gradients, glows, halos and text shadows count; text over an image or canvas, disabled controls and covered text are skipped. It takes about 70 s and needs Chromium, so it is a manual check, not part of verify: run it after changing colours or a surface's tokens. `--fail <text>` exits 1 when an element whose path contains the text is under its minimum; CI's chat job runs it with `--fail chat-log` on the six `ui=sysmix` captures.

## Deploying

Every push to `main` deploys through Cloudflare Workers Builds, and every PR branch gets a preview (removed by `.github/workflows/preview-cleanup.yml`). `wrangler.jsonc` serves the repo root as static assets (`.assetsignore` leaves out tools, server code, `node_modules` and the README) and runs the Worker only for `/api/*`, so the game still loads when the API is down. Its build command runs, in order:

1. `tools/stamp-version.mjs` writes `version.json`, which clients poll to notice a new build.
2. `tools/bake-world.mjs` splits the campus data into 512 m tiles under `data/world/`, the only form of the map data the client loads.
3. `tools/bake-terrain.mjs` stores which terrain mesh triangles split at each preset's `terrainError` under `data/world/split/`, so boot skips that pass (the game computes it when a file is missing or stale).
4. `tools/bake-map.mjs` bakes the map tile pyramid.
5. `tools/pin-release.mjs` copies everything `index.html` loads into `r/<sha>/` and points the page there, so a deploy never mixes modules from two builds. It then bundles `src/` with esbuild and copies the bundle, three.js and `data/` (but not the source JSON the tiles are cut from) to content-hashed names under `h/`, so a deploy only re-downloads what changed. Module workers (`src/core/bootworker.js`) are bundled on their own the same way. It does nothing locally unless `PIN_RELEASE=1`; ARCHITECTURE.md has the recovery rules.

The thumbnail sheets under `data/thumbs/` (Parcels, the inventory's clothing and item tiles at 128 px and 288 px, a new player's first Look closet page, and the Decor app's furniture at 128 px and 288 px) are not baked here (Workers Builds has no browser to draw them): `node tools/bake-thumbs.mjs` draws them in headless Chromium and they are committed, so step 4 hashes them with the rest of `data/`. A sheet goes stale when the catalog or the drawing code changes (`tools/thumbsets.mjs`); the bake redraws only stale sheets (a garment or render change redraws all 35 clothing sheets at both sizes, about 40 min on software GL).

`npx wrangler deploy --dry-run` checks the config. Schema changes go in a new numbered file in `server/migrations/`, applied to production with `npm run db:migrate:remote` before the code that needs it deploys.
