# Main Mall terraces

Four curved stone ledges cross the sloping lawn west of Ladner Clock Tower. Their visible lengths total about 37 m. The game draws the ledges from fitted measurements and places them on the existing terrain.

| Source | Measurement used |
| --- | --- |
| [City of Vancouver, Orthophoto imagery 2022](https://opendata.vancouver.ca/explore/assets/orthophoto-imagery-2022/) | The 7.5 cm overhead imagery gives the footprint. Hand-picked centreline points identify each ledge, then nearby bright stone pixels give its fitted radius, width and endpoints. |
| [Metro Vancouver, Vancouver Area Classified LiDAR 2022](https://www.arcgis.com/home/item.html?id=ebadc167ec38483ab6407f55b90b3415) | The difference between the median return elevations downslope and upslope gives the local change in lawn height. Classes 7 and 18 were excluded as noise. |

| Ledge, from lowest | Fitted radius (m) | Width (m) | Lawn height difference (m) |
| --- | ---: | ---: | ---: |
| 1 | 7.44 | 0.54 | 0.57 |
| 2 | 9.59 | 0.46 | 0.59 |
| 3 | 16.63 | 0.56 | 0.57 |
| 4 | 22.02 | 0.55 | 0.63 |

The lawn height difference includes the natural slope. Stone tops share a reference slope fitted to the game's terrain across the four graphics presets. Where a preset's simplified ground would hide a top or make it too high to climb, the builder adjusts the lip to meet the grass. Shadows and foliage obscure some edges in the imagery. The joints, bevels and grass behind the stones are approximations. The game loads only the fitted geometry for these terraces.

[Isolated terrace preview](screenshots/main-mall-terraces.png). Reproduce it with `node tools/capture.mjs model=prop:mallterraces --out captures --size 960 --viewport 960x960`. The preview uses a plane fitted to the local slope. Run `node tools/mall-terraces-check.mjs` to check the walkable tops against the terrain on all four presets.

The four-preset check samples 318 approaches per preset. The largest single step was 0.554 m against the 0.60 m walking limit. At 138 matching locations, the median difference between the highest and lowest stone top across presets was 0.049 m, with a maximum of 0.359 m.

Contains information licensed under the [Open Government Licence – Vancouver](https://opendata.vancouver.ca/pages/licence/) and the [Open Government Licence – Metro Vancouver](https://open-data-portal-metrovancouver.hub.arcgis.com/pages/Open%20Government%20Licence).
