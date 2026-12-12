# OSM coverage

What OpenStreetMap has inside the playable bbox (49.2405, -123.273 to 49.2825, -123.218) and what `data/campus.json` keeps. Regenerate the table with `python3 tools/osm-coverage.py --fetch` (add `--before <old campus.json>` for a Kept before column) after a data rebuild ("Rebuild campus data", which runs `tools/build_campus_data.py --fetch`).

Counts are OSM features with the tag (nodes, ways and relations, the whole bbox including Pacific Spirit and the water), from a fetch on 2026-12-04 against the `data/campus.json` on main. `osm-coverage.py` still reports 0 kept for the families added after it was written (playgrounds, amenities, hydrants, street lamps, masts, kerbs, power) and folds tree rows into scrub; those counts here are taken from `furniture`, `power` and `veg` directly.

| Family | OSM tags | In OSM | Kept | Where it lands, or who owns the gap |
| --- | --- | --- | --- | --- |
| Named sites | amenity=university / college | 6 | 4 | sites (boundary, label, place); colleges that are buildings stay buildings |
| Named sites | amenity=research_institute | 15 | 13 | sites (areas) and pois t=research (field plots); ones inside buildings are skipped |
| Named sites | amenity=school / kindergarten / childcare | 16 | 5 | sites t=school when mapped as an area |
| Named sites | landuse=residential (named) | 25 | 25 | sites t=residence |
| Named sites | landuse=construction | 11 | 3 | ground as areas t=dirt; named ones also sites t=construction with a generated layout |
| Named sites | landuse=farmland / allotments / farmyard | 52 | 52 | areas t=farm; named ones also sites t=farm or research |
| Named sites | landuse=commercial / retail / industrial / civic / religious | 12 | 7 | sites (named only); unnamed ones carry no game meaning |
| Named sites | leisure=nature_reserve, boundary=protected_area | 5 | 2 | sites t=reserve |
| Landuse and leisure areas | landuse=grass / meadow / recreation_ground | 435 | 437 | areas t=grass (includes natural=grassland and the golf course) |
| Landuse and leisure areas | leisure=park / garden | 69 | 69 | areas |
| Landuse and leisure areas | leisure=pitch / stadium / track | 111 | 93 | areas t=pitch/track with `sp` (sport) and `s` (surface); markings, goals, hoops and nets from world/sports.js (soccer, rugby, field hockey, basketball, tennis, pickleball, volleyball, baseball/softball, table tennis, running track); golf and skateboard keep the tag only |
| Landuse and leisure areas | leisure=swimming_pool | 80 | 80 | areas t=pool |
| Landuse and leisure areas | leisure=playground | 22 | 17 | ground as plaza; furniture.playground (centre and size), play equipment from world/amenities.js |
| Landuse and leisure areas | leisure=sports_centre / fitness_station / pitch_area | 31 | 18 | named ones as sites t=sports |
| Art and history | tourism=artwork, historic=* | 59 | 55 | pois (artworks, named monuments and memorials, ruins, inscribed plaques; rendered by landmarks/) |
| Art and history | artist_name / inscription | 32 | 31 | ar / ins on pois |
| Art and history | tourism=information (boards, maps) | 88 | 38 | furniture.board (outdoor boards and maps); named ones also pois t=board |
| Art and history | tourism=viewpoint / museum / attraction | 21 | 18 | pois |
| Street furniture | amenity=fountain | 24 | 24 | pois t=fountain |
| Street furniture | amenity=bench, leisure/amenity=picnic_table | 433 | 419 | furniture (indoor and upper-level ones skipped) |
| Street furniture | amenity=bicycle_parking | 332 | 283 | furniture.rack (sheds, lockers and areas skipped) |
| Street furniture | amenity=waste_basket / recycling / waste_disposal | 125 | 123 | furniture |
| Street furniture | emergency=phone | 53 | 48 | furniture.sos, blue light from landmarks/sites.js |
| Street furniture | amenity=drinking_water | 7 | 7 | furniture.water |
| Street furniture | amenity=post_box / vending_machine / telephone / bicycle_repair_station | 37 | 36 | furniture |
| Street furniture | amenity=toilets / bicycle_rental / car_sharing / parking_entrance | 84 | 59 | furniture.toilets (kiosks) and furniture.mobi (docks with capacity), world/amenities.js; furniture.carshare (size: 1 Modo, 2 Evo) and furniture.parkade (size: clearance in cm) drawn by world/parking.js |
| Street furniture | emergency=fire_hydrant / defibrillator / fire_service_inlet | 98 | 79 | furniture.hydrant (pillar hydrants), world/amenities.js; the rest not kept |
| Street furniture | highway=street_lamp | 236 | 225 | furniture.lamp, placed by world/lamps.js; generated road lamps and residential street lights (world/streetlights.js) skip spots within 15 m (`REAL_GAP`) of a real one |
| man_made | man_made=flagpole | 6 | 6 | pois |
| man_made | man_made=tower (observation, cooling, test) | 4 | 3 | pois t=tower (named nodes; the searchlight towers are modelled in landmarks/northshore.js) |
| man_made | man_made=mast / surveillance / street_cabinet / manhole | 120 | 66 | furniture.mast (lighting and communication masts with height), world/amenities.js; furniture.cabinet (5) and furniture.manhole (20), world/utilities.js; surveillance not kept |
| man_made | man_made=monitoring_station / chimney / water_works / other | 32 | 0 | not kept; monitoring stations stop the generated Totem Field station |
| Buildings | building / building:part | 1508 | 1493 | buildings (parts split, underground skipped) |
| Buildings | named buildings | 489 | 478 | buildings n |
| Buildings | building:levels | 244 | 251 | buildings l (and H) |
| Buildings | height | 367 | 1493 | buildings H (from height, else levels, else size) |
| Buildings | roof:shape / colour / material | 59 | 65 | buildings rs, rc, rm |
| Buildings | ubc:building_num | 364 | 362 | buildings no |
| Metadata | addresses (addr:street) | 1024 | 381 | ad on buildings, pois, sites (shops keep none) |
| Metadata | operator | 520 | 37 | op (most operators sit on furniture, parking and transit, not kept) |
| Metadata | website | 213 | 89 | w |
| Metadata | description | 48 | 13 | d |
| Metadata | alt_name / short_name / loc_name / official_name | 109 | 31 | alt |
| Metadata | start_date | 41 | 36 | sd |
| Entrances | entrance=* | 337 | 337 | entrances {kind: [x, z, ...]} |
| Paths | highway=footway / path / cycleway / pedestrian / steps / track | 3530 | 3448 | roads t=path/steps (split at the coast, tunnels and indoor corridors skipped) |
| Paths | surface (non-plain) | 750 | 731 | roads s (asphalt and concrete left implicit) |
| Paths | lit / tactile_paving / incline | 1835 | 0 | not kept |
| Barriers | barrier=bollard | 138 | 135 | furniture.bollard |
| Barriers | barrier=fence / wall / gate / retaining_wall / chain | 282 | 0 | not in campus.json; fences, walls and hedges inside residential zones go to data/lots.json (tools/build_lots.py) |
| Barriers | barrier=hedge | 101 | 100 | veg.hedges (polyline and height), drawn by world/vegetation.js |
| Barriers | barrier=kerb | 627 | 626 | furniture.kerb (size: 0 flush, 1 lowered, 2 raised, 3 rolled, +10 with tactile paving), drawn at the nearest road edge by world/kerbs.js; suburban kerb runs (world/streets.js) already break at crossings |
| Vegetation | natural=tree | 933 | 25805 | trees (OSM trees plus scattered wood and park trees); species/genus tags (106 trees) set the species index, the rest are picked in world/trees.js |
| Vegetation | natural=tree_row / shrubbery / scrub / wetland | 54 | 35 | areas t=scrub; the 14 tree rows become veg.trees crowns every 7 m along the line (vegetation build) |
| Other | power=* | 125 | 105 | power.l (17 line and minor_line ways), power.s (4 substations), furniture.pole (78) and furniture.transformer (6); drawn by world/utilities.js as poles, wires, substations and transformers |
| Road control and road attributes | highway=traffic_signals | 39 | 13 | ctl.sig: signal nodes grouped into junctions (kept counts junctions) with their legs; HAWK and mid-block signals go to ctl.ped |
| Road control and road attributes | crossing=traffic_signals / pedestrian_signals | 97 | 59 | ctl.ped (pedestrian signal heads) |
| Road control and road attributes | highway=stop | 220 | 213 | ctl.stop, headed by direction (all-way flag from stop=all) |
| Road control and road attributes | highway=give_way | 17 | 16 | ctl.give, headed by direction |
| Road control and road attributes | highway=crossing, crossing=*, crossing:markings | 1224 | 737 | ctl.walk with the marking style (crossings on footways only are not kept) |
| Road control and road attributes | oneway / junction=roundabout | 499 | 423 | roads o (1 along the line, -1 against) |
| Road control and road attributes | lanes | 465 | 466 | roads l |
| Road control and road attributes | maxspeed | 334 | 328 | roads v (km/h) |
| Road control and road attributes | turn:lanes / bus:lanes | 113 | 109 | roads tf/tb turn arrows per lane, bl bus lanes on one-ways |
| Road control and road attributes | parking:both / left / right | 188 | 0 | not kept here (tagged parking lanes feed parked cars, --vehicles) |
| Road control and road attributes | cycleway / cycleway:left / right / both | 411 | 245 | roads c: painted and shared cycle lanes by side (separate tracks are their own paths) |
| Road control and road attributes | traffic_calming=* | 153 | 87 | ctl.calm: humps, bumps, cushions and tables on road nodes (ones tagged on footway ways are not kept) |
| Road control and road attributes | traffic_sign=maxspeed | 16 | 16 | ctl.speed: speed limit signs on the nearest road, facing the traffic on their side |
| Road control and road attributes | highway=turning_circle / mini_roundabout | 15 | 0 | not kept |
| Road control and road attributes | highway=speed_camera, railway=level_crossing / crossing | 0 | 0 | none in the bbox |

## Named places without footprints

- **Saint John's College** is `landuse=construction` in OSM with no buildings: the college was decommissioned and demolished for UBC's Lower Mall Precinct student housing, with construction from fall 2026 ([SHCS](https://shcs.ubc.ca/news-updates/st-johns-college-decomissioning-and-demolition/), [BC Gov](https://news.gov.bc.ca/releases/2024PSFS0036-001343)). So it is a construction site in the game, not invented college buildings: hoarding along the boundary with gaps where paths cross, a tower crane, site trailers, a container and a gravel pile.
- **Totem Field Research Station** is `landuse=farmland` with only Totem Field Studios inside. It is open research plots with the UBC Climate Station, so it gets a climate station (mast, Stevenson screen, fenced enclosure), a tool shed and corner stakes for up to ten trial plots.
- Every named site gets its boundary on the map (dashed outline for colleges, residences, campuses, schools, research and construction sites), a place entry (Map search and hover), the location readout ("Saint John's College · Construction site") and an in-world label.

Generated layouts are rebuilt on every data build and only for named construction and research sites of at least 2,500 m² where OSM buildings cover under 5% of the site and no water lies inside. Every piece is placed clear of OSM buildings and paths, so a footprint added to OSM later replaces the generated content on the next rebuild. Generated sites carry `g: 1`.

## Schema

Additions to `data/campus.json`. Every key is optional unless noted, and coordinates are metres in the world frame like the rest of the file.

### Metadata keys (buildings, pois, sites)

| Key | OSM tag |
| --- | --- |
| `ad` | `addr:housenumber` + `addr:street` ("2111 Lower Mall") |
| `op` | `operator` |
| `alt` | `alt_name`, else `short_name`, `loc_name`, `official_name` |
| `d` | `description` (160 characters at most) |
| `w` | `website` / `contact:website` |
| `sd` | `start_date` |
| `ar` | `artist_name` / `artist` |
| `ins` | `inscription` (160 characters at most) |
| `ma` | `material` |
| `no` | `ubc:building_num` |

Buildings already carried `n` name, `H` height, `m` min height, `k` kind, `l` levels, `rl` roof levels, `rh` roof height, `rs` roof shape, `mt` material, `c` colour, `rc` roof colour, `rm` roof material, `a` amenity. `H` is measured where `tools/data/heights.json` has the building (`tools/build_heights.py`), and `ih`, set on towers measured much taller than their estimate, caps the height its generic interior's levels fill.

### `sites`: named areas

`[{ n, t, k, x, z, r, p, h?, ...meta, g?, gen?, fl?, fh? }]`, largest first.

- `n` name, `k` the OSM tag that made it a site (`landuse=construction`).
- `t` kind: `campus`, `college`, `research`, `school`, `health`, `worship`, `construction`, `residence`, `commercial`, `industrial`, `civic`, `farm`, `reserve`, `park`, `sports`, `historic`.
- `x`, `z` label point (inside the outline), `r` half the bounding-box diagonal in metres.
- `p` outline `[x, z, ...]`, `h` holes, as in `areas`.
- `g: 1` when the site has generated content, in `gen`:
  - `hoard`: hoarding polylines `[[x, z, ...], ...]`.
  - `items`: `[[kind, x, z, yaw], ...]` with kind `crane`, `trailer`, `container`, `pile`, `station`, `shed` or `stake`.
- `fl`, `fh`: storeys and height of a construction site's structure when its tags give them (a topped-out frame, drawn by `landmarks/sites.js`).

### `pois`: new kinds

Besides the metadata keys, `pois` gains `research` (named research plots outside buildings, with `op` and `w`), `board` (named information boards), `ruins`, `tower` and `plaque` (unnamed plaques with an `ins`). Boards are drawn by the street furniture and plaques by `landmarks/artworks.js`; research plots get a sign post.

### `entrances`

`{ kind: [x, z, ...] }`, kind being OSM's `entrance` value (`main`, `yes`, `service`, `exit`, `staircase`, ...).

### `stalls`: parking bays

Runs of marked bays from the vehicle build (`--vehicles`), `[x0, z0, along, n, back, kind, ...]`: the first bay's centre, the run's heading in degrees (x = sin, z = cos), the bay count, the heading from a bay's centre to its back (the wheel stop end), and `kind` 0 for 2.7 × 5.2 m bays or 1 for 6.4 m parallel spaces. Every lot car in `vehicles.car` stands on one of these bays; the main build carries the key over like `vehicles`.

### Pitch sports

`areas[].sp`: the OSM `sport` on `pitch` and `track` areas (`tennis`, `soccer;rugby`, ...), and `areas[].s` their `surface`. Thunderbird Stadium's field is drawn by `landmarks/landmarks.js`, every other pitch by `world/sports.js`.

### Road surfaces

`roads[].s`: the OSM `surface` when it isn't plain paving (`paving_stones`, `dirt`, `wood`, `gravel`, `fine_gravel`, `compacted`, `ground`, `grass`, `sett`, ...). Missing means asphalt or concrete.

### Road attributes

`roads[].o` one-way (1 along the line, -1 against it; also set by `junction=roundabout`), `l` lanes, `v` maxspeed in km/h, `c` cycle lanes `[left, right]` of the line (0 none, 1 painted lane, 2 shared lane; plain `cycleway=*` is both sides, or the traffic side of a one-way), `tf`/`tb` turn arrows per lane from the left for the forward and backward direction (1 left, 2 through, 4 right, summed; 0 none), `bl` `[lane count, bus lane indices from the left]` on one-ways from `bus:lanes`, `pk` the sides of a one-way with a parking lane (`parking:*` / `parking:lane:*`). Only on `t: 'road'`. `w` is the carriageway's width: the class width (`ROADS` in `build_campus_data.py`), except on a one-way, which takes its lanes (3.4 m each, bus lanes among them), 1 m of gutters, 1.8 m a painted bike lane and 2.4 m a parking lane (`osm_control.carriageway`) when that is narrower, with the class width it replaced in `cw`. OSM maps a divided road as two one-way ways, so the class width on each half covered the median and the sidewalks. Where UBC's measured road outlines cover a road (UBC Geodata `ubcv_landscape_hard`, `Road`, less the game's parking areas), `tools/road_fit.py` replaces both: `w` is the median carriageway width across it every 4 m and its points move to the measured centre (shared points by the least-squares move that suits every road through them, or not at all when those roads disagree), with `ctl` and the cars parked on it moving too; `roadfit` at the top level records the fit. Anything that asks what kind of road it is (street or service road, arterial, residential) reads `cw || w`; anything that asks where the edge is reads `w`. `ctl` widths are the drawn `w`.

`trees[]` inside `veg.survey` (a bitmap of `cell` m cells from `x0`, `z0`, `w` by `h`, bits little-endian; `tools/survey_trees.py`) are UBC's surveyed campus trees, `[x, z, scale, conifer, species, crown, 1]`: species by genus, scale the measured height over the species' (or its taxon's median), crown the measured crown radius over the species', and the trailing 1 marks a tree `world/trees.js` draws at its measured size. Nothing generates trees in that area (`world/survey.js`). `world/lanepaint.js` paints `c`, `tf`/`tb` and `bl`. The traffic plan (`world/trafficplan.js`) routes against a one-way only as a last resort, keeps the right lane of a one-way and the inner lane of a multi-lane half, and caps its speed at the limit.

### `ctl`: road control

Every node in `ctl` sits on a drivable road. A heading `hx, hz` is the unit direction of the traffic the node controls (from `direction` / `traffic_signals:direction`, else towards the nearer junction); a road direction `ux, uz` is the road's tangent at the node; `w` is that road's width.

- `sig`: `[{ x, z, id, legs }]`, one per signalled junction. OSM maps one signal node per approach a little before the junction, so each node is followed along its heading to the next junction within 60 m, and junctions within 30 m (divided carriageways) are grouped. `x, z` the group's centre, `id` from the lowest junction node id (seeds the phase), `legs` `[[ax, az, ux, uz, w, in], ...]`: every road leaving the group from junction node `ax, az` in direction `ux, uz`, with `in` 1 when traffic comes into the junction on it (0 for the outgoing side of a one-way).
- `ped`: `[x, z, ux, uz, w, ...]` pedestrian signal crossings (`crossing=traffic_signals` / `pedestrian_signals`, HAWK beacons and signal nodes with no junction ahead).
- `stop`: `[x, z, hx, hz, all, ...]`, `all` 1 for `stop=all`. A stop on a junction node with no direction becomes one stop per incoming leg, 6 m out.
- `give`: `[x, z, hx, hz, ...]`, the same for `give_way`.
- `walk`: `[x, z, ux, uz, w, m, ...]` crossings on roads, `m` the marking from `crossing:markings` (else `crossing`): 0 none, 1 zebra, 2 two lines, 3 ladder, 4 coloured surface, 5 dashed lines.
- `calm`: `[x, z, ux, uz, w, k, ...]` traffic calming on road nodes, `(ux, uz)` along the road, `k` 1 hump, bump or cushion, 2 table (a raised crosswalk).
- `speed`: `[x, z, hx, hz, v, ...]` speed limit signs (`traffic_sign=maxspeed` with a numeric `maxspeed`, `v` km/h). A sign off the road is moved to the nearest road point within 30 m and faces the traffic on its side of the road.

A full rebuild (`--fetch`) fetches every tag the furniture refresh does, so one run produces the whole file. `node tools/data-check.mjs` fails when a rebuilt `campus.json` loses a top-level key or furniture kind that `origin/main` has, or keeps under 80% of one.
