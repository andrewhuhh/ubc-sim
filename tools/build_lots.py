"""Residential lots, boundaries and driveways for property gating, written to data/lots.json.

Usage (from the repository root, after data/campus.json exists):
    uv run --with shapely tools/build_lots.py --fetch
    uv run --with shapely tools/build_lots.py

--fetch downloads tools/lots.overpassql (residential landuse, fences, walls, hedges, gates, driveways) into
tools/osm-lots.json. Lots are the Voronoi cells of the house footprints inside residential landuse, clipped
off the roads, so each house gets its own yard. Each lot edge is tagged front (f, faces a street), back (b, faces
a lane), side (s), or none (n: too short, or already drawn by the neighbouring lot). The City of Vancouver parcel layer stops at
Blanca Street, so the University Endowment Lands in this map have no parcel data and lots come from OSM alone.
"""

import argparse
import json

from shapely.geometry import LineString, MultiPoint, Point, Polygon
from shapely.ops import unary_union, voronoi_diagram
from shapely.strtree import STRtree

from build_campus_data import DISTRICTS, DISTRICT, ROOT, flat, overpass, polygons, project

HOUSE_KINDS = {None, "house", "detached", "semidetached_house", "residential", "bungalow"}
SHED_KINDS = {"garage", "garages", "shed", "carport", "hut"}
ROADLESS = {"path", "footway", "steps", "cycleway", "track", "bridleway", "pedestrian", "service"}
BARRIERS = {"fence": "fence", "wall": "wall", "hedge": "hedge", "retaining_wall": "wall"}


def ring(b):
    return Polygon(list(zip(b["p"][0::2], b["p"][1::2]))).buffer(0)


def line(el):
    return [project(g["lat"], g["lon"]) for g in el.get("geometry", [])]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fetch", action="store_true", help="download fresh residential data from Overpass")
    ap.add_argument("--endpoint", default="https://overpass-api.de/api/interpreter")
    args = ap.parse_args()
    src = ROOT / "tools" / "osm-lots.json"
    if args.fetch:
        overpass("lots.overpassql", src, args.endpoint)
    elements = json.loads(src.read_text())["elements"]
    data = json.loads((ROOT / "data" / DISTRICTS[DISTRICT]["data"]).read_text())

    zones = unary_union([p for el in elements if el.get("tags", {}).get("landuse") == "residential" for p in polygons(el)])
    driveways = unary_union([LineString(line(el)) for el in elements if el.get("tags", {}).get("service") == "driveway" and len(el.get("geometry", [])) >= 2]).buffer(1.0)
    ways = [r for r in data["roads"] if r["t"] not in ROADLESS and len(r["p"]) >= 4]
    ways = [r for r in ways if r["w"] >= 5.5 or (g := LineString(list(zip(r["p"][0::2], r["p"][1::2])))).difference(driveways).length > 0.3 * g.length]
    strip = lambda r: LineString(list(zip(r["p"][0::2], r["p"][1::2]))).buffer(r["w"] / 2 + 1.6, cap_style="flat")
    roads = unary_union([strip(r) for r in ways])
    street = unary_union([strip(r) for r in ways if r["w"] >= 5.5]).buffer(1.5)
    lane = roads.buffer(1.5)

    houses, others = [], []
    for b in data["buildings"]:
        if b.get("m", 0) > 0.5:
            continue
        poly = ring(b)
        if poly.is_empty:
            continue
        inside = zones.contains(poly.centroid)
        if inside and b.get("k") in HOUSE_KINDS and not b.get("n") and 35 < poly.area < 450 and b["H"] <= 12:
            houses.append(poly)
        elif not (inside and (b.get("k") in SHED_KINDS or poly.area < 45)):
            others.append(poly)
    blocked = unary_union([roads, *[o.buffer(1.0) for o in others]])
    near = STRtree(houses)

    cells = voronoi_diagram(MultiPoint([h.centroid for h in houses]), envelope=zones.envelope.buffer(50))
    lots = []
    for cell in cells.geoms:
        hits = [houses[i] for i in near.query(cell) if cell.contains(houses[i].centroid)]
        if not hits:
            continue
        house = hits[0]
        shape = cell.intersection(zones).intersection(house.buffer(28)).difference(blocked)
        parts = [g for g in getattr(shape, "geoms", [shape]) if isinstance(g, Polygon) and g.intersects(house)]
        if not parts:
            continue
        lot = max(parts, key=lambda g: g.intersection(house).area).simplify(0.4).buffer(0)
        if isinstance(lot, Polygon) and lot.area >= house.area * 1.4:
            lots.append(lot)

    tree = STRtree([l.exterior for l in lots])
    out = []
    for i, lot in enumerate(lots):
        pts = list(lot.exterior.coords)[:-1]
        if lot.exterior.is_ccw:
            pts.reverse()
        kinds = ""
        for k, p in enumerate(pts):
            q = pts[(k + 1) % len(pts)]
            mid = Point((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
            if LineString([p, q]).length < 0.8:
                kinds += "n"
            elif street.contains(mid):
                kinds += "f"
            elif lane.contains(mid):
                kinds += "b"
            elif any(j < i and lots[j].exterior.distance(mid) < 0.6 for j in tree.query(mid.buffer(0.6))):
                kinds += "n"
            else:
                kinds += "s"
        out.append({"p": flat(pts), "e": kinds})

    barriers, drives, gates = [], [], []
    for el in elements:
        tags = el.get("tags", {})
        if el["type"] == "node" and tags.get("barrier"):
            x, z = project(el["lat"], el["lon"])
            gates += [round(x, 1), round(z, 1)]
        elif el["type"] == "way" and tags.get("barrier") in BARRIERS:
            pts = line(el)
            if len(pts) >= 2:
                barriers.append({"t": BARRIERS[tags["barrier"]], "p": flat(pts)})
        elif el["type"] == "way" and tags.get("service") == "driveway":
            pts = line(el)
            if len(pts) >= 2 and zones.intersects(LineString(pts)):
                drives.append(flat(pts))

    zone_list = [flat(list(z.exterior.coords)[:-1]) for z in getattr(zones, "geoms", [zones]) if isinstance(z, Polygon)]
    result = {"zones": zone_list, "lots": out, "barriers": barriers, "drives": drives, "gates": gates}
    path = ROOT / "data" / ("lots.json" if DISTRICT == "ubc" else f"lots-{DISTRICT}.json")
    path.write_text(json.dumps(result, separators=(",", ":")))
    print(f"{len(houses)} houses, {len(out)} lots, {len(barriers)} barriers, {len(drives)} driveways, {len(gates) // 2} gates -> {path} ({path.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
