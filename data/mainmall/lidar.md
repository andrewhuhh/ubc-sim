# Main Mall and IKB LiDAR

Contains information licensed under the [Open Government Licence – Metro Vancouver](https://open-data-portal-metrovancouver.hub.arcgis.com/pages/Open%20Government%20Licence).

Source: [Metro Vancouver, Vancouver Area Classified LiDAR 2022](https://www.arcgis.com/home/item.html?id=ebadc167ec38483ab6407f55b90b3415). The publisher reports regional flights from April through September 2022. The date of the individual Main Mall passes is unknown. This is a separate survey from the City of Vancouver’s September 2022 product. The [manifest](lidar.json) lists the exact LAS names, hashes, spatial reference, extent, statistics and packed outputs.

## Reproduce

Run from the repository root with Python 3.13. The browser needs no access to the source archive.

```sh
python -m pip install numpy==2.5.5 pyproj==3.8.0 laspy==2.7.0 scipy==1.18.1
python -B pipeline/mainmall_lidar.py
python -B pipeline/mainmall_lidar.py --check
python -B pipeline/mainmall_lidar.py --validate-only
```

The builder requests the ZIP directory and the four relevant LAS members by HTTP byte range. The archive is 17.73 GB. The selected members require approximately 725 MB of transfer and 1.43 GB of decompressed storage. The clipped NPZ adds 43 MB. Use `--cache PATH` to select a different scratch directory. The default directory `captures/lidar/` is excluded from Git and deployment.

The downloader verifies ZIP entry names, offsets, decompression, CRC and SHA-256. It stops if the server does not support ranges or the revision changes. For an offline build put the four matching, uncompressed LAS files directly in the cache directory. `--check` recomputes the point subset and packed grids, compares with existing outputs and leaves the packed files unchanged. `--validate-only` checks the delivered rasters without the raw data, using file sizes, hashes and mask consistency.

## Coordinates

The LAS headers specify EPSG:3157, NAD83(CSRS) / UTM zone 10N. The publisher names the vertical datum CGVD28GVRD2018. The builder first filters a padded UTM envelope. It then transforms the remaining returns to geographic longitude and latitude with PyProj and uses the existing game projection from `data/campus.json`. The local convention is +X east and +Z south. Absolute Y is metres in the Metro Vancouver vertical datum. Do not directly mix it with a CGVD2013 ground surface. Relative object heights subtract a local ground estimate from the same survey. The nominal 1 m cell spacing does not imply 1 m absolute georeferencing accuracy.

The cutout covers x ∈ [−850, −450) and z ∈ [−990, −430). The row-major grid has 400 columns and 560 rows. The first centre is (−849.5, −989.5). After a bounds check, the linear sample index is `floor(z + 990) * 400 + floor(x + 850)`. All binary files are headerless and little-endian.

| File | Type | Interpretation |
| --- | --- | --- |
| `lidar-ground.bin` | int16 | Ground elevation in centimetres, including interpolated gaps |
| `lidar-height.bin` | uint16 | Maximum observed surface above local ground in decimetres, clamped at zero |
| `lidar-class.bin` | uint8 | Original LAS class of highest retained point, 255 when missing |
| `lidar-flags.bin` | uint8 | Bit mask, 1 ground observed, 2 surface observed, 4 at least two retained returns, 8 nearest measured ground cell over 5 m away |

The four packed files total 1,344,000 bytes. A zero height can denote bare ground or missing data. Test flag 2 first. Class 0 or 1 indicates an unclassified point. The cutout also contains class 2 (ground), 7 (noise) and 8. Class 8 is retained without a semantic reassignment. These data do not explicitly identify trees or buildings.

The local `captures/lidar/points.npz` stores equal-length arrays named `x`, `y`, `z`, `classification`, `intensity`, `return_number` and `number_of_returns`. It preserves all source returns inside the cutout, including noise. Filter class 7 and 18 before deriving surfaces. Use the cached LAS for full source attributes.

## Observations and uncertainties

The crop contains 1,720,898 returns, averaging 7.683 per nominal square metre. It includes 392,649 class-2 bare-earth returns and 2,987 noise returns. After excluding noise, 223,000 of 224,000 cells have a measured upper surface. For each of the 129,313 cells with measured ground, the builder uses the median of all class-2 returns. The remaining 94,687 cells use linear interpolation over the triangulation of ground-cell centres, including the ground concealed by buildings. Outside that convex hull 1,805 cells use nearest-neighbour fill. In 39,659 cells the nearest measured ground cell is over 5 m away.

Estimated terrain spans 78.51–92.76 m above the local vertical datum. The largest observed cell height above that terrain is 73.49 m. Upper surfaces include canopies, rooftops, towers and temporary objects. A single unlabelled high return can raise a cell. Use local neighbourhoods and independent footprints before treating these values as object dimensions. The flags describe evidence availability, not a calibrated uncertainty estimate.
