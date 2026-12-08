"""Build the Main Mall 1 m LiDAR rasters. See data/mainmall/lidar.md."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
import json
from pathlib import Path
import struct
import time
import urllib.request
import zipfile
import zlib

import laspy
import numpy as np
from pyproj import Transformer
from scipy.interpolate import LinearNDInterpolator
from scipy.ndimage import distance_transform_edt

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "captures/lidar"
OUT = ROOT / "data/mainmall"
X0, Z0, WIDTH, HEIGHT = -850, -990, 400, 560
LAS = {
    "480000_5455500.las": "6470f3d2d753237f17982a837307261c8727ed8c8eb1575f9e0eaa9b76098446",
    "480000_5457000.las": "5a74b7dedcf93bb9017d38d7a7524e78c26aebd32597a082de8cf303a5bd82fd",
    "481500_5455500.las": "54176d4923671c46f7a1716e5b58f40fbe2a116d1edf5a26763e578c5a04bd78",
    "481500_5457000.las": "f0eb36462fd925917347d0a9fde401894f8e59ca94587d7a5a7afe8f8b414387",
}
ITEM = "https://www.arcgis.com/sharing/rest/content/items/ebadc167ec38483ab6407f55b90b3415"
SIZE = 17_734_797_946
LICENCE = "https://open-data-portal-metrovancouver.hub.arcgis.com/pages/Open%20Government%20Licence"
ATTRIBUTION = "Contains information licensed under the Open Government Licence – Metro Vancouver."


def fetch(start, stop):
    """Read a bounded slice of the 17.7 GB ZIP. Reject a full-file HTTP 200 response."""
    req = urllib.request.Request(ITEM + "/data", headers={"Range": f"bytes={start}-{stop-1}"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=90) as response:
                if response.status != 206 or response.headers["Content-Range"] != f"bytes {start}-{stop-1}/{SIZE}":
                    raise ValueError("Remote ZIP revision or range support changed")
                data = response.read(stop-start+1)
                if len(data) == stop-start:
                    return data
                raise OSError("Incomplete byte range")
        except OSError:
            if attempt == 3:
                raise
            time.sleep(2**attempt)


def sha(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def download(cache):
    cache.mkdir(exist_ok=True, parents=True)
    missing = []
    for name, digest in LAS.items():
        path = cache / name
        if not path.is_file():
            missing.append(name)
        elif sha(path) != digest:
            raise ValueError(f"Unexpected cached LAS file, verify before replacing {path}")
    if not missing:
        return
    # zipfile computes header offsets relative to its buffer. Restore the archive origin.
    offset = SIZE-100_000
    with zipfile.ZipFile(io.BytesIO(fetch(offset, SIZE))) as archive:
        entries = [archive.getinfo(name) for name in missing]

    def unpack(entry):
        name = entry.filename
        print(f"Downloading {name}", flush=True)
        first = offset + entry.header_offset
        header = fetch(first, first+30+len(name))
        filename, extra = struct.unpack_from("<HH", header, 26)
        if (entry.compress_type != zipfile.ZIP_DEFLATED or header[:4] != b"PK\x03\x04"
                or filename != len(name) or header[30:] != name.encode()):
            raise ValueError(f"Unexpected LAS entry {name}")
        start = first + 30 + filename + extra
        stop = start + entry.compress_size
        tmp = cache / (name + ".partial")
        stream = zlib.decompressobj(-15)
        chunk = 8*1024**2
        crc = 0
        with tmp.open("wb") as file:
            for i in range(start, stop, chunk):
                raw = stream.decompress(fetch(i, min(i+chunk, stop)))
                crc = zlib.crc32(raw, crc)
                file.write(raw)
        if not stream.eof or crc != entry.CRC or tmp.stat().st_size != entry.file_size or sha(tmp) != LAS[name]:
            raise ValueError(f"Corrupt or changed source {name}")
        tmp.replace(cache / name)

    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(unpack, entries))


def clip(cache, origin):
    """Reject outside the UTM envelope first, then project and clip to the exact game grid."""
    ox, oz, kx, kz = (origin[k] for k in ("lon", "lat", "kx", "kz"))
    forward = Transformer.from_crs(4326, 3157, always_xy=True)
    back = Transformer.from_crs(3157, 4326, always_xy=True)
    x1, z1 = X0 + WIDTH, Z0 + HEIGHT
    left, bottom, right, top = forward.transform_bounds(ox + X0/kx, oz - z1/kz, ox + x1/kx, oz - Z0/kz)
    arrays = {name: [] for name in ("x", "y", "z", "classification", "intensity", "return_number", "number_of_returns")}
    for name in LAS:
        with laspy.open(cache / name) as data:
            if data.header.parse_crs().to_epsg() != 3157:
                raise ValueError(f"Unexpected source projection for {name}")
            for pts in data.chunk_iterator(750000):
                e, n = np.asarray(pts.x), np.asarray(pts.y)
                sel = (e > left-2) & (e < right+2) & (n > bottom-2) & (n < top+2)
                if not sel.any():
                    continue
                lon, lat = back.transform(e[sel], n[sel])
                x, z = (lon-ox)*kx, (oz-lat)*kz
                keep = (x >= X0) & (x < x1) & (z >= Z0) & (z < z1)
                ids = np.flatnonzero(sel)[keep]
                arrays["x"].append(x[keep])
                arrays["z"].append(z[keep])
                arrays["y"].append(np.asarray(pts.z)[ids].astype("f4"))
                for key in ("classification", "intensity", "return_number", "number_of_returns"):
                    arrays[key].append(np.asarray(pts[key])[ids])
    points = {name: np.concatenate(values) for name, values in arrays.items()}
    np.savez(cache / "points.npz", **points)
    return points


def rasterize(points):
    x, y, z, cls = (points[k] for k in ("x", "y", "z", "classification"))
    cell = np.floor(z - Z0).astype(int)*WIDTH + np.floor(x - X0).astype(int)
    size = WIDTH * HEIGHT
    ground = np.full(size, np.nan)
    ids = np.flatnonzero(cls == 2)
    ids = ids[np.lexsort((y[ids], cell[ids]))]
    ix, start, count = np.unique(cell[ids], return_index=True, return_counts=True)
    ground[ix] = (y[ids[start + count//2]] + y[ids[start + (count-1)//2]]) / 2
    seen = np.isfinite(ground)
    if seen.mean() < 0.1:
        raise ValueError("Insufficient bare-earth returns to interpolate")
    distance, nearest = distance_transform_edt(~seen.reshape(HEIGHT, WIDTH), return_indices=True)
    # Delaunay interpolation across missing ground, including under buildings.
    # Outside the convex hull use the nearest observed ground cell.
    missing = np.flatnonzero(~seen)
    linear = LinearNDInterpolator(np.column_stack(np.divmod(ix, WIDTH)), ground[ix])
    ground[missing] = linear(np.column_stack(np.divmod(missing, WIDTH)))
    edge = np.isnan(ground)
    ground[edge] = ground.reshape(HEIGHT, WIDTH)[tuple(nearest)].ravel()[edge]
    # The class here is the original top return label. No inferred tree or building labels.
    good = np.flatnonzero(~np.isin(cls, [7, 18]))
    ids = good[np.lexsort((y[good], cell[good]))]
    ix, start, count = np.unique(cell[ids], return_index=True, return_counts=True)
    highest = ids[start + count - 1]
    height = np.zeros(size)
    height[ix] = np.maximum(0, y[highest] - ground[ix])
    classes = np.full(size, 255, dtype="u1")
    classes[ix] = cls[highest]
    flags = seen.astype("u1")
    flags[ix] |= 2
    flags[ix[count > 1]] |= 4
    flags[distance.ravel() > 5] |= 8
    if not np.all(np.isfinite(ground)) or np.max(abs(ground)) > 327 or height.max() > 150:
        raise ValueError("Inconsistent ground or object elevation")
    grids = dict(ground=np.rint(ground * 100).astype("<i2"), height=np.rint(height * 10).astype("<u2"),
                 flags=flags, **{"class": classes})
    stats = dict(clippedReturns=len(cell), returnsByClass={str(k): int(v) for k, v in zip(*np.unique(cls, return_counts=True))},
                 availableSurfaceCells=len(ix), measuredGroundCells=int(seen.sum()),
                 interpolatedGroundCells=len(missing), nearestEdgeCells=int(edge.sum()),
                 farFromGroundCells=int((distance > 5).sum()), meanReturnsPerCell=round(len(cell)/size, 3),
                 groundRangeM=[round(float(v), 2) for v in (ground.min(), ground.max())],
                 maxAboveGroundM=round(float(height.max()), 2))
    return grids, stats


def build(cache):
    download(cache)
    origin = json.loads((ROOT / "data/campus.json").read_bytes())["origin"]
    points = clip(cache, origin)
    grids, stats = rasterize(points)
    out = {}
    for key, grid in grids.items():
        name = f"lidar-{key}.bin"
        out[name] = grid.tobytes()
    manifest = dict(
        dataset="Vancouver Area Classified LiDAR 2022", publisher="Metro Vancouver",
        source=ITEM+"?f=pjson", download=ITEM+"/data", archiveBytes=SIZE, lasSha256=LAS,
        licence="Open Government Licence – Metro Vancouver", licenceUrl=LICENCE, attribution=ATTRIBUTION,
        acquisition="2022, regional missions from April to September. Exact local date unknown.",
        sourceCrs="EPSG:3157, NAD83(CSRS) / UTM zone 10N", verticalDatum="CGVD28GVRD2018",
        use="Terrain and upper-surface reference for the Main Mall and IKB area",
        origin=origin, bounds=[X0, Z0, X0 + WIDTH, Z0 + HEIGHT], width=WIDTH, height=HEIGHT, cellSizeM=1,
        layout="Row-major +X east, +Z south, cells centred at origin of bounds plus 0.5 m. Little-endian.",
        ground="int16 centimetres above vertical datum. Median class 2 with interpolated gaps.",
        objectHeight="uint16 decimetres above ground. Highest retained return, zero if missing.",
        topClass="uint8 LAS class of highest retained return, 255 if missing. No explicit tree/building classes.",
        flags={"1": "ground measured", "2": "surface observed", "4": "multiple retained returns",
               "8": "nearest measured ground cell over 5 m away"},
        stats=stats, assets={k: {"bytes": len(v), "sha256": hashlib.sha256(v).hexdigest()} for k, v in out.items()})
    out["lidar.json"] = (json.dumps(manifest, indent=2, ensure_ascii=False) + "\n").encode()
    return out


def validate():
    info = json.loads((OUT / "lidar.json").read_bytes())
    if info["bounds"] != [X0, Z0, X0 + WIDTH, Z0 + HEIGHT] or info["lasSha256"] != LAS:
        raise ValueError("Unexpected raster extent or source revision")
    for key, stride in [("height", 2), ("ground", 2), ("flags", 1), ("class", 1)]:
        name = f"lidar-{key}.bin"
        path = OUT / name
        if path.stat().st_size != WIDTH*HEIGHT*stride or sha(path) != info["assets"][name]["sha256"]:
            raise ValueError(f"Unexpected raster {path}")
    flags = np.fromfile(OUT / "lidar-flags.bin", "u1")
    classes = np.fromfile(OUT / "lidar-class.bin", "u1")
    heights = np.fromfile(OUT / "lidar-height.bin", "<u2")
    if (not np.array_equal(classes != 255, (flags & 2) != 0)
            or np.any(heights[classes == 255]) or np.isin(classes, [7, 18]).any()
            or np.count_nonzero(flags & 1) != info["stats"]["measuredGroundCells"]):
        raise ValueError("Invalid return-class or ground mask")
    print(json.dumps(info["stats"], indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=CACHE, help="LAS and clipped NPZ directory")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--validate-only", action="store_true", help="verify packed files offline without LAS")
    mode.add_argument("--check", action="store_true", help="rebuild from LAS and compare the packed files")
    args = parser.parse_args()
    if not args.validate_only:
        files = build(args.cache)
        OUT.mkdir(exist_ok=True, parents=True)
        for name, data in files.items():
            if args.check:
                if (OUT / name).read_bytes() != data:
                    raise ValueError(f"Stale output {name}")
            else:
                (OUT / name).write_bytes(data)
    validate()


if __name__ == "__main__":
    main()
