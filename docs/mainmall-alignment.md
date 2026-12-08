# Main Mall orthophoto alignment

The original, unshifted mosaic and four game features agree to about a metre at these locations. The planar root mean square difference is **1.02 m**, the median is **0.96 m** and the largest is **1.26 m**. A uniform shift would help some points while worsening others. Ground textures should fade or be masked around hard edges. Allowing 1.5–2 m near curbs, walls and pools is a design suggestion based on this small sample.

## Measurements

Coordinates and distances are in game metres, with positive x east and positive z south. The offset is the photo position minus the rendered game position. The figures show extra decimals for reproducibility. They do not establish centimetre accuracy.

| Ground feature | Orthophoto x, z | Game x, z | Offset x, z | Planar distance |
| --- | ---: | ---: | ---: | ---: |
| Echo Chamber outer circle | −771.91, −787.08 | −772.10, −787.90 | +0.19, +0.82 | 0.84 |
| Frank E. Buck fountain basin | −647.50, −748.29 | −648.26, −747.77 | +0.76, −0.52 | 0.92 |
| Great Trek Cairn paved pad | −659.71, −579.28 | −658.90, −578.70 | −0.81, −0.58 | 1.00 |
| Martha Piper Fountain water rim | −603.65, −475.43 | −602.80, −474.50 | −0.85, −0.93 | 1.26 |

Mean offset was −0.18 m eastward and −0.30 m southward, i.e. 18 cm west and 30 cm north. No control was used to fit an image transform. This is a check of uncorrected photo-to-game registration only. It cannot determine which source causes a particular discrepancy or estimate the absolute accuracy of the whole campus.

## Method and limitations

The [City's official tile service](https://tiles.arcgis.com/tiles/qrcTTRTwUoS8N47o/arcgis/rest/services/Orthophotos_2022/MapServer) publishes a resampled edition of its [June–July 2022 orthophotos](https://opendata.vancouver.ca/explore/assets/orthophoto-imagery-2022/). The game crop is 307.2 × 460.8 m. The acquisition script samples zoom 21 in Web Mercator to a 4,096 × 6,144 north-up raster at 0.075 game metres per pixel. Its JSON records the game bounds and WGS84 extent. The world file uses pixel centres in longitude and latitude. JPEG compression and resampling affect edges. The nominal pixel spacing does not imply the same position accuracy.

I located the landmarks by their approximate game position, inspected the aerial raster and manually marked visible perimeter points on four 426 × 426 pixel windows. The [check script](../pipeline/mainmall_alignment.py) contains the window origins and pixel picks. It fits a circle to each round feature using linear least squares. For the irregular Buck basin it compares the traced basin's polygon centroid to the game's water polygon centroid. These are independent observations of the image, with some judgement in choosing equivalent features.

- [Echo Chamber](../src/landmarks/artworks.js) has a hand-placed offset of −1.2 m, −1.6 m from its map point. The comparison uses the centre players see.
- The [Buck fountain](../src/landmarks/artworks.js) uses a simplified basin outline. The real rim's notch contributes to centroid differences.
- For the [Great Trek Cairn](../src/landmarks/landmarks.js), the centre of the partly shaded octagonal pad approximates the base position. This is the weakest control.
- The [Martha Piper Fountain](../src/landmarks/fountain.js) is centred on the game point. The crop cuts off part of its southern edge, so only the visible arc of the water rim was traced.

These checks sample surface features along the mall. Buildings can appear displaced by perspective, and vegetation can hide surfaces. Construction since 2022 is a separate source of disagreement. Verify additional control points before extending the texture to another neighbourhood.

## Repeat

Run from the project root with Python, NumPy and Pillow. The source imagery stays in the ignored captures directory. The second command checks the decoded pixel hash before reusing the observations. If the imagery changes, review the features and digitize new points as needed.

```sh
python pipeline/mainmall_ortho.py --zoom 21 --step 0.075 --bounds -848 -930 -540.8 -469.2 --output captures/ortho/mainmall75.png
python pipeline/mainmall_alignment.py
```

City of Vancouver. Contains information licensed under the [Open Government Licence – Vancouver](https://opendata.vancouver.ca/pages/licence/). Game map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
