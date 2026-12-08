# Campus data and roof reconstruction

The [machine-readable manifest](../pipeline/sources.json) separates downloaded sources, inherited layers, and candidates. Its dates describe the source or catalogue, not the game's build date. Measurements below refer to the repository's Point Grey extract. They do not establish survey-grade accuracy.

## Rebuild the roof layer

Run from the project root with Python 3.13. The provided JSON already contains the candidates, so a normal world bake needs no GIS software or network access.

```sh
python -m pip install -r pipeline/requirements.txt
python pipeline/roofs.py
python pipeline/roofs.py --validate-only
node tools/bake-world.mjs
```

The first full reconstruction downloads a 79,960,853-byte ZIP into the operating system's temporary folder and checks the pinned SHA-256. Use `--archive PATH.zip` to reuse a local copy. To update specific building IDs, run `python pipeline/roofs.py --id 2116 --id 7234` and bake again. This refreshes all matching ID variants, retaining other saved records. Use a full rebuild after changing the campus coordinate frame. `--output PATH.json` writes a separate test record set. Offline validation checks identifiers, profile agreement, survey coverage, containment, holes and inter-tier overlap.

### Credit and use

[Wang, Nan (2025), *Historically Changed 3D University of British Columbia (UBC) Buildings and Landscapes*, Borealis V1](https://doi.org/10.5683/SP3/QBKO8S), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This project reprojects, samples, clips and simplifies the published 2021 MultiPatch model. The [repository metadata](https://borealisdata.ca/api/datasets/:persistentId/?persistentId=doi:10.5683/SP3/QBKO8S) and the author's [README](https://borealisdata.ca/api/access/datafile/898251) license the published dataset for reuse. The original UBC LiDAR has separate ownership and its academic use is described in the README. No raw UBC point cloud, imagery, report, or presentation is redistributed.

The polygons used for clipping and the existing roads, paths and many objects come from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Retain that attribution, the adapted-data credit and the applicable share-alike and database access obligations when distributing a derivative database. The geodata licences do not grant rights in the simulator code, third-party photographs, or university marks.

### How geometry is derived

1. The 434 records are untextured multipatches. One can cover several buildings. The published README lists EPSG:26910, while the actual `building_2021.prj` specifies NAD83(CSRS) / UTM zone 10N and CGVD2013 height in metres. The script uses the file definition (EPSG:3157 horizontally), converts to longitude and latitude and applies the existing origin, east-positive x and south-positive z scales. The DBF has no building-height field. The projection's absolute Z values never become building heights.
2. Use the planar lower ring for matching and subtract the patch minimum elevation. This base can sit below local grade, especially on a slope. Each deck and top estimate is relative to that base. Rasterize the highest intersecting triangle at each cell centre on a 1.5 m grid aligned with the longest footprint edge. Require the lower ring to cover at least 80% of a valid game footprint and the mesh to supply usable elevations at 88% of interior samples. Skip explicit non-flat roofs and footprints under 100 m².
3. Fit the dominant roof band and require at least 32% of samples near that level. Reject multi-level and noisy profiles that lack a stable deck. Group elevated cells, retain broad structures over 1.35 m above the deck, clip them at least 0.65 m inside the shell before rounding and reject invalid or overlapping polygons. Each surviving group is represented by a flat tier at the median rise. Eight tiers per building and 40 vertices per outline are upper bounds. Small vents, exact slopes and roof materials are unresolved.
4. In `data/roof-survey.json`, a key combines the game ID with the first x,z coordinate because IDs can repeat. Each entry in `buildings` stores pairs of rise in metres and a flattened x,z contour. The matching `profiles` entry contains the zero-based source row, base-relative deck and top, lower-ring overlap divided by game footprint area, and valid interior sample fraction. These are extraction diagnostics.
5. [The bake](../tools/campus-survey.mjs) keeps approved UBC height matches and filters disagreement between the two surveys. A custom model takes precedence. The highest approved UBC roof point remains the overall target, with the largest tier rise subtracted from the deck. Authored geometry and other gameplay constraints may suppress further changes.

The checked extract produced **334 candidate tiers across 157 of 1,493 game footprints**, from 127 distinct source patches. The median overlap fraction was **98.9%**, and median valid interior sample coverage was **100%**. These selection statistics cannot establish independent error rates. On the inspected stock bake, 53 footprints passed the additional height filters, yielding 133 tiers. The [runtime check](survey-runtime.json) then reports 52 active footprints and 132 tiers after applying the game's own exclusions. The bake logs the current candidate counts. A sampled tier exists for the Irving K. Barber Learning Centre and a section of the Nest, but those authored landmarks keep their own geometry. No roof detail from the 2021 survey should be assigned to a later replacement building without a separate check.

## Other layers and options

| Source | Decision and evidence |
| --- | --- |
| [UBCGeodata](https://github.com/UBCGeodata/ubc-geospatial-opendata) | Pinned PDDL sources for [building envelopes and maximum heights](building-survey.json) and the [campus tree inventory](tree-inventory.json). The older [ubcv-buildings](https://github.com/UBCGeodata/ubcv-buildings) is archived and was last pushed in 2019. |
| [UBC building structures](https://services2.arcgis.com/NlsizNmbMFiinWw4/ArcGIS/rest/services/Timeslider_UBC_Buildings_WFL1/FeatureServer/0) | The service reported 754 polygon records, with BLDGHEIGHT, BASEELEV, VBST_UID, construction status and demolition year. Data edits date to July 2023. [ArcGIS item metadata](https://www.arcgis.com/sharing/rest/content/items/436d244c43c645e5a035ca46d876c16f?f=json) describes 2021 LiDAR-derived sections but has blank licence terms. Restricted to schema evaluation here. |
| [Natural Resources Canada HRDEM](https://open.canada.ca/data/en/dataset/957782bf-847c-4644-a757-e383c0057995) | Existing [terrain builder](../tools/build_terrain.py) uses the 2 m DTM mosaic under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada). Its smoothed 4.75 m local grid is unsuitable for individual curbs. A surface model would include trees and buildings. |
| [High Resolution Canopy Height Maps by WRI and Meta](https://registry.opendata.aws/dataforgood-fb-forests/) | The inherited vegetation builder samples a roughly 1 m model under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Predicted crown peaks can differ from surveyed trunk locations. |
| [City of Vancouver 2022 LiDAR](https://opendata.vancouver.ca/explore/assets/lidar-2022/) | A spatial query around IKB returned tile 481000_5457000. Classified LAS, mean 49 points/m² per publisher. Check CGVD28GVRD against CGVD2013 before any elevation fusion. No tiles incorporated. |
| [Metro Vancouver 2022 LiDAR](https://www.arcgis.com/home/item.html?id=ebadc167ec38483ab6407f55b90b3415) | Used for Main Mall. Four LAS files in EPSG:3157, CGVD28GVRD2018. Ground and upper surfaces were gridded at 1 m for terrain corrections, tree checks and masks. See [reproduction and licence](../data/mainmall/lidar.md). |
| [City of Vancouver 2022 orthophotos](https://opendata.vancouver.ca/explore/assets/orthophoto-imagery-2022/) | Main Mall uses the City's [2022 tile service](https://tiles.arcgis.com/tiles/qrcTTRTwUoS8N47o/arcgis/rest/services/Orthophotos_2022/MapServer), sampled onto the game grid at 7.5 cm. It covers ground and roof surfaces only. See [alignment](mainmall-alignment.md) and the [Open Government Licence – Vancouver](https://opendata.vancouver.ca/pages/licence/). |
| [UBC Campus Maps](https://planning.ubc.ca/about-us/campus-maps) and [3D Educational Resources](https://3dlearning.ubc.ca/) | Useful for planning and visual checks. No campus-wide textured GLB with verified game redistribution rights was identified. Do not infer game rights from a public viewer or public map. |

## Landmark checks

These sources identify locations and architectural cues. No reference photographs or logos were copied. They do not verify individual procedural window positions, colours or cladding dimensions.

| Place | Location and reference |
| --- | --- |
| Irving K. Barber Learning Centre | [1961 East Mall](https://rbsc.library.ubc.ca/). Preserve the [original stone library core and newer additions](https://ikblc.ubc.ca/spaces/building-history-and-highlights/). |
| AMS Student Nest | [6133 University Boulevard](https://www.ams.ubc.ca/your-building/). [Builder's account](https://www.bird.ca/project-experience/project/the-ams-student-nest-at-university-of-british-columbia/) describes five storeys and the interior timber nest. |
| Robert H. Lee Alumni Centre | [6163 University Boulevard](https://alumnicentre.ubc.ca/visit-us/), near the Nest. |
| Gordon B. Shrum Building | [6088 University Boulevard](https://med-fom-mednet.sites.olt.ubc.ca/files/2026/01/Shrum.pdf). [UBC confirmed the 2025 opening](https://news.ubc.ca/2025/04/ubc-opens-gordon-b-shrum-biomedical-engineering-building/) of the School of Biomedical Engineering's home. [Five storeys around an atrium](https://ubcproperties.com/project/school-of-biomedical-engineering-sbme/), replacing Copp. |
| Life Sciences Centre | [2350 Health Sciences Mall](https://med-fom-mednet.sites.olt.ubc.ca/files/2026/01/Life-Sciences-Centre.pdf). |
| Walter C. Koerner Library | [1958 Main Mall](https://koerner.library.ubc.ca/). |
| UBC Bookstore | [6200 University Boulevard](https://archives.library.ubc.ca/explore-ubc-archives-online/campus-history/campus-buildings/bookstore/). The archive describes the original concrete and glass building. Check [later changes](https://planning.ubc.ca/ubc-bookstore) separately. |
| Student Recreation Centre | [6000 Student Union Boulevard](https://recreation.ubc.ca/home/contact-us/). Recreation Centre North is a separate facility at 6140. |
| Rose Garden, Main Mall and University Boulevard | [The north end of Main Mall is south of the Rose Garden and Flag Pole Plaza](https://planning.ubc.ca/about-us/film-outdoor-events-outdoor-signage/location-library/main-mall). [Martha Piper Plaza](https://planning.ubc.ca/about-us/film-outdoor-events-outdoor-signage/location-library/martha-piper-plaza) anchors the boulevard crossing. |
| Engineering Student Centre | [2335 Engineering Road](https://learningspaces.ubc.ca/buildings/engineering-student-centre-esc/), one specific reference point within the engineering precinct. |
