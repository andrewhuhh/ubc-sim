# UBC Vancouver tree inventory

The [UBC landscape release](https://github.com/UBCGeodata/ubc-geospatial-opendata/tree/c259a74b3008b902dbce0cdd24b2fb3dbda6d5bb/ubcv/landscape) publishes GPS points, species identifications and partial measurements under [PDDL 1.0](https://opendatacommons.org/licenses/pddl/1-0/). The June 3, 2026 snapshot contains 9,324 records. Observation dates vary and some heights come from 2018 LiDAR. GPS accuracy is unspecified. The [data dictionary](https://github.com/UBCGeodata/ubc-geospatial-opendata/blob/c259a74b3008b902dbce0cdd24b2fb3dbda6d5bb/ubcv/landscape/metadata/ubcv_trees_fields.csv) defines height above ground and two crown diameters in metres. The [generated manifest](tree-inventory.json) pins the revision, source and output checksums, matching tolerances and coverage.

The comparison layer is the existing campus dataset, including © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL, generated planting and the Meta/WRI canopy map under CC BY 4.0. See [existing notices](../THIRD_PARTY_NOTICES.md#canopy-height-data). The UBC dedication applies to the UBC source.

## Reproduce

Run these from the project root with the project's Node dependencies installed. The generated [tree overlay](../src/world/treeinventory.js) ships with the game. The raw download stays in memory.

```sh
node pipeline/trees.mjs
node pipeline/trees.mjs --check
node pipeline/trees-check.mjs
```

Pass a local copy of the pinned GeoJSON as a positional argument to the first two commands for an offline rebuild. Regenerate after replacing `data/campus.json` or changing the parkour routes. If serving precomputed chunks, rebuild them with `node tools/bake-chunks.mjs` after baking the world and terrain. A static development server can run without the optional chunks. Compare the original planting with `?survey=0&baked=0` and the updated planting with `?survey=1&baked=0`.

## What changes

The script projects WGS84 coordinates using the game origin and scales in `campus.json`. It accepts a reciprocal nearest neighbour within 2.5 m only when the next candidate in both directions is at least 0.5 m farther. This removes 66 ambiguous pairs from 1,147 reciprocal pairs. Other exclusions cover dead trees, nonempty status flags, unsupported taxa and a 63 m buffer around parkour lines, including 3 m for the existing clearance adjustment.

The result is 700 candidate matches, 276 in the original tree array and 424 in the canopy layer. Of those, 370 have usable inventory heights and 372 have two usable crown diameters. The median horizontal separation is 1.512 m and the 95th percentile is 2.377 m. Across 26 cells of 250 m with at least ten matches each, the largest mean displacement vector measures 0.863 m. These values describe agreement within the distance filter. They cannot establish absolute accuracy or confirm individual tree identity. No position correction was applied.

Another 239 live inventory points have both dimensions, sit on mapped lawns and are at least 6.1 m from every original candidate. The game appends only those that clear the current roads, activity areas, structures, water and other trees. It requires 2 m of path clearance, 6 m of building clearance and at least 6 m between trunks. New positions are rounded to 0.1 m and never displaced. They are appended after all existing IDs have been assigned.

The five species groups are approximate game silhouettes. Their nominal height uses the UBC value when available, then the canopy map for matched crowns, then the original size logic. Crown width uses the arithmetic mean of the two recorded diameters, with horizontal scale constrained to 0.25–1.7 times the template to limit oversized trunks and colliders. Leaf cards, bark, lean, seasonal colours, trunk diameters and individual branches remain procedural. Both rendering and collision use the same scale through `treeSpec`. The overlay adds no draw pass or extra runtime data service. The generated module is 22,573 bytes, 7,820 bytes with Node gzip in this build.

## Isolated planting check

The test builds the planting plan twice per graphics preset using the source map and terrain, comparing the ordered coordinate hash of every original tree. It also checks the added positions, spacing, clearances, parkour exclusions and nominal height scaling. All four coordinate hashes matched their baselines.

| Preset | Original tree count | Matched after filtering | Additional GPS trees |
| --- | ---: | ---: | ---: |
| Low | 35,114 | 420 | 63 |
| Medium | 38,054 | 498 | 63 |
| High | 43,863 | 673 | 65 |
| Ultra | 43,863 | 673 | 65 |

These are isolated planner counts. The test omits full scene construction, late venue reservations and the building survey. Scene-specific exclusions can change final counts. As with the game's other late plantings, the separately baked phone map may omit the new trees.
