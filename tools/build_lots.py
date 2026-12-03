"""Residential lots, yards, driveways and back fences for property gating, written to data/lots.json.

Usage (from the repository root, after data/campus.json exists):
    uv run --with shapely tools/build_lots.py --fetch
    uv run --with shapely tools/build_lots.py

--fetch downloads tools/lots.overpassql (residential landuse, fences, walls, hedges, gates, driveways) into
tools/osm-lots.json. The City of Vancouver parcel layer stops at Blanca Street, so the University Endowment
Lands in this map have no parcel data: every lot is synthesised as the Voronoi cell of its building inside
residential landuse, clipped off the roads. Rebuild this file whenever data/campus.json is rebuilt, because
"house" and "road" refer to it.

Schema (coordinates in metres, rounded to 0.1):
    zones     residential landuse rings, flat [x, z, ...]
    lots      one per residential building:
        ring    the lot polygon, flat [x, z, ...], clockwise
        house   the building's id in campus.json (ids are OSM ids mod 9973, so match on id and centroid-in-ring;
                src/world/lotdata.js does this)
        zone    "detached", "townhouse" or "apartment"
        front   the frontage edge [ax, az, bx, bz] facing a street (else a lane), or null
        road    index into campus.json roads of the road the frontage faces, or null; "rn" is its name if any
        edges   one letter per ring edge: f street, b lane, s side, n none (short, or drawn by a neighbour)
        split   [ax, az, bx, bz], the line through the house front that splits the front yard (road side) from the
                back yard, or null
        drive   {p: centreline [x, z, ...] from the kerb inward, w: width, kerb: [x, z], synth}, or null
        fence   back-yard fence polylines (front yards stay open), gaps left for the drive and gates
        gates   walk-through back gates [[x, z, ux, uz, w]], ux, uz along the fence
        style   fence style: picket, privacy, iron, stone or hedge
        synth   true: no parcel data, the lot is synthesised (always true here)
    barriers  OSM fences, walls and hedges inside residential zones: {t: fence|wall|hedge, p}
    gateNodes OSM gate nodes inside residential zones, flat [x, z, ...]
"""

import argparse
import json
import random

from shapely.geometry import LineString, MultiPoint, Point, Polygon
from shapely.ops import unary_union, voronoi_diagram
from shapely.strtree import STRtree

from build_campus_data import DISTRICTS, DISTRICT, ROOT, flat, overpass, polygons, project

DETACHED = {None, "house", "detached", "bungalow"}
ATTACHED = {"terrace", "semidetached_house"}
FLATS = {None, "apartments", "residential", "dormitory"}
SHED_KINDS = {"garage", "garages", "shed", "carport", "hut"}
ROADLESS = {"path", "footway", "steps", "cycleway", "track", "bridleway", "pedestrian"}
BARRIERS = {"fence": "fence", "wall": "wall", "hedge": "hedge", "retaining_wall": "wall"}
STYLES = ["picket", "privacy", "privacy", "privacy", "iron", "stone", "hedge", "hedge"]
REACH = {"detached": 28, "townhouse": 20, "apartment": 15}


def shape(b):
    return Polygon(list(zip(b["p"][0::2], b["p"][1::2]))).buffer(0)


def line(el):
    return [project(g["lat"], g["lon"]) for g in el.get("geometry", [])]


def r1(*v):
    return [round(x, 1) for x in v]


def lines(geom):
    return [g for g in getattr(geom, "geoms", [geom]) if isinstance(g, LineString) and g.length > 0.4]


def classify(b, poly):
    k, a = b.get("k"), poly.area
    if k in DETACHED and 35 < a < 320 and b["H"] <= 10.5:
        return "detached"
    if k in ATTACHED or (k in DETACHED and a < 900 and b["H"] <= 12):
        return "townhouse"
    if k in FLATS:
        return "apartment"
    return None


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
    near_zone = zones.buffer(10)
    osm_drives = [LineString(line(el)) for el in elements if el.get("tags", {}).get("service") == "driveway" and len(el.get("geometry", [])) >= 2]
    drive_cover = unary_union(osm_drives).buffer(1.0)
    ways = []
    for i, r in enumerate(data["roads"]):
        if r["t"] in ROADLESS or len(r["p"]) < 4:
            continue
        g = LineString(list(zip(r["p"][0::2], r["p"][1::2])))
        if r["w"] < 5.5 and g.difference(drive_cover).length < 0.3 * g.length:
            continue
        ways.append((i, r, g))
    strip = lambda r, g: g.buffer(r["w"] / 2 + 1.6, cap_style="flat")
    roads = unary_union([strip(r, g) for _, r, g in ways])
    street = unary_union([strip(r, g) for _, r, g in ways if r["w"] >= 5.5]).buffer(1.5)
    lane = roads.buffer(1.5)
    road_tree = STRtree([g for _, _, g in ways])

    homes, sheds, others = [], [], []
    for b in data["buildings"]:
        if b.get("m", 0) > 0.5:
            continue
        poly = shape(b)
        if poly.is_empty:
            continue
        zoned = not b.get("n") and zones.contains(poly.centroid)
        zone = classify(b, poly) if zoned else None
        if zoned and (b.get("k") in SHED_KINDS or (b.get("k") is None and poly.area < 45)):
            sheds.append(poly)
        elif zone:
            homes.append((poly, b, zone))
        else:
            others.append(poly)
    blocked = unary_union([roads, *[o.buffer(1.0) for o in others]])
    home_tree = STRtree([h[0] for h in homes])
    shed_tree = STRtree(sheds)

    cells = voronoi_diagram(MultiPoint([h[0].centroid for h in homes]), envelope=zones.envelope.buffer(50))
    lots = []
    for cell in cells.geoms:
        hit = next((homes[i] for i in home_tree.query(cell) if cell.contains(homes[i][0].centroid)), None)
        if hit is None:
            continue
        house, b, zone = hit
        clip = cell.intersection(zones).intersection(house.buffer(REACH[zone])).difference(blocked)
        parts = [g for g in getattr(clip, "geoms", [clip]) if isinstance(g, Polygon) and g.intersects(house)]
        if not parts:
            continue
        lot = max(parts, key=lambda g: g.intersection(house).area).simplify(0.4).buffer(0)
        if isinstance(lot, Polygon) and lot.area >= house.area * 1.4:
            lots.append((lot, house, b, zone))

    lot_tree = STRtree([l[0].exterior for l in lots])
    barrier_lines = []
    out_barriers, gate_nodes = [], []
    for el in elements:
        tags = el.get("tags", {})
        if el["type"] == "node" and tags.get("barrier"):
            x, z = project(el["lat"], el["lon"])
            if near_zone.contains(Point(x, z)):
                gate_nodes += r1(x, z)
        elif el["type"] == "way" and tags.get("barrier") in BARRIERS:
            pts = line(el)
            if len(pts) >= 2 and near_zone.intersects(LineString(pts)):
                out_barriers.append({"t": BARRIERS[tags["barrier"]], "p": flat(pts)})
                barrier_lines.append(LineString(pts))
    osm_barrier = unary_union(barrier_lines).buffer(1.5) if barrier_lines else Polygon()

    drawn = []
    out = []
    for i, (lot, house, b, zone) in enumerate(lots):
        rnd = random.Random(i * 7919 + int(abs(lot.centroid.x) * 10))
        pts = list(lot.exterior.coords)[:-1]
        if lot.exterior.is_ccw:
            pts.reverse()
        edges = ""
        for k, p in enumerate(pts):
            q = pts[(k + 1) % len(pts)]
            mid = Point((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
            if LineString([p, q]).length < 0.8:
                edges += "n"
            elif street.contains(mid):
                edges += "f"
            elif lane.contains(mid):
                edges += "b"
            elif any(j < i and lots[j][0].exterior.distance(mid) < 0.6 for j in lot_tree.query(mid.buffer(0.6))):
                edges += "n"
            else:
                edges += "s"
        seg = lambda k: (pts[k], pts[(k + 1) % len(pts)])
        length = lambda k: LineString(seg(k)).length
        fronts = [k for k, e in enumerate(edges) if e == "f"] or [k for k, e in enumerate(edges) if e == "b"]
        rec = {"ring": flat(pts), "house": b["id"], "zone": zone, "edges": edges, "front": None, "road": None, "split": None,
               "drive": None, "fence": [], "gates": [], "style": rnd.choice(STYLES), "synth": True}
        a = c = ux = uz = nx = nz = None
        if fronts:
            fk = max(fronts, key=length)
            a, c = seg(fk)
            rec["front"] = r1(*a, *c)
            mid = Point((a[0] + c[0]) / 2, (a[1] + c[1]) / 2)
            ri = min(road_tree.query(mid.buffer(25)), key=lambda j: ways[j][2].distance(mid), default=None)
            if ri is not None:
                rec["road"] = ways[ri][0]
                if ways[ri][1].get("n"):
                    rec["rn"] = ways[ri][1]["n"]
            L = LineString([a, c]).length
            ux, uz = (c[0] - a[0]) / L, (c[1] - a[1]) / L
            nx, nz = uz, -ux
            if (house.centroid.x - a[0]) * nx + (house.centroid.y - a[1]) * nz < 0:
                nx, nz = -nx, -nz

        drive = None
        crossing = [d.intersection(lot) for d in osm_drives if d.intersects(lot)]
        crossing = [g for c2 in crossing for g in lines(c2)]
        if crossing:
            g = max(crossing, key=lambda g: g.length)
            cs = list(g.coords)
            if lane.distance(Point(cs[-1])) < lane.distance(Point(cs[0])):
                cs.reverse()
            drive = {"p": [v for p in cs for v in r1(*p)], "w": 3.0, "kerb": r1(*cs[0]), "synth": False}
        else:
            shed = next((sheds[j] for j in shed_tree.query(lot) if lot.contains(sheds[j].centroid)), None)
            road_edges = [k for k, e in enumerate(edges) if e in "fb"]
            if shed is not None and road_edges:
                k = min(road_edges, key=lambda k: LineString(seg(k)).distance(shed))
                kerb = LineString(seg(k)).interpolate(LineString(seg(k)).project(shed.centroid))
                end = shed.exterior.interpolate(shed.exterior.project(kerb))
                if kerb.distance(end) > 1.5:
                    drive = {"p": r1(kerb.x, kerb.y, end.x, end.y), "w": 3.0, "kerb": r1(kerb.x, kerb.y), "synth": True}
            elif zone == "detached" and a is not None:
                hs = [(x - a[0]) * ux + (y - a[1]) * uz for x, y in house.exterior.coords]
                ls = [(x - a[0]) * ux + (y - a[1]) * uz for x, y in pts]
                gaps = [(min(hs) - min(ls), (min(ls) + min(hs)) / 2), (max(ls) - max(hs), (max(hs) + max(ls)) / 2)]
                gap, s = max(gaps)
                depth = max((x - a[0]) * nx + (y - a[1]) * nz for x, y in house.exterior.coords)
                if gap >= 3.4 and rnd.random() < 0.7:
                    k0 = Point(a[0] + ux * s, a[1] + uz * s)
                    k1 = Point(k0.x + nx * min(depth, 22), k0.y + nz * min(depth, 22))
                    g = LineString([k0, k1]).intersection(lot)
                    g = max(lines(g), key=lambda g: g.length, default=None)
                    if g is not None and g.length > 4:
                        cs = list(g.coords)
                        if Point(cs[-1]).distance(LineString([a, c])) < Point(cs[0]).distance(LineString([a, c])):
                            cs.reverse()
                        drive = {"p": [v for p in cs for v in r1(*p)], "w": 3.0, "kerb": r1(*cs[0]), "synth": True}
        rec["drive"] = drive

        if zone != "apartment" and a is not None:
            depth = min((x - a[0]) * nx + (y - a[1]) * nz for x, y in house.exterior.coords) + 0.6
            o = (a[0] + nx * depth, a[1] + nz * depth)
            cut = LineString([(o[0] - ux * 200, o[1] - uz * 200), (o[0] + ux * 200, o[1] + uz * 200)]).intersection(lot)
            split = max(lines(cut), key=lambda g: g.length, default=None)
            if split is not None:
                rec["split"] = [v for p in list(split.coords)[:: len(split.coords) - 1] for v in r1(*p)]
                behind = Polygon([(o[0] - ux * 200, o[1] - uz * 200), (o[0] + ux * 200, o[1] + uz * 200),
                                  (o[0] + ux * 200 + nx * 200, o[1] + uz * 200 + nz * 200), (o[0] - ux * 200 + nx * 200, o[1] - uz * 200 + nz * 200)])
                back = lot.intersection(behind)
                back = max([g for g in getattr(back, "geoms", [back]) if isinstance(g, Polygon)], key=lambda g: g.area, default=None)
                if back is not None:
                    fence = back.exterior.difference(house.buffer(0.35)).difference(osm_barrier)
                    for d in drawn:
                        fence = fence.difference(d)
                    if drive:
                        fence = fence.difference(LineString(list(zip(drive["p"][0::2], drive["p"][1::2]))).buffer(1.7))
                    returns = [g for g in lines(split.difference(house.buffer(0.35))) if g.length > 1.2]
                    if drive:
                        dl = LineString(list(zip(drive["p"][0::2], drive["p"][1::2])))
                        returns = [g for g in returns if g.distance(dl) > 1.0] or returns
                    if returns:
                        g = max(returns, key=lambda g: g.length)
                        gp = g.interpolate(0.5, normalized=True)
                        rec["gates"].append(r1(gp.x, gp.y, ux, uz, 1.1))
                        fence = fence.difference(gp.buffer(0.6))
                    parts = lines(fence)
                    rec["fence"] = [[v for p in g.coords for v in r1(*p)] for g in parts]
                    if parts:
                        drawn.append(unary_union(parts).buffer(0.5))
                        if len(drawn) > 60:
                            drawn.pop(0)
        out.append(rec)

    zone_list = [flat(list(z.exterior.coords)[:-1]) for z in getattr(zones, "geoms", [zones]) if isinstance(z, Polygon)]
    result = {"zones": zone_list, "lots": out, "barriers": out_barriers, "gateNodes": gate_nodes}
    path = ROOT / "data" / ("lots.json" if DISTRICT == "ubc" else f"lots-{DISTRICT}.json")
    path.write_text(json.dumps(result, separators=(",", ":")))
    zs = {z: sum(1 for l in out if l["zone"] == z) for z in REACH}
    print(f"{len(out)} lots {zs}, {sum(1 for l in out if l['drive'])} drives ({sum(1 for l in out if l['drive'] and not l['drive']['synth'])} OSM), "
          f"{sum(len(l['gates']) for l in out)} gates, {len(out_barriers)} barriers -> {path} ({path.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
