# Collision classes

Every solid prop is a shape in `world/colliders.js` (a vertical cylinder or an oriented box with a height band and flags). Buildings also collide through their footprints in `world/physics.js`. A shape answers a collision according to the kind a source tags it with (`tag()` in `world/props.js`); untagged shapes are hard. The kinds and their numbers live in `world/propdata.js`, and `node tools/collide-check.mjs` checks each class against a car, a bike and a walker at several speeds, partly with the real `Driving` and colliders.

| Class | Car or motorbike | Bike | On foot |
| --- | --- | --- | --- |
| Hard | Pushed out and bounced by its own `bounce` | Pushed out; speed scraped along the wall | Pushed out |
| Sturdy | Rebounds: restitution 0.45 at a nudge falling to 0.08 at 18 m/s, and up to 40% of sliding speed lost on a head-on hit. A thud and the camera jolt | The same rebound; the bike rolls back along its heading | Pushed out |
| Breakable | Below its snap speed, rebounds like sturdy. Above it, knocks the prop over and keeps `keep` of the closing speed | The same, with higher snap speeds | Pushed out |
| Soft | No solid collider: slowed by `drag` per second while inside, with a rustle and a leaf puff | Same, more drag | Same |

Knocked props tip over around their base (fences around their bottom rail) with a dust puff, slide a little, and lie there. The hidden original comes back after a seeded 60–120 s once it is out of the camera's view or more than 45 m away. At most 32 are down at once; the oldest comes back first. Falling models come from per-model pools, and nothing has a physics body: a knocked prop is one scripted pose a frame until it settles.

Knocks are client-local: each player sees only the props they knocked over, and a peer's car still collides with props that are down on your screen. A knocked lamp's light goes out, but the faint ground glow baked into the lamp texture stays; a knocked traffic light's lenses and glows go dark while the junction's other legs keep cycling. Signs and signals that share one merged mesh (`roadsigns.js`, `signage.js`, `trafficlights.js`) collapse the knocked prop's own vertices with one partial upload and draw its fallen copy from those vertices on the same material, so a knock compiles nothing. Their records share their methods, so a record holds only its own numbers. `node tools/clearance-check.mjs` also fails on a collider with no width, no height or a flag that is not a number.

Everything you can stand on is solid from below too. Each step, `Physics.headroom` holds the head under the lowest ceiling it started below: interior slabs and ramps (stairs are solid to the floor), an open building's roof, a raised building's underside and the bottom of any walkable top (roofs, canopies, decks). A jump that meets one stops rising and falls back, and a crouched player can't stand up under one. `node tools/interiors-walk-check.mjs` jumps under every interior floor, raised building and overhead top, walks every staircase and ramp, and walks up every raised door's steps.

## Road clearance

Nothing the world places may stand in a drivable lane. `world/clear.js` holds the rule (`ROAD_CLEAR`) and the helpers every roadside builder places with: a car carriageway is a road's centreline ± w/2 (data.roads `t: 'road'`; a service road is one under 5 m: lanes, driveways, aisles), and nothing may reach more than 0.3 m past its edge below the tallest vehicle that uses it plus headroom (`clearHeight`: 3.6 m on arterials, 9 m wide or with a bus lane; 3.0 m on other streets; 2.4 m on service roads).

- Poles and posts step back from the junction and out from the kerb until they are off every carriageway (`roadDepth`), not just their own road's: traffic-light poles (`trafficlights.js`) and their arm and heads with them, stop, yield and speed signs (`roadsigns.js`). Mapped OSM lamps, power poles, furniture (a bike rack by its whole row of staples), garbage carts and mailboxes are moved to the nearest clear spot (`offRoad`) or left out. Walkway columns are left out of a carriageway, boardwalk rails break where a trail crosses a road, and a parkade portal spans its driveway, never a street.
- Trees (`trees.js` `plantCampus`): a trunk in a road moves to clear ground; a crown that reaches over a street below its clearance takes a high-crowned species where the species was picked rather than mapped (a fir for a conifer; an oak or a maple), else the tree moves back up to 2 m, else its crown is drawn narrower (`t[5]`, down to 0.6 of its width); a tree that still reaches over is dropped. Crowns the forest filler would widen into a lane keep their width.
- Parked cars (`vehicles.js`, through `kerbPark`): a car may stand in a street's carriageway only flush to the kerb, where the travel lanes (3 m each, bus lanes among them, 1.5 m per bike lane) leave a strip of at least 2.2 m on its side; others are left out. Driveways and lanes keep their cars.

`node tools/clearance-check.mjs` builds the roadside builders over the whole map the way `world.js` does and lists every solid collider, crown and parked car in a lane (`--list N`, `--near x,z,r`, `--json out.json`), the car courses and the road crit first (each routed gate to gate over the road graph). It runs in verify and fails on anything in a street or on a race route; service roads are reported.

## Drawn geometry

Hand-modelled geometry (landmark modules, storefronts) gets colliders from its own triangles at boot (`world/drawn.js`, run in slices between boot steps): every face that faces up (up to 60 degrees) becomes a sloped roof shape, solid from half a metre under its lowest corner up to the face (off a triangle, inside its box, the shape is empty: no top and no wall, `node tools/roofedge-check.mjs`, AGA-585), and every upright face becomes thin wall strips behind it, wherever physics doesn't already hold the face (a footprint, the module's own colliders). Foliage, flags and water mark their materials `soft` and get none; unlit and shader materials (glows, signs, effects) get none; glass is solid.

`node tools/collider-audit.mjs` samples every face of the landmarks, the storefronts and the streamed building shells: a top must catch a walker landing on it within 0.35 m, and an upright face a walker leans 15 cm into must push it back; an upright face out of a walker's reach is a climb face, leaned on by a climber at its height (an upper storey that oversails the walls below needs its own collider, as the Alumni Centre's does in `landmarks/blvd.js`). It lists the gaps by class and by building (`--near x,z,r` narrows it, `--parity` prints each collider family's count and shape hash). `node tools/collider-check.mjs` runs it in verify against a budget per class; the building shells' remainder is thin trim and a few freestanding panels.

The other way round, a collider standing proud of the face drawn there holds a climber or a walker in the air. A building's collider is its footprint prism (`world/physics.js`), except where the shell draws a tower back from its podium (`buildings/buildings.js`: a flat block at least 30 m and 8 storeys tall draws everything above its second storey 1.6 m in from the footprint): its record carries the tower's ring (`b.tower`) and the podium's roof (`b.ledge`), and above the ledge only the tower is solid, so the ledge is stood on and the tower climbed at its face (`Physics.topAt` gives either top). `node tools/facegap-check.mjs` follows each building's collider out from every upright face its shell draws and fails when a face sits more than 0.3 m inside it, but for the buildings in `tools/facegap-known.json` (pitched-roof trim, wings and stepped parts measured when the check came in), which may not grow; it also holds a climber on each podium tower's face, on its podium's wall and on the ledge between. `--csv` writes each building's largest gap.

## Audit

| Collider | Where | Shape | Class | Snap (car / bike, m/s) |
| --- | --- | --- | --- | --- |
| Building footprints | `world/physics.js` | Polygon walls, roof top | Hard | – |
| Building walls, roofs, stairs, railings | `buildings/buildings.js` (`solidRing`, `roofParts`) | OBBs, sloped roof boxes | Hard | – |
| Shopfront awnings on building shells | `buildings/buildings.js` (`awning`) | OBB at the awning's mid height | Hard | – |
| Landmark and storefront geometry with no collider of its own | `world/drawn.js` | A sloped roof shape per face a walker can land on, thin wall strips (at most 2 m wide) behind upright faces | Hard (`MESH`: an open interior's door knocks them out) | – |
| Terrain steps | `world/terrain.js` heights | None: step-up of 0.6 m on foot, 0.3 m on the bike, 0.45 m for cars | – | – |
| Columns under walkways, canopies, pilotis | `buildings/supports.js` | OBB | Sturdy (pillar) | – |
| Totem pole, upside-down tree | `world/world.js` | OBB, cylinder | Sturdy (pillar) | – |
| Fountains, statues, plinths, artworks, clock tower, masts | `world/world.js`, `landmarks/` | Cylinders, OBBs | Hard | – |
| Big trees (all conifers; deciduous trunks ≥ 0.28 m) | `world/furniture.js` `addTreeColliders` | Cylinder, trunk radius by species | Sturdy (tree) | – |
| Saplings (deciduous trunks < 0.28 m) | same | Cylinder | Breakable | 5 / 8 |
| Farm orchard trees | `activities/farm/farm.js` | Cylinder r 0.16 | Sturdy (tree) | – |
| Lamp posts | `world/lamps.js` | Cylinder r 0.09, 4.6 m | Breakable | 7 / 11 |
| Bollards | `world/furniture.js`, `landmarks/nestplaza.js` | Cylinder r 0.11 (0.1 at the Nest) | Sturdy (bollard) | – |
| Hydrants | `world/amenities.js` | Cylinder r 0.2 | Sturdy (hydrant) | – |
| Bus shelters | `world/busstops.js` | OBBs (back and ends) | Sturdy (shelter) | – |
| Utility poles (power and OSM poles) | `world/utilities.js` | Cylinder r 0.2 | Sturdy (pole) | – |
| Traffic-light poles | `world/trafficlights.js` | Cylinder r 0.14 | Breakable (signal): the leg's pole, arm and heads fall, its lenses go dark | 10 / never |
| Stop, yield and speed signs | `world/roadsigns.js` | Cylinder r 0.05 | Breakable (sign) | 4 / 6 |
| Wayfinding blade posts | `world/signage.js` | OBB | Breakable (sign) | 4 / 6 |
| Wayfinding monuments, building name plates, bus stop poles, lattice towers | `world/signage.js`, `world/busstops.js`, `world/utilities.js` | OBBs, cylinders | Hard | – |
| Notice boards, SOS posts, payphones, bike repair stands | `world/furniture.js` | OBBs, cylinder | Breakable (sign) | 4 / 6 |
| Bins | `world/furniture.js` | Cylinder r 0.29 | Breakable | 3 / 5 |
| Benches, seats, picnic tables | `world/furniture.js` | OBBs (seat tops are walkable) | Hard | – |
| Bike racks, recycling stations, dumpsters, vending machines, water fountains, mailboxes | `world/furniture.js` | OBBs, cylinders | Hard | – |
| Farm fences | `activities/farm/farm.js` | One thin OBB per panel between posts | Breakable (fence) | 4 / 6.5 |
| Yard fences: picket and wood privacy | `world/yards.js` | One thin OBB per panel, near cells only | Breakable (fence) | 4 / 6.5 |
| Yard fences: wrought iron and low stone walls | `world/yards.js` | One OBB per panel, near cells only | Hard | – |
| Yard hedges | `world/yards.js` through `world/vegetation.js` `addHedge` | OBB, soft | Soft (bush) | – |
| Farm hedges | `activities/farm/farm.js` | OBB, soft | Soft (bush) | – |
| Shrubs and hedges by buildings | `buildings/buildings.js` | Cylinder, soft | Soft (bush) | – |
| Real-data shrubs and hedges, and anything placed with `addShrub`/`addHedge`/`scatterShrubs` | `world/vegetation.js` | Cylinder (shrub), OBB per hedge piece, soft | Soft (bush) | – |
| Farm barn, coop, market, compost, hives, tractor, crates, signs | `activities/farm/farm.js` | OBBs, cylinders | Hard | – |
| Beach rocks and boulders (big ones only) | `world/beach.js`, `world/southshore.js` | Cylinder | Hard | – |
| Driftwood logs and lean-tos | `world/beach.js`, `world/southshore.js`, `activities/rec/wreckbeach.js` | OBB (seats on some) | Hard | – |
| Jetty, log booms, pilings, dolphins, the Fraser boat launch | `world/southshore.js` | Jetty: crest OBB and a sloped flank each side, solid to the sea floor; booms: OBB from the logs' undersides to their crowns (a diver passes beneath); piles: cylinders from the sea floor; launch: a sloped slab per groove | Hard | – |
| Boat launch piers | `world/vehicles.js` (`piers`) | Deck OBB to the sea floor, cylinder per post | Hard | – |
| Stalls, booths, umbrellas, net posts, gates | `activities/rec/`, `activities/shops/`, `activities/kit/` | OBBs, cylinders | Hard | – |
| Casino and venue tables, bars, counters | `activities/venues/festival.js` | OBBs | Hard | – |
| Parked and loose vehicles | `world/vehicles.js` | OBBs tied to the vehicle | Vehicle impulse (`Driving.crash`) | – |
| Grass, ferns and salal under the woods, beach dune grass and shrubs, berry rows | `world/grass.js`, `world/vegetation.js`, `world/beach.js` | None (visual); grass slows through `SURFACES` | – | – |
