# Changelog

All notable changes to UBC Simulator are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The project has no versions or tags yet, so entries are grouped by the date they landed on `main`.

Every pull request adds a line under **Unreleased**, in the matching Added / Changed / Fixed subheading.

## Unreleased

### Added

<<<<<<< HEAD
- The Southwest beaches and the Fraser foreshore look like the real shore: the treed North Arm jetty with its green light offshore, driftwood lean-tos and casting boulders at Gay Beach, and log booms, pilings, sedge and cattail marsh and a boat launch on the North Arm. Each has a fish buyer by the water: Jetty Catch and Booming Grounds.

=======
- Horse racing at the Wreck Beach night market: a sand oval with eight horses, a race every two minutes on the server's clock that everyone nearby watches, a tote booth for win, place and show bets at fixed odds set by form (roulette's house edge), an infield odds board and regulars who bet and cheer.
>>>>>>> origin/main
- A game clock: a day is 20 real minutes, a season is 8 days, and the weather is a seeded schedule drawn from each season's odds, with thunderstorms, fog banks, heat waves, cold snaps and snowstorms.

- Press E on a nearby player to open their profile on your phone (it never stops them): add them, message them, or challenge a friend to a coin flip for any wager both wallets cover. The server holds both stakes, flips, and pays the winner double with no house cut; a coin tosses between you, and wins over $20 show in the room's chat.
- Camera mode flies a drone: movement keys (or the left thumb) fly it, jump and crouch lift and drop it, sprint speeds it up, with its own zoom and roll. It stays within 32 m of your body, slows near the edge and can't pass through buildings or terrain, while your avatar stands still and can hold a pose (Idle, Walk, Run, Hero, Wave) that other players see.
- Livelier coast beaches: driftwood logs you can sit on, rocks, kelp and shells on the tideline and dune grass swaying in the wind; the wet sand and swash follow the tide, the surf is calm in fog and rough in rain, footprints fade in the sand and wet sand sounds different. Wreck Beach adds towels, umbrellas, a volleyball net, stair treads on Trail 6, a fire that burns at night with embers, logs to sit on by the fire, and South End Catch, a fish buyer by the fishing spot.
- Thunderbird Stadium has its own look: a curved grandstand in UBC blue with THUNDERBIRDS in gold seats, a cantilevered roof on steel masts with a lit name fascia, and a marked Canadian football field with blue and gold end zones and goalposts. The stands are walkable.
- Study mode from the phone's Study app: pick 25 or 50 minutes and your character sits cross-legged with a laptop or book (other players see it) while a countdown runs. Everything else is locked until it ends, reloading included. Finishing earns a random $150 Stylebox (75%) or $500 Reserve Stylebox (25%), up to 4 rewarded sessions a day; the server times each session and needs a heartbeat at least every 3 minutes.
- Seven faculty legendaries, one per box theme: Red Jacket (Engineering, Thunderbird), Forester (Forestry, Understory), Agronomist (Land and Food Systems, Harvest), Lab Coat (Science, Kitchen), Arts Major (Arts, Curio), Kin Major (Kinesiology, Tideline) and Oceanographer (EOAS, Tidewater).
- Frenzy starts are announced in chat with the fish, its rarity and the beach (for example "Epic frenzy: Chinook salmon off Wreck Beach"), under the Catch, win and tag alerts setting.
- Fishing frenzies: two to four an hour (at most two at once), a school of one Uncommon to Epic fish leaps offshore for 2–15 minutes, marked on the map and minimap. A cast into it bites in under 2 s and always hooks that fish. Same schedule for every player, checked by the server.
- Single fish now breach near the shore and in the ponds. A cast where one jumped within 10 s has a better chance at that fish.
- Blackjack is a shared table dealt by the server: up to four players per table (more tables open at the booth when it is full), a 4-deck shoe dealt in order and reshuffled at 75% (card counting works), a 10 s betting window, then turns in seat order with a 15 s timer. Everyone at the booth sees every hand; the dealer's hole card stays hidden until the dealer plays. A player who leaves mid-hand stands and is still paid.
- Every fishing spot has hidden good conditions when rarer fish bite more often. They follow the server's clock, not the time setting.
- Zoomed-in views fade out paint splats and other players (keeping the ones at your casino table), and each casino table eases to its own fixed field of view that frames the whole table.
- Texas Hold'em is dealt by the server: it holds the deck and decides every pot, so no player's game can misreport a winner. Your hole cards are held up in front of you and other players see only their backs until a showdown flips them onto the felt, and the table view is framed higher so the board reads. Buy-ins and cash-outs go straight between your wallet and your stack, a dropped player folds on their turn and is cashed out after the hand, and the house bots and house float are gone.
- Roulette and chuck-a-luck are shared tables dealt by the server: a round every 30 s by the clock, everyone at or watching the table sees the same spin or roll and the other players' chips, and your wallet changes when the ball or dice land rather than before.
- Casino table hotkeys: 1–8 pick chips, and every table button shows its key (Space deals, spins, sits, checks or calls; C clears; R rebets; H hit; V stand; B double; X split; F fold; G raise; U all-in). They are rebindable in Settings, win over the keys they share while you sit at a table, and are off on touch.
- The casino tables light themselves at night: the roulette wheel, felt, chips, cards and dice glow softly after dusk instead of going dark.
- Player portraits (head and shoulders in their look) beside names in Near me, Friends, Messages and the call screen, and yours beside your friend code. Near me now lists everyone in your room: Friends, Nearby and Everyone else, with rough distances for players out of view.
- Joins and leaves across your whole room show as dimmed chat lines, one per burst ("Sam and 9 others joined") with friends highlighted and reconnects within 30 s kept quiet (Settings → Multiplayer → Join and leave alerts). A toast pops up only when a friend joins.
- Chat lines for the room when someone lands an Uncommon or better fish (name in its rarity colour, shiny marked), wins over $20 at Roulette, Dice, Blackjack or Poker, or tags another player in paintball. They come from the server, so they can't be faked, and are rate-limited per player (Settings → Multiplayer → Catch, win and tag alerts).
- A UBC Bookstore cart outside the Bookstore sells the Thunderbird boxes while interiors are off. Shop price tags and chalkboards show each box's parcel icon.
- Shopkeepers sell from their counters: parcels by tier with price tags you look at and press E to buy, a till that rings and prints a receipt, and the parcel handed into your arms. A We-buy tray takes your best item (or sell from the backpack, which now shows each price), and its tag drops as the shop gets glutted. An A-frame chalkboard by each stall shows box prices, what the shop buys, its time-of-day rate and "Too many today", readable from the path. Players nearby see handovers, the till and sold items. The shop panel is gone.
- An empty boat left more than 30 m from its mooring for a minute returns there, for everyone nearby.
- Boats: rowboats and motorboats at Spanish Banks, the Fraser foreshore and Wreck Beach, with piers at the first two. They float and bob, the motorboat climbs onto a plane and leaves a wake, they run aground in the shallows, and they carry passengers. Board from a pier, the beach or the water, and swim up to a pier to climb out.
- Wallet under the minimap: the balance the server has confirmed, counting up or down with a +/− delta when it changes, and shown compactly once it is large ($123.4K, $1.25M). A sewing kit button with its K key sits in the top-right HUD row and works on touch.
- Look app redesign: a character stage you drag to turn, with Idle, Walk, Run, Sit, Hero and Wave poses and Day, Night, Studio and Golden light plus a light angle. Every piece, outfit and picker option has a rendered thumbnail with its colourway, pattern and wear, a rarity edge and a wear chip, loaded as you scroll. The Closet filters by slot, rarity and box, sorts, and can show the whole catalog to preview unowned pieces on the stage. Sewing kit try-on opens the same stage and holds the reveal until you keep the piece or put it back.
- Casino chips from $1 to $10K ($1, $5, $25, $100, $500, $1K, $5K, $10K) in classic colours with edge spots and value faces. Every table has the same compact tray, bet stacks on the felt break into those denominations, and blackjack bets and poker buy-ins are built by tapping chips.
- First-person body: the camera rides your avatar's head, so it follows the body's lean and sway while climbing, mantling, swimming, riding and tumbling (horizon kept level through spins), and you see your arms, hands, legs and outfit when you look down, with the head hidden from your own view only. Camera shake (Settings → Graphics, with a strength slider) adds head bob, a landing nod and light shake at high speed and on hard impacts; it is gentle by default and off when the system asks for reduced motion.
- Cosmetic pieces on the body: all 44 garments with their trims and the legendary outfits, a wear shader (patterns, fading, scuffs, frayed hems, reflective, glow, iridescent and Prismatic effects), and a Closet in the Look app to wear and take off pieces. Other players see the wear and seed your closet holds.
- Sewing kit reveals show the real garment with its wear and pattern seed, for you and players nearby. E tries the piece on and E again keeps it, worn the same way the Closet wears it.
- Sewing kit in the world: K takes out the kit with your boxes and cloth spools. Opening a box unwraps the parcel in your hands, spins a roll that lands on the server's piece and raises it with a nameplate and effects and sounds that grow with rarity, up to a 60 m beam for Legendaries. Patchwork lays 20 cloth in a ring around you for a stitch at the shown odds. Players nearby see the same roll, and Epic and up post in chat. Shopkeepers sell their boxes in their panel and the Bookstore at its till, and any shopkeeper buys cloth from the kit. The backpack moves off K (I stays).
- `node tools/fishodds-check.mjs` rolls 200k seeded casts per fishing spot and cast type and checks the treasure, junk and tier rates.
- Cosmetics economy (server): a catalog of 1,785 clothing pieces in six rarity bands across seven themed boxes (one per shopkeeper plus the Bookstore), with wear and chromatic legendaries. Buying, opening, duplicates turning into cloth, cloth sales and 20-cloth patchwork trade-ups are `/api/econ` acts the server rolls, and the closet is a server-owned save section.
- Phone calls: Call an online friend from the Friends app, wherever they are. They hear a ring and can accept or decline, and the call plays like a phone at your ear with mute and end on the call screen and the name and timer at the top of the HUD. Your mic stays open on the call, so players near you hear your side of it through proximity voice.

- Friends on the phone: Tab opens a Near me app listing players around you by distance with Add and Message, the Friends app holds requests, your friend code, add-by-code, each friend's status and Remove/Block, and a Messages app keeps 1:1 conversations with unread dots and quiet notifications. Online friends' names show in green anywhere in the world with their distance; Track gives a friend an edge-of-screen arrow and Map pings them on the map. The Tab players list and its star pins are gone.
- Friends and messages (server): every account gets a short friend code; `/api/friends` sends, accepts, declines, cancels and removes friend requests and blocks players, `/api/messages` stores 1:1 messages with unread counts, a length cap, rate limits and a cap on messages to non-friends, and a Presence Durable Object (`/api/presence`) tells friends where each other are in any region at about 1 Hz, delivers messages live and relays call signals between friends. Region hellos now carry the player's friend code.
- Bus stops: every real bus stop on campus (from OSM) is a fast-travel point. Walk past a stop to add it, press E at any stop for a TransLink-style route board of the stops you have found, and ride there (free with the U-Pass). The Map app shows found and unfound stops, and a waypoint dropped near one snaps to it. `build_campus_data.py --stops` rebuilds the stop list.
- Body rotation in the air: the body leans and pitches with the web-sling swing, keeps its spin after you let go (fast releases flip on their own), lines up with the fall into a dive, nosedive or spread skydive, and always rights itself before landing (a bad angle turns into a roll or a short stumble). Hold crouch in the air to tuck and spin faster, with the movement keys steering the spin; the flip/roll action and double-jump flips use the same physics, and other players see the rotation.
- Ride along with other players: walk up to a car, bus or motorcycle someone is driving (or a parked one) and press U to take a free seat. The driver's client settles seat claims (in a parked vehicle the first claim wins, then the lower player id), and passengers sit in the vehicle on every screen and follow it smoothly in third person and the cockpit view.
- Lyme e-scooters: green stand-up scooters in racks at UBC's 17 real shared-micromobility docks. A ride costs $1.00 from your meal plan to unlock, tops out at about 23 km/h, and getting off next to any rack docks the scooter.
- Motorcycles: rideable bikes that lean into turns, with a pillion seat, a first-person dash and their own engine note, parked in rows at the Walter Gage Road motorcycle shed and beside six parkades. Top speed sits between a sedan and the coupe, with quicker acceleration than any car.
- Outfits: the phone's Look app opens on a wardrobe of outfits (Tracksuit, Varsity, Rain shell) that other players see, plus two earned in fun mode: Web Slinger for 2 minutes of airtime and Bolt for 300 km/h. Unlocks and their records save to your account. Ponytail and buzz-cut hair join the styles.
- Realtime regions (server): `/api/rt` upgrades to a WebSocket on a per-region Durable Object that relays binary movement at 12.5 Hz to the 64 nearest players within 160 m, sends chat region-wide and other events by proximity, and passes voice signalling only between players within 60 m; `/api/rt/ice` serves ICE servers (STUN until TURN secrets are set). `node tools/rt-load.mjs` load-tests a region.
- Cloud saves: your meal plan, backpack, fish and fungi logs, notebook, stats and bests, farm plots, shop prices, held item and waypoints now live on your account and follow you to every device. Changes sync every few seconds, conflicts between devices merge per system, offline play syncs when you reconnect, and the server caps how fast the wallet can grow. Phone Settings (Online) shows your account and when it last synced.
- Speed effects: speed lines, a wider field of view and a light edge blur with colour fringing build with speed, scaled to walking, the bike, each car and fun-mode extremes. They replace the old fisheye warp, and phone Settings → Display → Speed effects sets them to Full, Low or Off.
- Save your progress: the phone's Settings (Online) takes an email and sends a one-time sign-in link; opening it attaches the email to your account, and the same link on another device signs into the same account with your name and look.
- Guest accounts: a Worker API (`server/`, `/api/*`) with D1 gives every browser a guest account on its first visit, keeps your name and look on it, and uploads your local progress once to a versioned server save. The game keeps working offline or without the API. `npm test` runs the API tests.
- The full map is now the phone's Map app: M (or the minimap on touch) pulls the phone out straight to a full-screen map with pan, zoom buttons, locate, waypoints and the OSM credit in its corner; M again puts it away, and the first open shows a one-time waypoint tip.
- Minimal base HUD: the title, clock and weather, online and meal-plan chips are gone; the screen keeps a translucent phone and journal button, the location and the minimap. The phone home screen has a weather widget, a meal-plan balance widget and the online count in its status bar, joins, leaves and meal-plan earnings arrive as quiet phone notifications (a buzz and dot on the phone button), N opens the phone home and Esc opens it straight to Settings. Map credits show at startup and fade after 5 s or your first input, and stay in the new About app (data credits, third-party notices, disclaimer) and on the map. The start screen loses its title overlay and gradient, and settings and onboarding copy is trimmed.
- First-time tips: the first time you meet fishing, a casino table, paintball, the phone, the notebook, the backpack, seed planting, the quick cursor or a club or venue activity, a short tip appears next to it until you press H, Esc or click it. Activity intro toasts moved into these tips, and Reset tips in the phone's Settings (World) shows them again.
- Phone taps: while the phone is out, the avatar's free hand hovers over the screen and dips in a quick tap on every click on the phone or key press.
- Out-of-date client notice: every deploy stamps `version.json` (commit SHA and build time) through a wrangler custom build, the game checks it every five minutes and when the tab regains focus, and a newer build shows a "new version is out" card whose Reload saves your spot and puts you back where you were. Multiplayer hellos carry the build, so a peer on a newer build triggers an immediate check, and the resource view and exported log show the running version.
- Resource view: the FPS key (`) now cycles off, an FPS line and a full dev panel with a 10 s frame-time graph (p50/p95/max, hitches over 50 ms), renderer counts and shader compiles, JS heap, per-system frame timings, long tasks, network traffic and world counts. An always-on diagnostics log (warnings, errors, hitches with the systems that ran long, shader compiles, long tasks and perf samples) can be exported as JSON or copied as a summary from the panel or the phone's Settings app (Display tab).
- Paintball knockouts pay into your meal plan: $1 for a student, $2 for another player (once per victim per minute), with a floating +$ cue over them. The ammo count now shows on a glowing readout on the side of the marker, and a CS-style weapon strip (silhouettes, names, the current one in gold) shows for a moment when you switch.
- Paintball headshots: a ball to the head does double damage and shows a gold hit marker.
- Paintball hits get a reaction from animals and working NPCs: birds scatter or take off and squirrels bolt up a tree (near misses spook them too), and shopkeepers, festival staff and club, venue and race crews flinch, wear the paint and snap at you without leaving their posts.
- The phone has a camera: O (or the Camera app) raises it with a viewfinder, zoom up to 4× and the place and time, and click or Space takes a shot; the new Photos app keeps up to 120 photos in the browser with save, delete and pin to notebook, pinned photos fill the notebook's Photos pages, the first photo at an activity's site is taped onto its page, and a Photography page stamps 10 different sites.
- A phone replaces the start screen and the Settings panel: Esc takes it out, with Settings (Controls, Display, World, Online), Map, Friends (wave or find players online) and Look (name and character, with a selfie camera) apps; new players get a name, look and go onboarding on it, and returning players a lock screen with the time, weather and who is online.
- Juno Halloran's Tideline Trading, a beachcomber stall at the bottom of the Wreck Beach Trail 6 stairs that buys fish, shellfish and beach finds (junk and treasure, bottles included), and every shopkeeper stall is now listed under Shops in the handbook.
- `CHANGELOG.md`, backfilled from git history, and a rule in `AGENTS.md` that every PR updates it.
- Festival tables are played in the world: E at a booth moves the camera onto the felt, games play out with 3D cards, chips, wheel, dice cage and poker stacks, and a felt-and-wood table rail replaces the game popover (roulette and chuck-a-luck bets are placed by clicking the layout).
- `docs/ARCHITECTURE.md` (folder ownership, boot sequence, frame loop and where features meet) and `tools/arch-check.mjs`, which checks imports, cycles, key bindings and multiplayer messages and generates the module map in `docs/MODULES.md`.
- The inventory Dex now tracks harvested garden plants and mushrooms alongside fish.
- 42 more saltwater species for the beaches (rockfish, soles and flounders, surfperch, sculpins, greenlings, cod, seasonal salmon, sharks and a few legends such as King-of-the-salmon and Old Ironjaw), each priced and in the Dex, and a tide cycle: some fish only bite at low or high tide, and the rod tells you which it is.
- Proximity voice chat: hold Q to talk to players within 40 m, heard in 3D from their character and fading to silence at 40 m, with a mic on talkers' name tags, a Talking chip in the HUD, and voice volume, mute-others and hold/toggle settings. The microphone is only requested on the first press.
- Quick cursor (Alt by default): hold to free the mouse and let go to look again; a tap, or moving the mouse while holding, keeps the cursor free until the next click or press.
- Hold an item from your backpack to show it off: each row in the inventory's Items list has a Hold button that puts the fish, mushroom, crop or find in your student's hands (big fish in both arms, sized by weight), other players see it, G lifts it overhead, L re-holds the last item or puts it away, and it is put away on its own when you ride, drive, swim, fish, play or sell it.
- The notebook (J) comes out in the world: your student pulls it out with both hands while the camera eases over their shoulder, and J or Esc puts it away. Built on a shared held-object framework (`player/held.js`) for the notebook and the phone.

### Changed

- The inventory (I) is one modal everywhere, on foot, seated, in a car or on a boat: the world blurs, the camera frames you holding your bag, and a ledger spread lists every item, clothing piece and tool by category with thumbnails, counts, search and sort, and a page per item with its value and Hold, Open, Wear, Sell (at a shopkeeper) and Drop. It replaces the 3D backpack and the plain list shown in vehicles.
- Cloth and patchwork are gone: every box roll is its own piece with its own id, wear, seed and colourway, so duplicates stack. The sewing kit and the Closet group copies with a count and a copy picker (the cleanest is worn by default), and any shopkeeper buys clothing at one flat rate by rarity, wear and chromatic, from the kit's copy list. Leftover cloth is sold into your wallet once.
- Time, weather and seasons no longer follow real life; fishing, shop prices, mushrooms, trees, the sky and the phone all read the game clock, and tides turn every hour.
- The server takes the hour and weather from its own clock, so the Open-Meteo lookup and the client's weather claims on casts, sales and foraging are gone.
- The Sky options (time and weather) are removed from the menu; `?time=` and `?weather=` on localhost still override the sky for development.
- Paintball is switched off for now (`PAINTBALL_OPEN` in `core/flags.js`): no paintball mode, key, settings, handbook entry, tag alerts or bounties. Archery, the gun club and the cairn still work, and saved paintball progress is kept.
- Trees are rebuilt from species templates (Douglas fir and western redcedar with drooping tiers, bigleaf maple, red oak, ornamental street trees, and arbutus on the coast): branches leave the trunk at staggered heights and carry the leaf clumps, with vertex AO and backlit leaves, at no more triangles or draw calls than before. They sway at trunk, branch and leaf rates scaled by the wind, gustier in rain, all on the GPU.
- Your avatar's limbs animate every frame instead of every physics step, so running, climbing and riding stay smooth above 60 Hz.
- Physics runs on a fixed 1/60 s step with the avatar, bike, cars, paintballs and camera blended between steps, so movement, jumps, driving and shots play the same at 30, 60, 144 and 240 Hz and stay smooth. `node tools/fixedstep-check.mjs` checks it.
- Key bindings come in layers (Always, World, Paintball, Fishing, Casino table): a key only fires in its live layer, so table hotkeys, chips and movement no longer overlap, walking keys are off while a table is open, and Settings groups keys by layer and only warns about clashes that can really happen.
- NPCs speak up on their own far less, about a quarter as often: at most two passive lines at a time, a few seconds between them, and each NPC rests for 45 s after one (night market, venues, rec and club crews). Talking to someone, reactions and activity lines are unchanged.
- Chips still sitting at a poker table from before the server dealer are not returned.
- Boats are faster: the motorboat tops out near 45 m/s (about 160 km/h) and the rowboat near 5 m/s, with quicker acceleration, a longer wake, a flatter running trim once on the plane and wider turns at speed so it carves instead of sliding out.
- Your own name tag is no longer drawn over your avatar; other players still see it.
- Fishing: winding a cast back in is 2.5x faster (8 m/s), so a full 32 m cast takes at most 4 s instead of about 10 s; the server's hold on the next cast shrinks to match.
- Sewing kit: boxes cost a quarter as much ($20 Clothbox, $150 Stylebox, $500 Reserve Stylebox). The roll spins real garment models on rarity cards, the revealed piece floats in front of you at chest height facing the camera (players nearby see the same), and Open another (Space or tap) opens the next box of the same kind straight into the roll. Boxes sit on a shelf grouped by tier with counts and an Open button, each with its own parcel icon: the seller's paper, string and mark, with twine, ribbon or gold trim by tier.
- The wallet holds up to $10,000,000 (was $100,000), on the server and in saves. Casino wins of $10,000 or more are still logged.
- Cars, buses, motorcycles and scooters keep the paint that hits them: splats now ride on the vehicle instead of hanging in the air where it was parked. Students step out of the way of a vehicle coming at them, and one that gets hit staggers and is knocked back while the vehicle loses a little speed, instead of the car stopping dead. You push past students instead of walking through them, and running or riding into one knocks them back.
- No table limits at roulette, dice, blackjack or poker: any bet or buy-in your UBCcard covers is accepted (the server still decides every outcome), and casino wins of $10,000 or more are logged for review without being blocked.
- A vehicle left empty and stalled in deep water for 30 s sinks out of sight and returns to its parking spot, and other players see it go under.
- Vehicles in water: cars, motorcycles, scooters and the bike wade through shallow water with drag and spray instead of hitting an invisible wall at the shore. Deep water stalls them and they settle a little below the surface; get out to swim. One shared `waterAt` depth query (sea, ponds, pools, the fountain) in `world/ground.js` drives it.
- The phone no longer stops play: the camera stays put and you keep walking, driving, swimming and pressing E with it up. The cursor is free while it's out, so drag the world to look and click the world to put it away; keys only go to the phone while you're typing in it.
- HUD layout: the notebook and phone buttons sit together at the top right with their current key on each, the minimap moves to the top left and the paintball weapon list to the bottom right.
- Removed the popovers that only repeated a failed action you can already see: "Nothing to swing from", "Not while swimming", "Bikes do not swim", "Not while driving" and "No free seats".
- Higher payouts outside fishing, at roughly $14–20 a minute of focused play: garden crops (slow, rare ones pay most), mushrooms, Cairn, Hack Night, Storm the Wall, Trail 6, ping-pong and paintball knockouts ($3 a student, $8 a player). The server's payout and find caps were raised to match.
- Fishing: reeling a cast back is no longer instant. Hold the cast button to wind the line in (up to about 10 s for a full 32 m cast, quicker for short ones), let go to leave the bobber where it is, and fish can still bite on the way in. You can only cast again once the line is in, and the server refuses a new cast until the last line could have been reeled in.
- Cosmetic boxes come in three tiers at every seller: an $80 Clothbox (Common to Rare), a $600 Stylebox (standard odds) and a $2,000 Reserve Stylebox (no Commons, better odds), all drawing from the seller's theme.
- Fishing odds: legendaries are 0.6% of bites at every spot (perfect casts and night still raise them), and treasure is its own 1-in-1,000 roll per cast instead of competing inside the rare, epic and legendary tiers.
- Paintball and movement are checked by the server: the region relays only shots within the weapon's fire rate and hits in range on players in view (with damage capped), pays player knockout bounties itself from the hits it saw, keeps student-knockout bounties to $1 a minute, and stops relaying movement faster than the mode's top speed or jumps the game didn't announce (logged as anomalies, nobody is kicked).
- Swimming: faster strokes (scaled to the walk and fun-mode gaits), a Shift sprint stroke that spends stamina, a plunge and splash when you hit the water at speed that carries your momentum for about a second, a hop at the surface, and climbing out onto docks, walls and edges up to about 4 m above the water with the climbing mantle. Swim top speeds live in `GAIT` in `player/traverse.js`.
- Casino tables are dealt by the server: roulette spins, dice rolls and blackjack hands are drawn and paid on the server (the dealer's hole card stays there until it's turned), and poker cash-outs are held to the chips bought in at that table. Without a connection the tables say they can't reach the dealer and your bets stay yours.
- The server owns the economy: the wallet, backpack and shop prices change only through `POST /api/econ` actions it checks and prices itself (`economy/actions.js`), with capped payouts and finds, and replay protection. A save upload can no longer set them and local progress isn't imported, so new accounts start empty, and the game predicts each action so sales and payouts still show at once.
- Catches, mushrooms and crops are rolled by the server: it picks the fish when you cast, sizes mushrooms and harvests, and times plant growth, and it keeps the fish notebook, mushroom log and plots, which a save upload can no longer set. Plants from before this change wither when tended.

- Vehicles keep their momentum: getting out, switching seats or a driver leaving lets the vehicle coast and brake to a stop instead of halting dead, and other players see it roll. Jumping out above walking pace throws you clear with a stumble, and a hard motorcycle crash throws the rider and pillion off.
- The server owns the economy: the wallet, backpack and shop prices change only through `POST /api/econ` actions it checks and prices itself (`economy/actions.js`), with capped payouts and finds, and replay protection. A save upload can no longer set them and local progress isn't imported, so new accounts start empty, and the game predicts each action so sales and payouts still show at once.
- Avatar animation: walking, jogging and sprinting blend by speed with stride-matched footfalls, the body leans into turns, into a sprint start and back on a hard stop, and standing still mixes in idle fidgets (weight shifts, look-arounds, stretches, a watch check, a foot tap). In the air, standing and running jumps take off differently, long falls flail, landings scale with the drop (a hard one ends in a hand-down crouch), and fun mode adds backflips, pike and layout-twist flips, shoulder rolls, a wall-kick pose, a double-jump scissor kick and a web-swing pose. Other players see the same tricks, mantles and ledge hangs through one small number added to the multiplayer state. The look and mesh code moved to `src/player/look.js`, so `avatar.js` holds only the rig and animation.
- Wall climbing: you only grab a wall when you are already in the air (jump into it or run off something), so walking into a corner no longer starts a climb. On the wall, W climbs, S climbs down for free, A/D shuffles sideways, letting go of the keys keeps you hanging (stamina drains slowly), and crouch drops off. At a ledge you hang at the lip with a Space key hint, and Space mantles in about 0.4 s with a hand-plant, hip-up and step-through while movement is locked.
- Speed effects start at 90 km/h and build linearly to full at 400 km/h in every mode, and speed lines stay in the outer ring of the screen.
- Multiplayer now runs through the server: the game connects to its region over `/api/rt` instead of the WebRTC mesh, so players on the same network see each other. Only players within about 160 m are sent (players walking out of range aren't announced as leaving), the online count covers the whole region, and proximity voice is signalled through the server. `?net=p2p` switches back to the mesh.
- Fewer pop-ups: failed flips, rod and reel chatter, trial countdowns and gate splits, view and minimap toggles, bike and water quips, waves and the welcome line no longer toast, airtime only shows on a new best, and the remaining toasts are a few words long.
- The I key takes the backpack off: your student swings it round and opens it while the camera looks down into the bag. Catches lie on ice in the cooler pocket, seeds sit in the front pocket and everything else is in the main compartment as small 3D models. Hover an item for its name and value, and click it for a canvas tag with Hold and Sell (Sell works next to a shopkeeper). Riding, driving, swimming and touch get a flat canvas list instead. The inventory and its saves are unchanged.
- Grounded is now the default look and listed first in Settings → Look. The Painterly look is gone (with its watercolour post terms and paper texture); saved Painterly and the old Ink default move to Grounded once, and picking Ink again afterwards sticks.
- The paintball weapon strip now shows on the left side of the screen, mid-height, away from the minimap.
- The paintball points system and its corner panel are gone; health is a small number and bar at the bottom of the screen.
- Paintball loadout is down to three markers (Marker 1, Scatter 2, Longshot 3): the Pistol is gone, magazines reload from unlimited paint and the ammo crates are removed, players have 150 health, the Marker does less damage from a 30-ball hopper, the Scatter fires nine harder-hitting pellets and chokes tight while aiming, and the Longshot scope keeps its middle undistorted with the lens bend only in the outer ring.
- Every photo you take now goes straight into the notebook's Photos pages (newest first, four to a page with a page count), existing photos are added once, the notebook updates while it is open, and Photos has Remove from notebook / Add to notebook instead of Pin.
- The fish dex moved into the notebook (J): Specimens is now one entry per species for fish, shellfish, beach finds and fungi, with a polaroid taped in for each one you've caught (a studio render of its model in front of its habitat) and a pencil silhouette with a hint for the rest. Each entry keeps your own record (count, best weight and size, first catch date and place, shiny and perfect-cast marks) and only the spots and conditions you've caught it in. The I panel keeps the inventory and loses its Catches and Dex tabs.
- Every paintball target (students, scripted NPCs, wildlife) registers in `core/targets.js` and reacts through its own `hit`, replacing `Paintball.onHit`.
- Taking out the phone or notebook puts the paintball marker and fishing rod away until you put it back, and clicks and keys no longer fire, reload or cast while it is out.
- The student handbook (J) is now a notebook: one hand-drawn page per activity that fills in when you find it, stamps for feats instead of counters, fish and fungi sketched as specimens, and a ribbon on the notebook icon instead of a toast for each discovery. Per-place and per-move tracking is gone; existing saves keep the activities they found.
- Swap shoulder moves to X and the camera glides to the other shoulder instead of snapping; web sling (fun mode) stays on right mouse with no key by default, which frees Q.
- Ocean fishing works anywhere along the shore instead of at three fixed spots: the coast is found from the terrain inside the map bounds, signed every couple of hundred metres, and split into Spanish Banks, Acadia Beach, Tower Beach, Point Grey, Wreck Beach, the southwest beaches and the Fraser foreshore, each with its own species mix.
- The UBC map is bigger (49.2405,-123.273 to 49.2825,-123.218): the whole Point Grey shore from Spanish Banks round the tip and Wreck Beach down past the Marine Drive bluffs is in, with open water past it, and the detailed terrain now runs a few hundred metres beyond the map edge, so beaches, shore foam and terrain no longer stop in a hard wall.
- Downtown and the 99 B-Line trip are switched off for now (`DOWNTOWN_OPEN` in `src/core/district.js`): the UBC Exchange stop says the service is suspended and `?district=downtown` opens UBC.
- The night market and its casino games moved from the Nest plaza to the beach at Wreck Beach, north of the Trail 6 stairs.
- `src/` is grouped into domain folders (`core`, `world`, `player`, `combat`, `npc`, `net`, `ui`, `activities/<feature>`, ...), and place indexing, spawn picking, floating labels and the location readout moved out of `main.js` into their own modules.
- Flip or roll is unbound by default (Alt is now the quick cursor). Saved key bindings store only what the player changed, so new defaults reach everyone else, and a new default that clashes with a custom bind ships unbound with a one-time notice.

### Fixed

- The casino rail's UBCcard never shows a negative amount: a poker watcher with an empty wallet sees $0.00, and a buy-in it can't cover shows in red.
- Phone calls can be answered at a casino table: N, the call chip and Accept or Decline work there, the phone sits above the table rail so the table buttons stay usable, and answering never leaves the seat or touches a bet.
- Roulette and chuck-a-luck timer bars keep moving through the whole round: after no more bets they run down, dimmed, to the next round. A spin or roll interrupted by switching tabs lands as soon as you're back instead of running on into the next round's betting.
- Cars, motorcycles, scooters and bikes keep steering and traction over bumps, crests and campus hills: control holds for a quarter second after the wheels leave the ground and while they are within 0.35 m of it, then eases to modest air steering on real jumps. Cars also stay planted going down hills instead of skipping off every terrain kink. `node tools/drive-check.mjs` checks it.
- Casino tables no longer count bets already on the felt against your UBCcard a second time, so a confirmed stake no longer blocks the next chip; the UBCcard plaque shows what you can still bet, and refusal messages clear when bets close.
- Casino timers and fishing frenzies keep to the server's clock even when its first answer is read late (a long frame while a table loads): the game now pings the casino and keeps the most precise recent reading instead of trusting the first one.
- Casino timer bars (roulette, dice, blackjack, poker) now run down smoothly on the server's clock instead of only moving when someone bets or acts.
- The phone's Settings tab bar is opaque again, so rows no longer show through it while you scroll.
- Box reveals: your avatar turns to face the camera (and back afterwards) when the camera is behind it and the nameplate sits above the head, so neither your body nor the plate hides the piece or your face. Guided tips keep a clear gap from the kit bar, the roll and the touch buttons at any screen size, and the kit and its tips show no keycaps on touch.
- Signs, boards and labels stay readable at night: shop chalkboards and price tags, bus-stop and B-Line signs, venue, club, rec, farm, fishing and time-trial signs, festival booth signs, the fountain lettering and sewing-kit parcel labels light themselves after dusk, with no new lights and no change by day.
- Fishing casts, shop sales and mushroom picks use the weather the server reads from Open-Meteo, not the weather the client reports, so a forged client can't claim rain or fog. Rain-only mushrooms need rain in their spawn window.
- E always does what the prompt says. In crowded spots (the night market, a bike parked by a vendor) the prompt could say "Ride bike" while E talked to an NPC instead; now one target is picked each frame, preferring what you face, and the bike, a scooter or the person you'll interact with gets a soft glow.
- Things floating just above the sea no longer drop out of sight behind it at low camera angles: the ocean plane is tessellated, so its depth stays accurate near the camera.
- World labels, name tags and chat bubbles no longer flicker behind casino tables, the sewing kit, the notebook, the backpack, shop and bus-stop panels, the killcam or the reel-in: every focused view hides them and brings them back on exit.
- Third-person camera: the frame loop no longer throws whenever a wall or prop blocks the camera (a `const` was reassigned in the occlusion search).
- Projectiles: paintball arcs match across frame rates, a half-drawn arrow is aimed for its real speed instead of landing low, the shared paintball limit no longer deletes your own shots in flight, and line-of-sight checks sample long lines every 0.5 m (up to 64 samples) so thin walls and crests block them.
- The paintball and fishing first-person sleeves match what you wear (closet tops, free outfits, short sleeves and gloves) instead of the free Top choice.
- Esc closes whatever is open (shops, the bus-stop board, the farm picker, the fishing rod, the phone camera, the killcam, popups, a casino table, the phone, notebook, backpack and sewing kit) and opens Settings only when nothing is; the Esc that frees a locked cursor no longer opens Settings.
- Car and bike contact: cars no longer clip into 0.45–0.65 m ledges (the step a car climbs and the height that counts as a wall are now one constant, 0.45 m). Cars follow the ground's grade and leave it only when it falls away faster than gravity allows, so crests behave the same at any frame rate. A bike hitting a wall keeps its speed along the wall and turns to follow it, instead of halving its speed every physics step.
- Third-person camera: it eases over steps, slopes and curbs instead of snapping to the ground height, glides back out after a wall pushes it in, and keeps clear of building walls, arches, landmarks and other solid structures it used to sit inside.
- Key rebinding works again: the keybind page in phone Settings gets the key you press (the phone had been swallowing it). Esc now closes the innermost open thing first: keybind capture, then a Messages thread or photo, then the phone app, then the phone; it also leaves a casino table and only unfocuses a text field.
- Mantling now always ends standing on top: it vaults over roof parapets and ledges (they no longer push you back off), lands on the first clear spot up to 1.6 m past the edge, and needs no forward input. Hanging still on a wall holds a still hang pose instead of playing the climbing cycle.
- The casino table rail no longer hides the table: the camera frames each table's felt above the rail at any window shape, the rail is slimmer (one controls row, no title or seat list), and Hold'em seat names, stacks and status sit on small plaques at each seat on the table.
- No more multi-second freeze at dusk and dawn: the sun's shadows now fade out instead of switching off, so every material no longer swaps to a new shader at the same moment on every client.
- Hold'em hole cards on the table rail show cream faces with red or dark ink again; red cards had been painted solid red by the roulette pocket colour rule, hiding their rank and suit.
- Car, truck and bus engines are about 14 dB quieter at speed and swell gently with speed instead of jumping to full volume, so top speed sits under the fountain and level with rain instead of drowning out the world, and the horn is softer to match.
- Downtown no longer crashes on load (planting asked for the UBC Farm boundary, which downtown doesn't have).
- Hold'em table cards show their rank again (it was white on the white card face), and popover close buttons are no longer clipped by the panel edge or a narrow screen.

## 2026-12-01

### Added

- Downtown Vancouver district, reached by riding the 99 B-Line from UBC Exchange (#41).
- Vehicle passenger seats, bus interiors and translucent windows (#35).
- Nest Night Market festival with blackjack, roulette, chuck-a-luck and PvP hold'em (#33).
- Fraser River Parkade; multi-storey parking relations are now included in the campus build (#34).
- Backpack, central price table (`src/prices.js`), meal plan HUD and shopkeepers with dynamic pricing (#30).
- More messages in bottles, readable from the backpack (#32).
- 26 new fish, including more legendaries and condition-locked species (#29).
- Perfect cast, plus perfect-cast-only fish in each zone (#27).
- First-person vehicle cockpits and more detailed vehicle exteriors (#19).
- Personal waypoints, replacing map and player teleport (#16).
- Mass-based impulse collisions between vehicles, riders and players (#15).
- Paintball killcams: a 5 s replay of how you were splatted, skippable after 2 s (#13).
- Handbook phase 2: dex-style cards with numbers and icons, neighbourhood groups, first-visit and record dates, type filters, click-to-locate and an unvisited-places map overlay (#12).
- The player spawns at their last open spot after a reload (#28).
- N hotkey dismisses popups (#31).

### Changed

- Casino game panels (blackjack, poker and the shared kit) have a cleaner UI (#37).
- Inventory and fish book are one panel on I (#40), and the backpack and seed pouch are one inventory (#38).
- Planting is limited to UBC Farm, with simpler seed restocks (#39).
- Seed stations are rebalanced around nine-plant rounds (#11).
- Popups close on H and show an autoclose meter; the fountain hop moved onto TimeTrials (#36).
- Result, catch and info popups are dismissable (#21).
- Ordinary fungi spawn at double density (#42).
- Rebalanced paintball weapon damage and fire rates (#25) and vehicle and bike speeds (#24).
- Default walk, sprint, roll and jump are toned down; the arcade values stay in fun mode (#14).
- Trick points are replaced by fun-mode top speed and airtime stats (#17).
- Simpler map panel and start screen (#23).
- Landmarks and public art rebuilt from an accuracy audit (#20).
- Asset audit: terrain and ground are tiled, and lamps, grass blocks and far farms are distance-culled (#22).
- Interiors are disabled behind the `INTERIORS` flag (#18).

### Fixed

- Benches and generated props no longer land on paths, roads, water or buildings (#26).
- Overlapping building parts are separated (#18).

## 2026-11-30

### Added

- UBC Simulator: a walkable campus built from OpenStreetMap data, running in the browser.
- Painted look, hand-built landmarks and photo-based facades.
- Moody sky with clouds, grass tufts and randomized trees.
- North Shore mountains, waves, pedestrians, street lamps and rooftop units.
- Illustrated ink look, tree LOD, roofs, wet paving, shore foam and sound.
- Paintball mode, persistent scheduled students, detailed buildings and house templates.
- Peer-to-peer multiplayer, walkable interiors and networked paintball.
- Real terrain from NRCan HRDEM, a rebuilt Martha Piper Fountain, global chat with speech bubbles, random player names and Cloudflare Worker deployment (#1).
- Batch 2: F to cycle camera views, HUD and settings panel, ground-following physics, skinned avatars, four paintball markers, interior floor plans, zone-based music, a shared UI kit, fishing, Look presets and touch controls for phones and tablets (#2, #3).
- Batch 3: fun-mode traversal (double jump, climbing, web-slinging, flips), NPC paintball reactions, target-practice ranges, bike time trials, OSM-placed benches and street furniture, storefronts with signs, driving, clubs and campus venues (#4).
- Habitat-aware fungi harvesting (#5).
- Persistent farming and seed stations (#7).
- Student handbook on J: places visited, activities, collections, moves and records (#9).

### Changed

- Livelier weekends and evenings for students.
- Fainter rain streaks, and softer rain audio (#1).
- Rose Garden follows the slope: paving, planters and fountain sit on the local ground (#6).
- Paintball shots pass through leaves, trace against real building meshes near buildings, hit posed body parts and leave fading splats on bodies (#8).
- Farming markers are clearer on maps (#10).

### Fixed

- F5 camera and paintball fixes (#1).
