# Time

The game runs two clocks, and every timer in `src/` and `server/` belongs to exactly one of them.

- **Game clock** (`core/gametime.js`, read through `gameNow()` in `net/clock.js`): the decorative day/night cycle. A day is 20 real minutes (`DAY_MS`), so a game hour is 50 real seconds. A season is 8 game days, a year 4 seasons. It drives what the world looks like and how busy it is at a time of day: the sky, light, ambience, NPC schedules and density, the weather schedule, the tide and seasons. Anything shown as a time of day (the phone clock, "sunset around 7:06 pm") is game time. It never times a wait.
- **Real time** (`core/realtime.js`): the server's clock (`serverClock`, `now()`, fed by the API, casino and race sockets) plus `clock(ms)` (0:42, 2:59:07) and `formatDuration(ms)` (45 s, 12 min, 2 h 5 min) for display. Anything a player waits for, races against or is rate-limited by is in real ms and shown in real s/min/h. Synced schedules (casino rounds, frenzies, spawn and restock windows) use `now()`, not `Date.now()`, so every client and the Worker cut the same windows.

Both are functions of the server's time, so clients and the Worker agree with nothing stored. The difference is only what a duration means.

`node tools/time-check.mjs` keeps them apart: the modules it lists as real time may not import `core/gametime.js` or `net/clock.js`, and no module but `core/realtime.js` and `core/gametime.js` formats a clock by hand.

## Audit

R is real time, G the game clock. "Local" means a per-client sim or `performance.now()` timer rather than a synced schedule.

### World and look

| What | Where | Length | Clock |
| --- | --- | --- | --- |
| Day/night cycle, sun and moon | `core/gametime.js` `DAY_MS`, `render/sky.js` | 20 min a day | G |
| Seasons and months (sky, tree colour, UBC Farm field look, sunset table, mushroom seasons) | `gametime.js` `gameAt`, `world/trees.js`, `farm/farm.js`, `kit/venuekit.js` `sunsetHour`, `foraging/fungi.js` | 8 game days a season | G |
| Weather schedule (spells, events, temperature) | `gametime.js` `weatherAt` | 1–3 spells per 40 real min | G (a decorative schedule cut in fixed real blocks) |
| Rare sky events (meteor shower, aurora, bioluminescent water, snowfall) | `gametime.js` `skyEventsAt`, tuned in `core/skydata.js` `SKY` | one roll per kind per real day; 20–40 real min shown (a night event only in the dark) | R (rolled on real days; night events read the game sun) |
| Weather easing between spells | `EASE_MS` in `render/weathermix.js` | 90 s blend centred on each switch | R |
| Tide | `gametime.js` `tideAt`, `world/world.js`, `render/water.js` | 1 h cycle | G (a decorative cycle) |
| Night lighting, landmark and fountain lights, audio ambience | `landmarks/*.js`, `audio/audio.js` | by game hour | G |
| Clock tower chime | `gametime.js` `CHIME_HOURS` `lastChimeAt`, `audio/audio.js` | 9 AM and 9 PM, 10 real min apart | G (struck on the server clock) |
| Phone clock and date, camera viewfinder time (shown in 15-minute steps) | `main.js` `updateClock`, `ui/phone/phone.js`, `ui/phone/camera.js` | time of day | G |
| Photo file names | `ui/phone/roll.js` | real date | R |
| Dev overrides `?time=` `?weather=` `?season=` `?snow=` | `main.js` | — | G |

### People

| What | Where | Length | Clock |
| --- | --- | --- | --- |
| Student schedules (classes, lunch, home), crowd density by hour and weekday | `npc/students.js`, `npc/crowd.js` | game hours | G |
| Visitor density and lawn play by hour | `npc/visitors.js` | game hours | G |
| NPC walking along routes, visitor movement, NPC fight steps | `npc/crowd.js` | real walking speed (1.15–1.5 m/s students) | R (local frame time) |
| NPC speech bubbles, waves, greetings | `npc/cast.js`, `npc/crowd.js`, `kit/socialkit.js`, `kit/venuekit.js` | 3.6 s, 60 s | R (local) |
| NPC knockout respawn | `npc/npcfight.js` | 10–20 s | R (local) |
| Buses and cars on the timetable, "next bus in 3 min" | `world/traffic.js`, `world/trafficplan.js`, `world/busstops.js` | server clock; waits via `formatDuration` | R |
| Traffic yielding to players, its catch-up and the 20 s cap | `world/trafficyield.js`, stepped by `world/traffic.js` | 0.1 s ticks of the server clock | R |
| How many cars are out by hour and weekday | `world/trafficdensity.js` (passed to `world/traffic.js` by `main.js`) | game hours | G |
| Venue hours (Blue Chip and DaBao lunch rush, festival night, Totem Park quiet hours, Wreck Beach sunset) | `venues/*.js`, `rec/*.js` | game hours | G |

### Waits, rounds and cooldowns

| What | Where | Length | Clock |
| --- | --- | --- | --- |
| Roulette, dice and Big Six rounds | `CASINO` in `net/protocol.js`, `server/casino.js`, `casino/round.js`, `casino/bigsix.js` | 30 s round, bets 18 s, draw 20 s | R |
| Liar's dice turn, reveal and start clocks | `LIARS` in `casino/house.js`, `server/liars.js` | 20 s turn, 5 s reveal, 8 s start | R |
| Horse races and the "Off in" countdown | `CASINO.race`, `casino/derby.js` | 2 min, bets 75 s, off 80 s | R |
| Poker turn clock | `POKER` in `casino/house.js`, `server/poker.js` | 20 s | R |
| Coin flip answer window and cooldown | `DUEL`, `server/duel.js` | 20 s, 10 s | R |
| Multiplayer race lobby, countdown, grace, cap | `RACE`, `server/race.js` | 90 s / 10 s, 3 s, 60 s, 10 min | R |
| Study sessions | `STUDY`, `server/study.js`, `study/study.js` | 25 or 50 min, beat 45 s, gap 3 min, 4 a Vancouver day | R |
| Weekly check-in | `CHECKIN`, `economy/checkin.js`, `server/checkin.js`, `net/checkin.js` | one visit a Vancouver date, the week Sunday to Saturday; in play within 11 min; asks every 5 s while due, again 30 s after not yet in play, 2 min after a full backpack, up to 60 s spread after midnight | R |
| Crop tend | `TEND_MS` in `farm/farmloot.js`, `economy/actions.js`, `farm/farming.js` | 5 min | R |
| Seed restock and wine windows | `farm/farming.js` | 1 h, 6 h | R |
| Mushroom spawn windows and their rain check | `SPAWN_WINDOW` in `foraging/fungiloot.js`, `foraging/fungi.js`, `economy/actions.js` | 6 h | R |
| Frenzies and breaches | `FRENZY`, `BREACH` in `fishing/frenzy.js`, `server/region.js` | 2–4 an hour lasting 2–15 min; a breach every ~3 min | R |
| Bite wait, nibbles, hook window | `bitePlan` in `fishing/fishloot.js` | seconds | R |
| Fishing odds by time of day, tide and season | `conditions` in `fishing/fishloot.js` | — | G |
| Shop prices by time of day | `shopTags` in `economy/actions.js`, `shops/shops.js` | — | G |
| Payout meters | `PAYOUTS`, `FINDS` in `economy/actions.js` | per minute | R |
| Club rounds (cairn repaint) | `CAIRN` in `clubs/clubdata.js` | 70 s | R (local) |
| Wreck Beach sunset bonus | `rec/wreckbeach.js` | climb within 2 min of warming up | R (local); the sunset window itself is G |
| Stopwatches (Storm the Wall, Trail 6) | `kit/venuekit.js` `fmtClock` | m:ss.t | R (local) |
| Ball fight throw cadence, charge reload, regeneration | `activities/ballfight/fightdata.js`, `activities/ballfight/ballfight.js` | seconds | R (local) |
| Breakable prop respawn | `RESPAWN` in `world/propdata.js` | 60–120 s | R (local) |
| Chat rate limit and mute | `CHAT` in `net/protocol.js`, `net/chat.js` | one a second, 60 s | R |

### Accounts, network and news

| What | Where | Length | Clock |
| --- | --- | --- | --- |
| Magic links and their limits | `server/magic.js` | 15 min; 3 per 15 min, 5 an hour | R |
| Sessions | `server/session.js` | 400 days, 60 s rotate grace | R |
| Friend requests and messages | `SOCIAL`, `server/social.js` | per hour, per minute | R |
| Message and notification times | `ui/phone/messages.js`, `ui/phone/phone.js` | real local time | R |
| "Synced 5 min ago" | `ui/phone/account.js` | `formatDuration` | R |
| Call timer | `ui/phone/call.js` | `clock` | R |
| Roster, feed and frenzy news batching | `server/region.js`, `server/news.js` | 2 s, 30 s, 20 s, 60 s late | R |
| Save and ledger retries, debounce | `net/saves.js`, `net/ledger.js` | 0.4 s to 2 min | R |
| Casino, poker and blackjack retries, anomaly flags | `server/casino.js`, `server/poker.js`, `server/blackjack.js` | 5 s, 30 s | R |
| Server clock sampling window | `core/realtime.js` | 5 min | R |
| New-deploy poll | `core/version.js` | 5 min | R |

## NPC walking

The game clock picks where each student is heading and when they set off; the walk itself is in real seconds. Someone who left at game time `d` has walked `(now - d) / 72` real seconds along that leg's route (72 game seconds pass per real second), so every client places an unwatched student at the same spot, and new students fade in only at a door, at the edge of the crowd radius or out of the camera's view. Once on screen a student walks locally and, when the schedule moves on before they arrive, re-routes from where they stand, so positions drift apart between clients after a re-route or a bump. Lawn and plaza sitters stay where the schedule puts them.
