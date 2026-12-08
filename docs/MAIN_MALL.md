# Main Mall survey

The campus pass adds 208 matched building heights and 132 raised areas on 52 roofs. The Main Mall pass uses Metro Vancouver LiDAR and City of Vancouver orthophotos from 2022. [Credits](../data/mainmall/credits.html) · [Sources](../pipeline/sources.json) · [Footprint matching](buildings-data.md) · [Rooftops](sources.md) · [Trees](landscape.md)

## Preview

Normal builds use the checked-in survey layers. No GIS tools, raw scans or third-party imagery requests are required at runtime. For a static preview, run these commands from the repository root.

~~~sh
npm ci
node tools/bake-world.mjs
python -B pipeline/preview.py
~~~

Open the [clock lawn](http://127.0.0.1:8000/?net=local&visit=steps&choose=1&autostart&weather=clear&time=14&season=summer). Other local starts include `visit=fountain` (IKB), `visit=koerner` and `visit=mall`. Visit overrides only apply to local play. For multiplayer keep every client on the same map settings.

| Parameter | Effect |
| --- | --- |
| `relief=0` | Disable the terrace, crown, roof and façade pass. Keep the earlier aerial and terrain work. |
| `mall=0` | Disable the Main Mall layers while keeping the wider campus survey. |
| `survey=0&baked=0` | Disable survey layers and build locally without cached chunks. |
| `choose=1` | Show the graphics selector again before loading for a returning player. |

[Terrace and library captures](comparison/relief/preview.jpg) · [Tree and roof captures](comparison/relief/landscape.jpg). The left column shows the earlier prototype with the aerial layer already enabled. The right column adds 3D relief. Both sides use fixed cameras and weather. These development captures predate the rebase onto main.

## Measurements and limits

- The 400 × 560 m clip contains 1,720,898 LiDAR returns. After vertical alignment, the residual grade modifies the existing terrain. Aerial colour covers about 307 × 461 m. The 7.5 cm pixel spacing describes image sampling. [Four landmark checks](mainmall-alignment.md) gave about 1 m horizontal RMS error. Occlusion and terrain simplification limit precision.
- Four stone arcs were traced from the orthophoto. LiDAR profiles give terrace rises of 0.57–0.63 m. The walkable steps account for the existing slope. [Terrace profiles](relief-steps.md).
- 304,392 filtered returns inform 386 broadleaf crown shapes. Near and middle-distance foliage share instance pools. Trunks keep their game positions and collision IDs. Branch connections and leaves are procedural. [Crown method](relief-trees.md).
- For 12 building records, 127,233 single returns support the decks and 48 raised roof patches. The extraction uses height modes, one-metre cells aligned with the longest wall and connected regions of at least 9 square metres with at least 30 supporting returns. Rendering and collision use the same rings. The existing entrances and the authored IKB core remain in place. [Fit statistics](relief-buildings.json).
- [IKB and Koerner](relief-facades.md) use geometry informed by credited photographs. Proportions, glazing and masonry are estimates. The game materials contain no photographic façade pixels.

## Graphics

The first name screen and Display settings share one saved preset. Eco uses Low's baked geometry, reduces the pixel budget, traffic and vegetation range, and skips the aerial texture. Low, Medium and High use 30, 15 and 7.5 cm aerial textures. Ultra uses the High texture. The renderer falls back to smaller textures when necessary.

Eight-camera development samples used Chrome 158 on an RTX 3090 at 1440 × 900. Triangle counts are medians. WebGL texture estimates exclude buffers and render targets. These short samples cannot establish frame rates on integrated GPUs.

| Preset | Drawing buffer | Texture MiB | Triangles per frame |
| --- | --- | ---: | ---: |
| High | 1440 × 900 | 560.5 | 1,455,490 |
| Medium | 1440 × 900 | 431.8 | 794,888 |
| Low | 1131 × 707 | 253.4 | 724,421 |
| Eco | 848 × 530 | 216.2 | 672,440 |

## Optional rebuild

Use Node 24 and Python 3.13. The GIS scripts download open geodata and cache raw inputs under the ignored captures folder. Regenerate the terrain and chunks after changing grade. Refit roofs and crowns after changing footprints or tree placement.

~~~sh
python -m pip install -r pipeline/requirements.txt
python -B pipeline/mainmall_lidar.py
python -B pipeline/mainmall_ortho.py --zoom 21 --step 0.075 --bounds -848 -930 -540.8 -469.2 --output captures/ortho/mainmall75.png
python -B pipeline/mainmall_surface.py
node tools/bake-world.mjs
node tools/bake-terrain.mjs
node tools/bake-chunks.mjs --check
python -B pipeline/mainmall_trees.py
python -B pipeline/mainmall_lidar.py --validate-only
python -B pipeline/mainmall_alignment.py
python -B pipeline/mainmall_trees.py --check
node pipeline/mainmall_check.mjs
node pipeline/multiplayer-check.mjs
node tools/verify.mjs arch-check prices-check survey-check near-cells-check pin-check collide-check data-check collider-check
node pipeline/relief_footprints.mjs
python -B pipeline/relief_buildings.py
python -B pipeline/relief_steps.py
python -B pipeline/relief_trees.py
node pipeline/relief_steps_check.mjs
node pipeline/library_geometry.mjs
node pipeline/relief_quality_check.mjs
node tools/verify.mjs
~~~

To capture the two relief variants in Chrome, run `node pipeline/benchmark.mjs relief-before` and then `node pipeline/benchmark.mjs relief-high`. The second run compares its camera transforms against the first.

Contains information licensed under the [Open Government Licence – Vancouver](https://opendata.vancouver.ca/pages/licence/) and the [Open Government Licence – Metro Vancouver](https://open-data-portal-metrovancouver.hub.arcgis.com/pages/Open%20Government%20Licence).
