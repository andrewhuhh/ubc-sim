# Student Handbook

The Handbook is everyone's personal record of UBC Simulator. It shows where you've been, what you've done, what you've collected, and your personal records. Press **J** to open it (rebindable as "Handbook"). It's a docked panel styled like the fish book, and it's available in every mode, with or without fun mode or multiplayer.

Everything lives in the browser's localStorage. Nothing new goes over the network.

## Principles

- **One source of truth.** Systems that already save bests (clubs, venues, races, fish book, fungi, farm, wallet) keep owning their data. The Handbook reads their stores and never copies them. It only stores what nobody else tracks: visits, firsts, movement records and lifetime totals.
- **Cheap to track.** Visits are checked twice a second against the places list. Movement records are a few comparisons per frame, and the save is throttled to once every 5 s and on page hide.
- **Always show progress.** Every chapter shows a count (`12 / 40`). Undiscovered entries show as "???" with a hint, so the book doubles as a to-do list.
- **Unlocks are toasts.** A new page or record shows a short toast ("Handbook: Rose Garden visited"). Nothing pauses play.

## Chapters

### 1. Campus (places visited)
You visit a place by coming within its radius: a building's label footprint, or 14 m for points of interest.

| Section | Source | Count today |
|---|---|---|
| Buildings | named buildings (`world.labels`) | ~478 |
| Landmarks & art | `data.pois`: fountains, sculptures, totem poles, installations, monuments, statues, cairns, flagpoles | ~95 |
| Viewpoints | `data.pois` of type `viewpoint` | 15 |
| Gardens, parks & beaches | named `data.areas` | ~119 |
| Food & shops | storefronts | ~130 |
| Clubs, venues & races | `CLUB_PLACES`, `VENUE_PLACES`, `REC_PLACES`, `TRIAL_PLACES` | ~20 |

**Later:** neighbourhood groupings (Main Mall, North Campus, Wesbrook, Totem/Vanier, South Campus, the beaches) with per-area completion; interiors entered (the Nest, IKB, Koerner, Buchanan A, the Bookstore); a map overlay of unvisited places.

### 2. Activities (things done)
Each venue, club or event has a page: done or not, your best, and where it is. The data is read from the existing stores.

| Activity | Store | Best shown |
|---|---|---|
| Archery Club | `ubcsim.archery` | total |
| Sport Shooting Club | `ubcsim.gunclub` | total |
| Engineering Cairn repaint | `ubcsim.cairn` | score, coverage |
| ICICS Hack Night | `ubcsim.hackathon` | score, jobs fixed |
| UBC Dance Club | `ubcsim.dance` | score, grade |
| Blue Chip Cookies shift | `ubcsim.bluechip` | tips, served |
| Totem Park ping-pong | `ubcsim.totempong` | wins / played, longest rally |
| Storm the Wall | `ubcsim.stormwall` | time |
| Wreck Beach Trail 6 | `ubcsim.trail6` | best time |
| Bike time trials (4 routes) | `ubcsim.trials` | best time per route |
| Fountain hop | `ubcsim.hopBest` | best time |
| UBC Farm harvest | `ubcsim.farm` | best harvest |

**Later:** paintball (NPC KOs, players splatted, longest hit), driving every vehicle type, riding a bus route, sitting on a bench, waving at 10 students.

### 3. Collections
- **Fish dex:** species caught, shinies, total caught. This summarises the fish book, which stays on **I**.
- **Fungi:** species found and total harvested (`ubcsim.fungi`).
- **Bookstore merch:** items owned out of 4 (`ubcsim.wallet`).
- **Later:** vehicle types driven (7 cars, 3 buses), outfits, birds spotted.

### 4. Moves (first time you pull each one off)
Sprint, jump, double jump, crouch, slide, roll, frontflip, double, triple and quad frontflip, bike frontflip, wall jump, climb, mantle, web swing, swim, ride the bike, drive.

Trick names come from `traverse.award()`. State moves are sampled from the player each frame.

### 5. Records
| Record | How it's measured |
|---|---|
| Top speed on foot | horizontal speed when not riding or driving |
| Top speed on a bike | bike speed |
| Top speed driving | vehicle speed |
| Fastest fall | downward speed |
| Longest airtime | time off the ground |
| Biggest drop | peak height of a jump minus where you land |
| Highest point | altitude above sea level |
| Longest slide | distance covered in one slide |
| Biggest trick combo | combo score |
| Distance on foot, biked, driven, swum | lifetime totals |
| Time on campus | lifetime play time |
| UBCcard balance | `ubcsim.wallet` |

**Later:** lifetime UBCcard earnings, longest web-swing chain, most players online at once.

### 6. Social (later)
Players met, chat messages sent, players splatted, invites accepted, friends pinned.

## Storage

`ubcsim.handbook`:

```json
{ "v": 1,
  "seen":  { "<place name>": 1733030400000 },
  "moves": { "Wall jump": 1733030400000 },
  "rec":   { "foot": 58.1, "air": 4.2 },
  "tot":   { "foot": 12034, "bike": 4400, "drive": 900, "swim": 30, "time": 7200 } }
```

## UI
- A docked right panel (`#handbook`) using the `ui-panel` and `ui-tabs` kit, with tabs for Campus, Activities, Collections, Moves and Records.
- The header shows overall completion across every countable entry.
- Campus lists each section with a progress bar. Visited places show their name; unvisited ones show "???" plus their kind.
- Records is a two-column table.

## Build order
1. **Scaffold (this PR):** the module, storage, visit tracking, movement records, the move hook, read-only views of the existing stores, the J binding and the panel.
2. **Done:** dex-style cards with numbers and kind icons, first-visit and record dates, twelve neighbourhood groups (the one you're in opens first), type filters, click-to-locate on the map, and a toggle that rings unvisited places on the map.
3. The later activity pages (paintball, vehicles, benches, waving), and Social once multiplayer events are worth counting.
4. Optionally, a shared leaderboard for records (needs a server).
