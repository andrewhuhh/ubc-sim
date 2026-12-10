"""Measure every building's height from lidar and write the height table, tools/data/heights.json.

Usage (from the ubc-simulator directory):
    uv run --with shapely --with rasterio --with scipy tools/build_heights.py [--ella building-survey.json] [--csv out.csv]
    uv run --with shapely tools/build_campus_data.py --heights      # applies the table to data/campus.json

The game's heights come from OSM: a height tag, else building:levels x 3.4 + 1 m, else a guess by kind and area
(build_campus_data.building_height). That is short for academic buildings (4.5 to 5 m a storey) and for untagged towers.
This measures each footprint against NRCan's HRDEM mosaic 2 m surface model (DSM; the same CanElevation mosaic
build_terrain.py reads the DTM from, Open Government Licence - Canada): the 90th percentile of the surface over the
footprint inset by 1 m, minus the game's own base under it (terrain.js baseOf on data/terrain.bin), so the roof lands at
its measured elevation. The UBC Vancouver buildings dataset (UBC Geodata, PDDL 1.0) gives each footprint's usage and
occupancy date; Ella Zhang's survey (#851, data/building-survey.json there) gives UBC's own heights for 211 buildings.

A measurement is not trusted when the footprint is under ~48 m2 after the inset, half of it reads bare ground (not
standing in the 2016 flight), the building was occupied after the flight (Sep 2016) or isn't complete, its levels tag
would make the reading's storeys under SHORT m (a tower built since the flight that UBC's records miss, like Verve), or rough tree
canopy covers the roof (when 40% of the roof is still smooth, the smooth part is measured instead). Per building:
  - landmark-owned records (a landmark module sets their height, shape or skips them) and parkades stay as they are;
  - a raised part (min_height) stays, unless it sits on a building that moves: then it moves with it;
  - Ella's height when she applies one and it agrees with the measurement (2 m / 10%) or the measurement isn't trusted;
  - else the measurement when trusted (a stepped footprint, where p90 - p50 is over 4 m / 25%, is never lowered);
  - else, for a building the flight could see (small or tree-covered), a per-type storey model fitted to the
    measurements, held between today's height and the (untrusted) measurement; a building occupied after the flight
    or reading bare ground keeps today's height or takes Ella's, never the bare-ground reading;
  - a building with street storefronts is never lowered below what its fronts need (4.5 m clear above their ground);
  - nothing changes within 1.5 m / 10% of today's height.
A moved building whose OSM levels would make storeys over 5.2 m takes UBC's floor count (MAX_FLOORS) where that fits,
else (two levels or more: one tall storey stays one) loses the tag so the facade spaces its floors by height ("l"; "wl" keeps the tag it replaced).
A raised enterable building whose interior would gain levels past max(today's, 6) gets "ih", the height its generic
interior is laid out to (interiors.js), so towers don't open with a dozen new floors.
The table is keyed by campus id and first vertex ("<id>@<x>,<z>", "#n" on the nth record sharing both); "was" keeps the height it replaced, which a rerun
starts from.
"""

import argparse
import csv
import gzip
import json
import math
import struct
import subprocess
import sys
import urllib.request
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import rasterize
from rasterio.transform import rowcol
from rasterio.warp import transform as warp
from rasterio.windows import from_bounds
from scipy import ndimage
from shapely.geometry import MultiPolygon, Polygon, shape
from shapely.strtree import STRtree

from build_campus_data import KX, KZ, LAT0, LON0, NORTH, SOUTH, EAST, WEST, building_height, project

ROOT = Path(__file__).resolve().parent.parent
MOSAIC = "https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-mosaic-2m/2_3-mosaic-2m-{}.tif"
UBC = ("https://raw.githubusercontent.com/UBCGeodata/ubc-geospatial-opendata/885732d332a20a59143f655c83fb15e1367ebe4d/"
       "ubcv/locations/geojson/ubcv_buildings.geojson")
TABLE = ROOT / "tools" / "data" / "heights.json"
FLIGHT = "20160901"
STOREY, CAP = 4.0, 6
ROUGH = 2.0
SHORT = 2.2
INSTITUTIONAL = {"Academic", "Research", "Administrative", "Services", "Commons", "Athletics", "Other", "Operations", "Commercial"}
LEVELS = {"institutional": (3.3, 5.7), "student_housing": (2.6, 3.4), "housing": (2.4, 6.1)}
AREA = {"institutional": [(200, 4.5), (500, 7), (1000, 10), (2500, 13), (1e9, 16)], "student_housing": [(200, 7.5), (500, 10), (1e9, 10.5)],
        "housing": [(200, 10), (500, 11), (1000, 13), (1e9, 17)]}
MINOR = {"shed", "garage", "garages", "hut", "kiosk", "greenhouse", "service", "roof", "carport", "bridge"}
OWNED = r"""
import fs from 'node:fs';
await import('./tools/browserish.mjs');
const { loadTerrain, baseOf } = await import('./src/world/terrain.js');
const { planStorefronts } = await import('./src/buildings/storefronts.js');
const { addLandmarks } = await import('./src/landmarks/landmarks.js');
const { prepareNorthShore } = await import('./src/landmarks/northshore.js');
const { prepareMacInnes } = await import('./src/landmarks/macinnes.js');
await loadTerrain('data/terrain.bin');
const data = JSON.parse(fs.readFileSync('data/campus.json', 'utf8'));
const orig = data.buildings.slice(), was = orig.map((b) => JSON.stringify([b.H, b.m, b.p, b.skip, b.shell]));
const warn = console.warn; console.warn = () => {};
addLandmarks.prepare(data); prepareNorthShore(data); prepareMacInnes(data);
console.warn = warn;
const owned = orig.map((b, i) => (!data.buildings.includes(b) || b.wingOf || JSON.stringify([b.H, b.m, b.p, b.skip, b.shell]) !== was[i] ? i : -1)).filter((i) => i >= 0);
data.lots = JSON.parse(fs.readFileSync('data/lots.json', 'utf8'));
const shops = {};
for (const f of planStorefronts(data)) {
  const i = orig.indexOf(f.b);
  if (i >= 0) shops[i] = Math.max(shops[i] || 0, 4.5 + f.g - baseOf(f.b));
}
process.stdout.write(JSON.stringify({ owned, shops }));
"""


def keys(buildings):
    """Each record's table key: campus id and first vertex, with "#n" on the nth record sharing both."""
    seen, out = {}, []
    for b in buildings:
        k = f"{b['id']}@{round(b['p'][0], 1)},{round(b['p'][1], 1)}"
        seen[k] = seen.get(k, 0) + 1
        out.append(k if seen[k] == 1 else f"{k}#{seen[k]}")
    return out


def footprint(b):
    return Polygon(list(zip(b["p"][0::2], b["p"][1::2])), [list(zip(h[0::2], h[1::2])) for h in b.get("h", [])]).buffer(0)


def terrain():
    raw = gzip.decompress((ROOT / "data" / "terrain.bin").read_bytes())
    n = struct.unpack("<I", raw[:4])[0]
    head, off, levels = json.loads(raw[4:4 + n]), 4 + n, []
    for lv in head["levels"]:
        k = lv["n"]
        d = np.frombuffer(raw[off:off + k * k * 2], "<i2").reshape(k, k).astype(np.int64)
        off += k * k * 2
        levels.append({**lv, "h": np.cumsum(d, axis=1) * head["unit"], "x1": lv["x0"] + (k - 1) * lv["step"], "z1": lv["z0"] + (k - 1) * lv["step"]})
    return levels


def elevation(levels, x, z):
    for lv in levels:
        if lv["x0"] <= x <= lv["x1"] and lv["z0"] <= z <= lv["z1"]:
            fx, fz = (x - lv["x0"]) / lv["step"], (z - lv["z0"]) / lv["step"]
            i, j = min(lv["n"] - 2, int(fx)), min(lv["n"] - 2, int(fz))
            tx, tz, h = fx - i, fz - j, lv["h"]
            return (h[j, i] * (1 - tx) + h[j, i + 1] * tx) * (1 - tz) + (h[j + 1, i] * (1 - tx) + h[j + 1, i + 1] * tx) * tz
    return -9.0


def base_of(levels, b, ring):
    xs, zs = b["p"][0::2], b["p"][1::2]
    lo, s = min(elevation(levels, x, z) for x, z in zip(xs, zs)), levels[0]["step"]
    from shapely import contains_xy
    gx = np.arange(math.ceil(min(xs) / s) * s, max(xs), s)
    gz = np.arange(math.ceil(min(zs) / s) * s, max(zs), s)
    if gx.size and gz.size:
        X, Z = np.meshgrid(gx, gz)
        inside = contains_xy(ring, X, Z)
        for x, z in zip(X[inside], Z[inside]):
            lo = min(lo, elevation(levels, x, z))
    return lo


def read_mosaic():
    out = {}
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif"):
        for kind in ("dsm", "dtm"):
            with rasterio.open("/vsicurl/" + MOSAIC.format(kind)) as ds:
                xs, ys = warp("EPSG:4326", ds.crs, [WEST, EAST, WEST, EAST], [SOUTH, SOUTH, NORTH, NORTH])
                win = from_bounds(min(xs) - 20, min(ys) - 20, max(xs) + 20, max(ys) + 20, ds.transform).round_offsets().round_lengths()
                out[kind] = ds.read(1, window=win, masked=True).filled(np.nan).astype(np.float32)
                out["transform"], out["crs"] = ds.window_transform(win), ds.crs
    return out


def to_crs(geom, crs):
    def ring(coords):
        lon = [LON0 + x / KX for x, z in coords]
        lat = [LAT0 - z / KZ for x, z in coords]
        ex, ey = warp("EPSG:4326", crs, lon, lat)
        return list(zip(ex, ey))
    parts = [g for g in getattr(geom, "geoms", [geom]) if isinstance(g, Polygon) and not g.is_empty]
    polys = [Polygon(ring(g.exterior.coords), [ring(r.coords) for r in g.interiors]) for g in parts]
    return polys[0] if len(polys) == 1 else MultiPolygon(polys)


def pixels(m, geom):
    x0, y0, x1, y1 = geom.bounds
    T, shape_ = m["transform"], m["dsm"].shape
    r0, c0 = rowcol(T, x0 - 4, y1 + 4)
    r1, c1 = rowcol(T, x1 + 4, y0 - 4)
    r0, c0, r1, c1 = max(r0, 0), max(c0, 0), min(r1, shape_[0] - 1), min(c1, shape_[1] - 1)
    if r1 <= r0 or c1 <= c0:
        return None
    wt = T * rasterio.Affine.translation(c0, r0)
    mask = rasterize([geom], out_shape=(r1 - r0 + 1, c1 - c0 + 1), transform=wt, fill=0, default_value=1, dtype="uint8").astype(bool)
    return (slice(r0, r1 + 1), slice(c0, c1 + 1)), mask


def measure(m, rough, poly, base):
    inner = poly.buffer(-1.0, join_style=2)
    if inner.is_empty or inner.area < 16:
        inner = poly
    got = pixels(m, to_crs(inner, m["crs"]))
    if got is None or not got[1].any():
        return None
    sl, mask = got
    v, g, rv = m["dsm"][sl][mask], m["dtm"][sl][mask], rough[sl][mask]
    ok = ~np.isnan(v)
    if not ok.any():
        return None
    v, g, rv = v[ok], g[ok], rv[ok]
    p50, p90 = np.percentile(v, [50, 90])
    hi = v > p50 + 2
    tree = hi & (rv > ROUGH)
    smooth = v[rv <= ROUGH]
    return {
        "px": int(mask.sum()), "nodata": float(1 - ok.mean()), "built": float((v - g > 2.5).mean()),
        "p50": float(p50 - base), "p90": float(p90 - base),
        "tree": float(tree.mean()), "treeShare": float(tree.sum() / max(hi.sum(), 1)),
        "smooth": smooth.size / v.size, "s90": float(np.percentile(smooth, 90) - base) if smooth.size >= 6 else math.nan,
    }


def ubc_records():
    with urllib.request.urlopen(UBC, timeout=60) as r:
        feats = json.load(r)["features"]
    polys = []
    for f in feats:
        g = shape(f["geometry"]).buffer(0)
        parts = [p for p in getattr(g, "geoms", [g]) if isinstance(p, Polygon)]
        polys.append(MultiPolygon([Polygon([project(y, x) for x, y in p.exterior.coords]) for p in parts]).buffer(0))
    return polys, [f["properties"] for f in feats]


def source(b, area):
    tags = {"building:part" if b.get("pt") else "building": b.get("k", "yes")}
    if "l" in b:
        tags["building:levels"] = str(b["l"])
    h, _ = building_height(tags, area)
    if abs(h - b["H"]) < 0.15:
        return "levels" if "l" in b else "default"
    return "height"


def group(usage, b):
    if usage in INSTITUTIONAL:
        return "institutional"
    if usage == "StudentHousing" or b.get("k") == "dormitory":
        return "student_housing"
    if usage == "Housing" or b.get("k") in ("apartments", "residential"):
        return "housing"
    return None


def model(b, area, usage, was):
    g, levels = group(usage, b), b.get("l")
    if levels and levels > 6:
        return was
    if levels and g:
        a, c = LEVELS[g]
        return round(a * levels + c, 1)
    if levels:
        return was
    if g and b.get("k", "yes") not in MINOR:
        return next(h for lim, h in AREA[g] if area < lim)
    return was


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--campus", default=str(ROOT / "data" / "campus.json"))
    ap.add_argument("--ella", help="Ella Zhang's data/building-survey.json (#851); without it the table's Ella heights are reused")
    ap.add_argument("--csv", help="also write every building's measurement and decision here")
    args = ap.parse_args()

    data = json.loads(Path(args.campus).read_text(encoding="utf-8"))
    old = json.loads(TABLE.read_text()) if TABLE.exists() else {"b": {}}
    ella = {}
    if args.ella:
        for k, v in json.loads(Path(args.ella).read_text()).items():
            if v.get("applyHeight"):
                ella[f"{k}@{round(v['anchor'][0], 1)},{round(v['anchor'][1], 1)}"] = round(v["height"], 1)
    else:
        ella = {k: e["ella"] for k, e in old["b"].items() if "ella" in e}
    held = json.loads(subprocess.run(["node", "--input-type=module", "-e", OWNED], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    owned, shops = set(held["owned"]), {int(i): h for i, h in held["shops"].items()}
    levels = terrain()
    m = read_mosaic()
    dsm = np.nan_to_num(m["dsm"])
    rough = ndimage.uniform_filter(np.abs(ndimage.laplace(dsm)), 3)
    upolys, uprops = ubc_records()
    utree = STRtree(upolys)

    B = data["buildings"]
    rows, table = [], {}
    polys, K = [footprint(b) for b in B], keys(B)
    for i, b in enumerate(B):
        k, poly = K[i], polys[i]
        was = old["b"].get(k, {}).get("was", b["H"])
        wm = old["b"].get(k, {}).get("wm", b.get("m", 0))
        cur = dict(b, H=was, m=wm)
        if "wl" in old["b"].get(k, {}):
            cur["l"] = old["b"][k]["wl"]
        u, best = None, 0
        for j in utree.query(poly):
            o = upolys[j].intersection(poly).area
            if o > best:
                best, u = o, uprops[j]
        if best < 0.5 * poly.area:
            u = None
        usage = u["BLDG_USAGE"] if u else None
        base = base_of(levels, cur, Polygon(list(zip(b["p"][0::2], b["p"][1::2]))).buffer(0))
        r = measure(m, rough, poly, base)
        flags = []
        if r is None:
            flags.append("no_dsm")
        else:
            if r["px"] < 12:
                flags.append("small")
            if r["nodata"] > 0.2:
                flags.append("nodata")
            if r["built"] < 0.5:
                flags.append("absent")
        occupied = (u or {}).get("OCCU_DATE") or ""
        if (occupied and occupied >= FLIGHT) or (u and u.get("CONSTR_STATUS") != "Complete"):
            flags.append("after_flight")
        measured, stepped = None, False
        if r:
            measured = r["p90"]
            if cur.get("l") and wm < 0.5 and measured / cur["l"] < SHORT:
                flags.append("unbuilt")
            if r["tree"] >= 0.08 and r["treeShare"] >= 0.6:
                if r["smooth"] >= 0.4 and not math.isnan(r["s90"]):
                    flags.append("trees_masked")
                    measured = r["s90"]
                else:
                    flags.append("trees")
            elif r["p90"] - r["p50"] > max(4, 0.25 * r["p90"]):
                stepped = True
                flags.append("stepped")
        blind = {"absent", "after_flight", "unbuilt", "no_dsm"} & set(flags)
        trusted = not ({"small", "nodata", "trees"} | blind) & set(flags)
        e = ella.get(k)
        raised = wm >= 0.5
        parking = b.get("k") == "parking" or b.get("a") == "parking" or "parkade" in (b.get("n") or "").lower()
        if i in owned:
            new, why = was, "landmark"
        elif parking:
            new, why = was, "parkade"
        elif raised:
            new, why = was, "raised"
        elif e is not None and (not trusted or abs(e - measured) <= max(2, 0.1 * measured) or stepped):
            new, why = e, "ubc"
        elif trusted and stepped:
            new, why = max(was, r["p50"]), "dsm"
        elif trusted:
            new, why = measured, "dsm"
        elif blind or source(cur, poly.area) == "height":
            new, why = was, "kept"
        else:
            new, why = model(cur, poly.area, usage, was), "type"
            if measured is not None:
                new = min(max(new, min(was, measured)), max(was, measured))
        new = round(max(new, 2.5), 1)
        if why in ("dsm", "ubc", "type") and i in shops and was >= shops[i] > new:
            new, why = math.ceil(shops[i] * 10 + 1) / 10, "shops"
        if why in ("dsm", "ubc", "type") and abs(new - was) <= max(1.5, 0.1 * was):
            new, why = was, "band"
        rows.append({"i": i, "key": k, "name": b.get("n", ""), "usage": usage or "", "kind": b.get("k", "yes"), "area": round(poly.area, 1),
                     "source": source(cur, poly.area), "was": was, "dsm": None if measured is None else round(measured, 1),
                     "p50": None if not r else round(r["p50"], 1), "ella": "" if e is None else e, "trusted": trusted,
                     "flags": ";".join(flags), "new": new, "why": why})
        entry = {}
        if e is not None:
            entry["ella"] = e
        if new != was:
            entry.update({"H": new, "was": was, "src": why})
            wl = cur.get("l")
            floors = (u or {}).get("MAX_FLOORS")
            fits = floors and 2.8 <= new / floors <= 5.2
            if wl and new / wl > 5.2 and (fits or wl >= 2):
                entry.update({"l": floors if fits else None, "wl": wl})
        if entry:
            table[k] = entry

    # Parts that sit on a moved building ride with it.
    tree = STRtree(polys)
    for row in rows:
        k = row["key"]
        if "H" not in table.get(k, {}):
            continue
        b, d = B[row["i"]], table[k]["H"] - row["was"]
        for j in tree.query(polys[row["i"]]):
            part, pr = B[j], rows[j]
            pm = old["b"].get(pr["key"], {}).get("wm", part.get("m", 0))
            if j == row["i"] or pm < 0.5 or abs(pm - row["was"]) > 0.2 or j in owned:
                continue
            if polys[j].intersection(polys[row["i"]]).area < 0.5 * polys[j].area:
                continue
            e = table.setdefault(pr["key"], {})
            e.update({"H": round(pr["was"] + d, 1), "was": pr["was"], "m": round(pm + d, 1), "wm": pm, "src": "stack"})
            pr.update(new=e["H"], why="stack")

    for row in rows:
        e = table.get(row["key"])
        b = B[row["i"]]
        if not e or "H" not in e or e["H"] <= row["was"] or b.get("m", 0) >= 0.5:
            continue
        n0 = max(1, math.floor((row["was"] - 0.5) / STOREY))
        n1 = max(1, math.floor((e["H"] - 0.5) / STOREY))
        if n1 > max(n0, CAP):
            e["ih"] = max(row["was"], CAP * STOREY + 0.5)

    doc = {
        "about": "Building heights measured from lidar (tools/build_heights.py). H replaces the bake's estimate (was); ih caps the generic interior's height.",
        "sources": {
            "dsm": "NRCan HRDEM mosaic 2 m DSM (CanElevation), 2016 flight, Open Government Licence - Canada",
            "ubc": "UBC Geodata buildings BLDG_HEIGHT (PDDL 1.0), matched by Ella Zhang (#851)",
            "type": "per-type storey model fitted to the DSM", "stack": "a part riding on a moved building",
        },
        "b": dict(sorted(table.items(), key=lambda kv: (int(kv[0].split("@")[0]), kv[0]))),
    }
    lines = ",\n".join(f"  {json.dumps(k)}: {json.dumps(v, separators=(',', ':'))}" for k, v in doc["b"].items())
    head = {k: v for k, v in doc.items() if k != "b"}
    TABLE.parent.mkdir(parents=True, exist_ok=True)
    TABLE.write_text(json.dumps(head, indent=1, ensure_ascii=False)[:-2] + ',\n "b": {\n' + lines + "\n }\n}\n", encoding="utf-8")
    if args.csv:
        with open(args.csv, "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
            w.writeheader()
            w.writerows(rows)
    moved = [r for r in rows if r["new"] != r["was"]]
    by = {}
    for r in moved:
        by[r["why"]] = by.get(r["why"], 0) + 1
    print(f"{len(B)} buildings, {sum(r['trusted'] for r in rows)} measured, {len(moved)} change {by}, "
          f"{sum('ih' in e for e in table.values())} interior caps -> {TABLE}")


if __name__ == "__main__":
    sys.exit(main())
