# UBC Simulator

A walkable, stylised UBC Point Grey campus in the browser, in the spirit of [Stanford Simulator](https://stanfordsimulator.com/). Buildings, paths and trees come from OpenStreetMap and the ground from real lidar elevation, so the campus has its real layout and hills.

**Play it at [ubcsim.ca](https://ubcsim.ca).**

![Martha Piper Fountain](docs/screenshots/fountain.jpg)

| | |
| --- | --- |
| ![Main Mall](docs/screenshots/mainmall.jpg) | ![The fountain at night](docs/screenshots/night.jpg) |
| ![Campus map](docs/screenshots/map.jpg) | |

## What you can do

- Walk, climb, bike and drive across about 1,500 buildings and 25,000 trees, from Main Mall down to Wreck Beach.
- Share the campus with 340 students who keep real class timetables, and with other players over chat and proximity voice.
- Fish, farm, forage and race, then sell what you collect.
- Watch the day, weather and seasons change, with lit windows and street lamps at night.

## Run locally

The game loads its map as 512 m tiles cut from `data/`, so bake them once (and again after a data rebuild), then a static server runs the game without the API:

```sh
node tools/bake-world.mjs     # data/world/
python3 -m http.server 8000   # http://localhost:8000
```

Accounts, saves and multiplayer need the Worker API: `npm install && npm run db:migrate:local && npm run dev` serves both on http://localhost:8787. Opening `index.html` from disk doesn't work. See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#running-locally).

## Controls

| Action | Key |
| --- | --- |
| Move / sprint / jump | WASD / Shift / Space |
| Crouch / emotes | C / Ctrl |
| Interact | E |
| Call bike | B |
| Change view | F |
| Inventory / map / phone | I / M / N |
| Chat / voice | T / hold Q |
| Chat command | / |
| Tips guidebook | F2 |
| Settings | Esc |

Every key is rebindable in Settings → Controls. The full list and touch controls are in [docs/CONTROLS.md](docs/CONTROLS.md).

## Contributing

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before adding a feature, and run `node tools/verify.mjs` before opening a PR. [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) covers the local API, URL parameters, checks, multiplayer, rebuilding the map data and deploying.

## Credits

See [Main Mall survey notes](docs/MAIN_MALL.md) for reproduction steps, local preview options and limitations.

Main Mall contains information licensed under the [Open Government Licence – Vancouver](https://opendata.vancouver.ca/pages/licence/) and the [Open Government Licence – Metro Vancouver](https://open-data-portal-metrovancouver.hub.arcgis.com/pages/Open%20Government%20Licence). See [the survey credits](data/mainmall/credits.html).

Survey heights and trees use [UBCGeodata Vancouver Locations and Landscape](https://github.com/UBCGeodata/ubc-geospatial-opendata) under [PDDL 1.0](https://opendatacommons.org/licenses/pddl/1-0/). Stepped roofs adapt [Wang, Nan (2025), *Historically Changed 3D University of British Columbia (UBC) Buildings and Landscapes*, Borealis V1](https://doi.org/10.5683/SP3/QBKO8S), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We reprojected, sampled, clipped and simplified the 2021 building geometry. See [source details](docs/sources.md).

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL). Elevation from the [HRDEM, CanElevation Series](https://open.canada.ca/data/en/dataset/957782bf-847c-4644-a757-e383c0057995), Natural Resources Canada, under the [Open Government Licence - Canada](https://open.canada.ca/en/open-government-licence-canada). Built with [three.js](https://threejs.org/) and [Trystero](https://github.com/dmotz/trystero). Some shaders adapt [glsl-studies](https://github.com/gokayfem/glsl-studies); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Unofficial fan project, not affiliated with the University of British Columbia.
