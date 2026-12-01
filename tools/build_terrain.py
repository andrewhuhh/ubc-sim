"""Sample a bare-earth DEM onto the game's local metre grid and write data/terrain.bin.

Usage (from the ubc-simulator directory):
    uv run --with shapely --with rasterio --with scipy tools/build_terrain.py

Source: NRCan High Resolution Digital Elevation Model (HRDEM) mosaic, 2 m DTM, CanElevation series,
read straight from its cloud-optimized GeoTIFF. Open Government Licence - Canada.
"""

import argparse
import gzip
import json
import struct
from pathlib import Path

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.warp import transform
from rasterio.windows import from_bounds
from scipy import ndimage
from shapely import contains_xy, distance, points
from shapely.geometry import Polygon, box

from build_campus_data import DISTRICT, DISTRICTS, KX, KZ, LAT0, LON0

ROOT = Path(__file__).resolve().parent.parent
DTM = "https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-mosaic-2m/2_3-mosaic-2m-dtm.tif"
INNER = {"n": 1025, "step": 3.8}
OUTER = {"n": 129, "step": 60.8}
BLEND = 12
SHORE_LAND = 0.25
SHORE_SEA = -0.35
SEABED_SLOPE = 0.06
SEABED_MIN = -9.0
SMOOTH = 5.0
OPEN = 40.0
SHORE_SLOPE = 0.12


def unproject(x, z):
    return LON0 + x / KX, LAT0 - z / KZ


def grid(level):
    half = (level["n"] - 1) * level["step"] / 2
    axis = -half + np.arange(level["n"]) * level["step"]
    return np.meshgrid(axis, axis)


def sample(ds, xs, zs, pixel):
    lon, lat = unproject(xs.ravel(), zs.ravel())
    ex, ey = transform("EPSG:4326", ds.crs, lon, lat)
    ex, ey = np.asarray(ex), np.asarray(ey)
    pad = pixel * 4
    window = from_bounds(ex.min() - pad, ey.min() - pad, ex.max() + pad, ey.max() + pad, ds.transform).round_offsets().round_lengths()
    scale = pixel / ds.res[0]
    shape = (max(2, int(window.height / scale)), max(2, int(window.width / scale)))
    raw = ds.read(1, window=window, out_shape=shape, resampling=Resampling.average if scale > 1 else Resampling.bilinear, masked=True)
    wt = ds.window_transform(window)
    cols = (ex - wt.c) / (wt.a * window.width / shape[1]) - 0.5
    rows = (ey - wt.f) / (wt.e * window.height / shape[0]) - 0.5
    valid = ~np.ma.getmaskarray(raw)
    filled = np.where(valid, raw.filled(0), 0).astype(np.float64)
    weight = valid.astype(np.float64)
    sigma = SMOOTH / pixel
    num = ndimage.gaussian_filter(filled, sigma)
    den = ndimage.gaussian_filter(weight, sigma)
    smooth = np.where(den > 1e-3, num / np.maximum(den, 1e-3), 0)
    h = ndimage.map_coordinates(smooth, [rows, cols], order=1, mode="nearest")
    ok = ndimage.map_coordinates(den, [rows, cols], order=1, mode="nearest") > 0.5
    return h.reshape(xs.shape), ok.reshape(xs.shape)


def shape_elevation(h, ok, land, step):
    filled = h.copy()
    if (~ok).any():
        idx = ndimage.distance_transform_edt(~ok, return_distances=False, return_indices=True)
        filled = h[tuple(idx)]
    sea_dist = ndimage.distance_transform_edt(~land) * step
    out = np.where(land, np.maximum(filled, SHORE_LAND), 0)
    seabed = np.maximum(SHORE_SEA - SEABED_SLOPE * sea_dist, SEABED_MIN)
    out = np.where(land, out, np.minimum(np.where(ok, filled, seabed), seabed))
    return out


def bilinear(level, values, x, z):
    half = (level["n"] - 1) * level["step"] / 2
    fx = np.clip((x + half) / level["step"], 0, level["n"] - 1.000001)
    fz = np.clip((z + half) / level["step"], 0, level["n"] - 1.000001)
    i, j = fx.astype(int), fz.astype(int)
    tx, tz = fx - i, fz - j
    a = values[j, i] * (1 - tx) + values[j, i + 1] * tx
    b = values[j + 1, i] * (1 - tx) + values[j + 1, i + 1] * tx
    return a * (1 - tz) + b * tz


def encode(values):
    cm = np.round(values * 100).astype(np.int32)
    delta = np.diff(cm, axis=1, prepend=0)
    return np.clip(delta, -32768, 32767).astype("<i2").tobytes()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dtm", default=DTM, help="path or URL of the DTM GeoTIFF")
    ap.add_argument("--campus", default=str(ROOT / "data" / DISTRICTS[DISTRICT]["data"]))
    ap.add_argument("--output", default=str(ROOT / "data" / ("terrain.bin" if DISTRICT == "ubc" else DISTRICT + "-terrain.bin")))
    args = ap.parse_args()

    campus = json.loads(Path(args.campus).read_text())
    coast = campus["land"]
    land_poly = Polygon(list(zip(coast["p"][0::2], coast["p"][1::2])), [list(zip(h[0::2], h[1::2])) for h in coast.get("h", [])])
    lx0, lz0, lx1, lz1 = land_poly.bounds
    coastline = land_poly.boundary.difference(box(lx0, lz0, lx1, lz1).exterior.buffer(0.5))

    src = args.dtm if Path(args.dtm).exists() else "/vsicurl/" + args.dtm
    levels = []
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif"):
        with rasterio.open(src) as ds:
            for level, pixel in ((OUTER, 32.0), (INNER, 2.0)):
                xs, zs = grid(level)
                h, ok = sample(ds, xs, zs, pixel)
                in_osm = (xs >= lx0) & (xs <= lx1) & (zs >= lz0) & (zs <= lz1)
                dem_land = ndimage.binary_opening(ok & (h > 0), iterations=max(1, round(OPEN / level["step"])))
                inside = contains_xy(land_poly, xs, zs)
                land = np.where(in_osm, inside, dem_land)
                elevation = shape_elevation(h, ok, land, level["step"])
                coast = np.full(xs.shape, np.inf)
                coast[in_osm] = distance(coastline, points(xs[in_osm], zs[in_osm])) * np.where(inside[in_osm], 1, -1)
                shore = np.abs(coast) < level["step"] * 1.5
                elevation[shore] = coast[shore] * SHORE_SLOPE
                levels.append((level, elevation, xs, zs))

    (outer, coarse, _, _), (inner, fine, xs, zs) = levels
    idx = np.arange(inner["n"])
    edge = np.minimum(idx, idx[::-1])
    t = np.clip(np.minimum(edge[None, :], edge[:, None]) / BLEND, 0, 1)
    t = t * t * (3 - 2 * t)
    fine = bilinear(outer, coarse, xs, zs) * (1 - t) + fine * t

    header = {
        "unit": 0.01,
        "encoding": "int16 row deltas",
        "levels": [
            {"n": lv["n"], "step": lv["step"], "x0": -(lv["n"] - 1) * lv["step"] / 2, "z0": -(lv["n"] - 1) * lv["step"] / 2}
            for lv in (inner, outer)
        ],
        "source": "NRCan HRDEM mosaic 2 m DTM (CanElevation)",
        "license": "Open Government Licence - Canada",
    }
    head = json.dumps(header, separators=(",", ":")).encode()
    payload = struct.pack("<I", len(head)) + head + encode(fine) + encode(coarse)
    Path(args.output).write_bytes(gzip.compress(payload, 9, mtime=0))
    print(f"inner {inner['n']}x{inner['n']} @ {inner['step']} m, outer {outer['n']}x{outer['n']} @ {outer['step']} m, "
          f"highest {fine.max():.1f} m -> {args.output} ({Path(args.output).stat().st_size / 1e6:.2f} MB)")


if __name__ == "__main__":
    main()
