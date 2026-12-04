# UBC Simulator

A walkable, stylised UBC Point Grey campus in the browser, in the spirit of [Stanford Simulator](https://stanfordsimulator.com/). Buildings, paths and trees come from OpenStreetMap and the ground from real lidar elevation, so the campus has its real layout and hills.

**Play it at [ubcsim.ca](https://ubcsim.ca).**

![Martha Piper Fountain](docs/screenshots/fountain.jpg)

| | |
| --- | --- |
| ![Main Mall](docs/screenshots/mainmall.jpg) | ![The fountain at night](docs/screenshots/night.jpg) |
| ![Campus map](docs/screenshots/map.jpg) | |

## What you can do

- Walk, sprint, climb and bike across about 1,270 buildings and 20,000 trees, from Main Mall down to Wreck Beach.
- Share the campus with about 340 students who keep real class timetables, and with other players over peer-to-peer multiplayer, chat and proximity voice.
- Fish, farm, forage, play paintball and race, then sell what you collect.
- Watch the day, weather and seasons change, with lit windows and street lamps at night.

## Run locally

It is a static site with no build step:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` from disk will not work, because the game loads ES modules and data files. Accounts need the backend; see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#backend-local-dev).

## Controls

| Action | Key |
| --- | --- |
| Move / sprint / jump | WASD / Shift / Space |
| Interact, ride the bike | E |
| Call bike | B |
| Change view | F |
| Map / phone | M / N |
| Chat / voice | T / hold Q |
| Settings | Esc |

Every key is rebindable in Settings → Controls. The full list and touch controls are in [docs/CONTROLS.md](docs/CONTROLS.md).

## Contributing

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before adding a feature, and run `node tools/verify.mjs` before opening a PR. [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) covers multiplayer, the UI kit, item prices, rebuilding the map data and deploying.

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL). Elevation from the [HRDEM, CanElevation Series](https://open.canada.ca/data/en/dataset/957782bf-847c-4644-a757-e383c0057995), Natural Resources Canada, under the [Open Government Licence - Canada](https://open.canada.ca/en/open-government-licence-canada). Built with [three.js](https://threejs.org/) and [Trystero](https://github.com/dmotz/trystero); weather from [Open-Meteo](https://open-meteo.com/). Some shaders adapt [glsl-studies](https://github.com/gokayfem/glsl-studies); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Unofficial fan project, not affiliated with the University of British Columbia.
