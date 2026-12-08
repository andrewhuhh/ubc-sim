"""Download the City of Vancouver 2022 aerial survey onto the game's metre grid.

The City's Orthophotos_2022 service contains aerial imagery alone. No basemap,
labels or third-party imagery are included. See docs/sources.md for credits.
Run: python pipeline/mainmall_ortho.py  (requires Pillow).
"""
import argparse
import http.client
import io
import json
import math
import time
import threading
import urllib.parse
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SERVICE = "https://tiles.arcgis.com/tiles/qrcTTRTwUoS8N47o/arcgis/rest/services/Orthophotos_2022/MapServer"
ITEM = "6293249cdd274d30981769071bfbd282"
CATALOG = "https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/orthophoto-imagery-2022"
LICENCE = "https://opendata.vancouver.ca/pages/licence/"
CREDIT = "Contains information licensed under the Open Government Licence – Vancouver."
SIZE = 256
CLIENT = threading.local()


def fetch(url):
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=30) as src:
                return src.read()
        except (urllib.error.URLError, TimeoutError) as exc:
            code = getattr(exc, "code", None)
            if attempt == 3 or code and code not in (429, 500, 502, 503, 504):
                raise
            time.sleep(2 ** attempt)


def tile_bytes(z, x, y):
    # Reuse TLS connections. Avoid one handshake per 256-pixel square.
    server = urllib.parse.urlsplit(SERVICE)
    path = f"{server.path}/tile/{z}/{y}/{x}"
    for attempt in range(4):
        if not getattr(CLIENT, "connection", None):
            CLIENT.connection = http.client.HTTPSConnection(server.hostname, timeout=15)
        conn = CLIENT.connection
        try:
            conn.request("GET", path)
            response = conn.getresponse()
            body = response.read()
            if response.status == 200:
                return body
            if response.status not in (429, 500, 502, 503, 504):
                raise ValueError(f"HTTP {response.status} at {path}")
        except (OSError, http.client.HTTPException):
            if attempt == 3:
                raise
        conn.close()
        CLIENT.connection = None
        time.sleep(2 ** attempt)
    raise RuntimeError(f"City tile server unavailable at {path}")


def get_tile(cache, z, x, y):
    path = cache / f"{z}-{y}-{x}.tile"
    raw = path.read_bytes() if path.exists() else tile_bytes(z, x, y)
    with Image.open(io.BytesIO(raw)) as im:
        if im.size != (SIZE, SIZE) or "A" in im.getbands() and im.getchannel("A").getextrema()[0] < 255:
            raise ValueError(f"Missing coverage at {z}/{y}/{x}")
        result = im.convert("RGB")
    if not path.exists():
        path.write_bytes(raw)
    return x, y, result


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--bounds", type=float, nargs=4, default=[-850, -990, -450, -430],
                    metavar=("WEST", "NORTH", "EAST", "SOUTH"), help="Game x,z bounding box in metres")
    ap.add_argument("--zoom", type=int, choices=(18, 19, 20, 21), default=20)
    ap.add_argument("--step", type=float, default=0.1, help="Output metres per pixel")
    ap.add_argument("--output", type=Path, default=ROOT / "captures/ortho/mainmall.png")
    args = ap.parse_args()
    x0, z0, x1, z1 = args.bounds
    if not (-2100 <= x0 < x1 <= 1300 and -1800 <= z0 < z1 <= 1700 and args.step >= 0.05):
        ap.error("Specify valid Point Grey bounds and a step of at least 0.05 m")
    width, height = round((x1-x0)/args.step), round((z1-z0)/args.step)
    if min(width, height) < 1 or width * height > 95_000_000:
        ap.error("Requested mosaic is empty or too large")
    origin = json.loads((ROOT / "data/campus.json").read_text(encoding="utf8"))["origin"]
    lon0, lon1 = [origin["lon"] + x/origin["kx"] for x in [x0, x1]]
    lat0, lat1 = [origin["lat"] - z/origin["kz"] for z in [z0, z1]]
    world = SIZE * 2**args.zoom

    def px(lon):
        return (lon + 180) / 360 * world

    def py(lat):
        return (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * world / 2

    left, top, right, bottom = px(lon0), py(lat0), px(lon1), py(lat1)
    start_x, start_y = math.floor((left - 2)/SIZE), math.floor((top - 2)/SIZE)
    nx, ny = math.ceil((right + 2)/SIZE) - start_x, math.ceil((bottom + 2)/SIZE) - start_y
    info = json.loads(fetch(SERVICE + "?f=json"))
    terms = json.loads(fetch(CATALOG))["metas"]["default"]
    if (info["serviceItemId"] != ITEM or not info["exportTilesAllowed"] or
            info["copyrightText"] != "City of Vancouver" or terms["license_url"] != LICENCE or
            info["tileInfo"]["spatialReference"]["latestWkid"] != 3857 or
            not info["minLOD"] <= args.zoom <= info["maxLOD"]):
        raise ValueError("City dataset/service metadata changed. Recheck licence and tiling scheme.")
    if nx * ny > min(info["maxExportTilesCount"], 1800):
        ap.error("Choose a smaller area or lower zoom")
    cache = ROOT / "captures/ortho/tiles"
    cache.mkdir(exist_ok=True, parents=True)
    mosaic = Image.new("RGB", (nx * SIZE, ny * SIZE))
    print(f"City of Vancouver 2022, {nx} by {ny} tiles at z{args.zoom}, output {width} by {height}", flush=True)
    with ThreadPoolExecutor(max_workers=6) as pool:
        jobs = [pool.submit(get_tile, cache, args.zoom, x, y)
                for x in range(start_x, start_x + nx) for y in range(start_y, start_y + ny)]
        for i, job in enumerate(as_completed(jobs), 1):
            x, y, image = job.result()
            mosaic.paste(image, ((x - start_x)*SIZE, (y - start_y)*SIZE))
            image.close()
            if i % 50 == 0:
                print(f"{i}/{len(jobs)}", flush=True)
    # Reproject Web Mercator rows into the affine lon/lat grid used by the
    # game. Small horizontal strips account for the changing Mercator scale.
    l, r = left - start_x*SIZE, right - start_x*SIZE

    def row(y):
        return py(lat0 + (lat1 - lat0) * y / height) - start_y*SIZE

    mesh = []
    for y in range(0, height, 128):
        end = min(y + 128, height)
        a, b = row(y), row(end)
        mesh.append(((0, y, width, end), (l, a, l, b, r, b, r, a)))
    output = mosaic.transform((width, height), Image.Transform.MESH, mesh, Image.Resampling.BICUBIC)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    output.save(args.output, format="PNG", compress_level=2)
    # World-file coefficients specify pixel centres, in WGS84 degrees.
    dx, dy = (lon1-lon0)/width, (lat1-lat0)/height
    values = [dx, 0, 0, dy, lon0 + dx/2, lat0 + dy/2]
    args.output.with_suffix(".pgw").write_text("".join(f"{v:.16f}\n" for v in values), encoding="ascii")
    record = dict(dataset="City of Vancouver Orthophoto imagery 2022", source=SERVICE, item=ITEM,
                  licence=LICENCE, catalogue=CATALOG, attribution=CREDIT, acquired="2022-06-06/2022-07-01",
                  originalResolutionMetres=0.075, sourceCRS="EPSG:3857", zoom=args.zoom,
                  gameBoundsXZ=args.bounds, origin=origin, width=width, height=height, tiles=nx*ny,
                  metresPerPixelXZ=[(x1-x0)/width, (z1-z0)/height], extentWGS84=[lon0,lat1,lon1,lat0],
                  crs="EPSG:4326", northUp=True, processing="City JPEG tile mosaic reprojected to game grid")
    args.output.with_suffix(".json").write_text(json.dumps(record, indent=2) + "\n", encoding="utf8")
    print(args.output)


if __name__ == "__main__":
    main()
