# UBC Simulator

A walkable, stylised UBC Point Grey campus in the browser, in the spirit of [Stanford Simulator](https://stanfordsimulator.com/). Every building, path, field and fountain comes from OpenStreetMap, so the campus has its real layout and building names.

## Play

It is a static site with no build step. Serve this folder and open it:

```sh
cd ubc-simulator
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` straight from disk will not work, because the game loads ES modules and `data/campus.json`.

## What is in it

- About 1,230 buildings extruded from OSM footprints and heights, with lit windows at night.
- Roads, paths, fields, gardens, beaches, ponds and the coastline, plus roughly 17,000 trees (OSM trees, with Pacific Spirit forest and parks filled in).
- Walk, sprint, jump and climb buildings; ride or summon a bike; swim if you go over the cliff at Wreck Beach.
- Third-person, wide, drone and first-person cameras, a minimap, and a full map with search and teleport.
- Live Vancouver time and weather from Open-Meteo (it is usually raining), with menu overrides.
- A fountain hop speedrun from Martha Piper Fountain to the MOA reflecting pool, with a saved best time.
- Fun mode, character customisation, and controls that mirror Stanford Simulator.

The online pieces of the original (sign-in, campus chat, notes, tag) need a backend and are not included.

## Controls

| Action | Key |
| --- | --- |
| Move | W A S D |
| Sprint | Shift |
| Jump / climb | Space (hold it against a wall to climb) |
| Get on / off bike | E |
| Call bike | B |
| Next view / swap shoulder / first person | F / Q / V |
| Map / minimap north-up | M / Y |
| Fountain hop | H (hold to give up) |
| Settings | Esc |
| Show FPS | Backtick |

## Rebuilding the map data

`data/campus.json` is generated from an Overpass export by `tools/build_campus_data.py`:

```sh
cd ubc-simulator
uv run --with shapely tools/build_campus_data.py --fetch
```

`--fetch` downloads a fresh export to `tools/osm-export.json` (ignored by git) using `tools/query.overpassql`. Without it, the script reuses the existing export.

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the ODbL. Rendering by [three.js](https://threejs.org/) (MIT, vendored in `vendor/`). Weather from [Open-Meteo](https://open-meteo.com/). Unofficial fan project, not affiliated with the University of British Columbia.
