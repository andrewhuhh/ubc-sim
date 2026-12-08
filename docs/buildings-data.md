# UBC building survey

[Machine-readable provenance and metrics](building-survey.json) · [Generated lookup](../data/building-survey.json) · [Builder](../pipeline/buildings.py) · [Custom model guide](overrides.md)

## Rebuild

Run from the repository root with Python 3.13. Use a virtual environment outside the repository for the pinned Python dependencies. The browser makes no requests to UBC.

```sh
python -m pip install -r pipeline/requirements.txt
python pipeline/buildings.py
python pipeline/buildings.py --check
node tools/bake-world.mjs
```

The first command in the Python builder downloads about 1 MB into memory. To work offline, save the exact GeoJSON from the manifest's source URL outside the repository, then add `--source /path/to/ubcv_buildings.geojson`. Both paths verify the file's SHA-256. The default build and `--region full-campus` recompute the lookup and its manifest. The check mode recomputes and compares both files without writing.

For targeted refreshes use `python pipeline/buildings.py --region main-mall` or `python pipeline/buildings.py --building SHRM`. A building UID such as `VBL10444` also works. These commands require an existing full build. They update selected matches only, preserving the full-campus winner for colliding game IDs. Main Mall selects UBC footprint centroids in the local rectangle x −890…−140, z −1070…−135 m, including the Nest and IKB. It selects 89 rows in this snapshot. Use a full build after any input revision or change removing matches, and before release, to purge old rows and refresh global statistics. Rebake the tiles after changing the lookup.

## Sources and interpretation

- The [old UBC building repository](https://github.com/UBCGeodata/ubcv-buildings) points to its successor. This build uses the [UBC Vancouver Locations release of 4 August 2026](https://github.com/UBCGeodata/ubc-geospatial-opendata/tree/885732d332a20a59143f655c83fb15e1367ebe4d/ubcv/locations), licensed by UBC under [PDDL 1.0](https://opendatacommons.org/licenses/pddl/1-0/). The export includes UBC and neighbourhood buildings. Individual records have varying edit dates. No ground survey precision is claimed.
- See the [UBC data dictionary](https://github.com/UBCGeodata/ubc-geospatial-opendata/blob/885732d332a20a59143f655c83fb15e1367ebe4d/ubcv/locations/metadata/ubcv_buildings_fields.csv). `BLDG_HEIGHT` measures from grade to the highest roof point in metres. The builder rounds to centimetres, preserving a local height independent of vertical datum. The runtime supplies the existing terrain base. Slope and the choice of grade reference can still affect the absolute roof elevation. `MAX_FLOORS` includes basements and is excluded. `CONSTR_TYPE` describes the structure. It cannot establish the visible cladding, and the build retains the simulator's façade choices.
- The [2023 ArcGIS structures layer](https://services2.arcgis.com/NlsizNmbMFiinWw4/ArcGIS/rest/services/Timeslider_UBC_Buildings_WFL1/FeatureServer/0) describes separate structure heights and base elevations. Its [service item](https://www.arcgis.com/sharing/rest/content/items/436d244c43c645e5a035ca46d876c16f?f=pjson) had an empty license field at inspection. No ArcGIS geometries or measurements were copied. The separately sourced roof geometry is handled by `pipeline/roofs.py`.
- The game's [OpenStreetMap-derived polygons](../data/campus.json) remain the plan and collision geometry. Keep [OpenStreetMap attribution and ODbL terms](https://www.openstreetmap.org/copyright) with the data. The public-domain dedication covers the UBC input only.

## Measurement and safeguards

For EPSG:4326 GeoJSON, local x is east and z increases south. The builder uses `x = (lon − origin.lon) × origin.kx` and `z = (origin.lat − lat) × origin.kz`, with the same coefficients as `tools/build_campus_data.py`. The origin is 49.2605° N, 123.2445° W. Projected metres are in the game's local approximation. A zero-distance polygon buffer repairs invalid rings for comparison only. Courtyards and disjoint components survive the spatial join.

A spatial index finds candidate game polygons for each completed source record. The best intersection over union (IoU) must reach 0.60. A perfect match would score 1.0. A game ID can appear more than once, so each key stores the original name, first vertex and coordinate count. A competing eligible match wins over a protected one, with IoU breaking ties. The tile bake checks all those fields on the target polygon. No duplicate geometry is inserted.

Height eligibility additionally requires IoU ≥ 0.70, a single source polygon without designated sub-buildings, a single game polygon with no explicitly pitched roof, and no second game polygon overlapping it by more than 1 m². Filtered cases include raised or partial buildings, marked parking decks, landmarks with custom interiors or shells, the Skyline start and fixed race masts, heights outside 3.5–90 m, and heights allowing less than 2.5 m per mapped above-ground floor. Hand-authored layouts and parking have another guard at runtime.

| Measurement | Result |
| --- | ---: |
| UBC records, complete, complete with a height | 449 / 432 / 431 |
| Distinct matches among completed records | 321 / 432 (74.3%) |
| Height candidates among matched records | 211 / 321 (65.7%) |
| Raw game building records, including small objects and parts | 1,493 |
| Median matched footprint IoU | 0.8279 |
| Median distance between matched footprint centroids | 1.233 m |
| Mean / median absolute difference between candidate and raw game heights | 5.639 / 3.36 m |
| Lookup size with LF line endings | 72,590 bytes |

These are agreement statistics on the selected sample. They do not establish independent positional or vertical accuracy. The [runtime check](survey-runtime.json) applies 208 of the 211 candidates after excluding three parking amenities. Of these 208 buildings, 52 receive a total of 132 raised roof sections. Raw game heights mix tagged, curated and estimated values. Their exact breakdown cannot be reconstructed from the compact game file.

### Height comparison with 2021 roof profiles

Run `python -B pipeline/buildings_compare.py` offline after generating both surveys. This compares all 57 eligible non-parking records with a [2021 roof profile](sources.md) **before** rejecting any tiers for height disagreement. The profiles come from 56 multipatches. The mean absolute difference from the profile top is 4.879 m for raw game heights and 1.544 m for UBC heights. Median differences are 3.00 m and 1.36 m. The number of differences under 3 m rises from 27 to 51. Only buildings with a stable sampled roof band enter this comparison. UBC and the reconstruction may share underlying data, and the patch minimum can differ from grade. This comparison cannot establish a campus-wide error bound.

### Selected landmarks

| UBC building | Code | UBC height (m) | IoU | Survey decision |
| --- | --- | ---: | ---: | --- |
| Gordon B. Shrum Building | SHRM | 32.00 | 0.7869 | Eligible |
| Life Sciences Centre | LSC | 32.00 | 0.9480 | Eligible |
| Civil and Mechanical Engineering Building | CEME | 17.40 | 0.9231 | Eligible |
| Engineering Student Centre | ESC | 7.81 | 0.8987 | Eligible |
| Irving K. Barber Learning Centre | IBLC | 26.87 | 0.8930 | Retain custom shell |
| AMS Student Nest | NEST | 30.15 | 0.6069 | Retain custom parts, IoU against main part only |
| Walter C. Koerner Library | KLIB | 29.28 | 0.7397 | Retain stepped landmark |
| Robert H. Lee Alumni Centre | ALUM | 16.30 | 0.8412 | Retain custom shell |
| UBC Bookstore / NCE | BOOK | 20.98 | 0.7882 | Retain custom shell |
| Student Recreation Centre | SRC | 19.24 | 0.8980 | Retain custom shell |
