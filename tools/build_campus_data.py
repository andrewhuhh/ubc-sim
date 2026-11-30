"""Turn an Overpass export of UBC Point Grey into compact game data.

Usage (from the ubc-simulator directory):
    uv run --with shapely tools/build_campus_data.py --fetch
    uv run --with shapely tools/build_campus_data.py --input path/to/export.json
"""

import argparse
import json
import math
import random
import re
import urllib.parse
import urllib.request
from pathlib import Path

from shapely import affinity
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import linemerge, polygonize, unary_union
from shapely.prepared import prep

ROOT = Path(__file__).resolve().parent.parent
SOUTH, WEST, NORTH, EAST = 49.243, -123.263, 49.278, -123.226
LAT0, LON0 = 49.2605, -123.2445
KX = 111320 * math.cos(math.radians(LAT0))
KZ = 110574


def project(lat, lon):
    return ((lon - LON0) * KX, (LAT0 - lat) * KZ)


WORLD = box(*project(NORTH, WEST), *project(SOUTH, EAST))
CLIP = WORLD

AREA_TYPES = {
    ("landuse", "grass"): "grass",
    ("landuse", "meadow"): "grass",
    ("landuse", "village_green"): "grass",
    ("landuse", "recreation_ground"): "grass",
    ("landuse", "cemetery"): "grass",
    ("leisure", "park"): "park",
    ("leisure", "golf_course"): "grass",
    ("leisure", "garden"): "garden",
    ("leisure", "playground"): "plaza",
    ("leisure", "pitch"): "pitch",
    ("leisure", "stadium"): "pitch",
    ("leisure", "track"): "track",
    ("landuse", "farmland"): "farm",
    ("landuse", "allotments"): "farm",
    ("landuse", "farmyard"): "farm",
    ("landuse", "forest"): "wood",
    ("natural", "wood"): "wood",
    ("natural", "scrub"): "scrub",
    ("natural", "shrubbery"): "scrub",
    ("natural", "wetland"): "scrub",
    ("natural", "grassland"): "grass",
    ("natural", "beach"): "sand",
    ("natural", "sand"): "sand",
    ("natural", "water"): "water",
    ("leisure", "swimming_pool"): "pool",
    ("amenity", "parking"): "parking",
    ("landuse", "construction"): "dirt",
    ("landuse", "brownfield"): "dirt",
    ("highway", "pedestrian"): "plaza",
    ("highway", "footway"): "plaza",
}

ROADS = {
    "primary": 13, "primary_link": 8, "secondary": 11, "secondary_link": 7,
    "tertiary": 9, "tertiary_link": 6, "unclassified": 7, "residential": 7,
    "living_street": 6, "service": 4.5,
}
PATHS = {"footway": 2.6, "pedestrian": 7, "path": 2, "cycleway": 2.6, "steps": 2.6, "track": 3, "bridleway": 2}


def num(v):
    if v is None:
        return None
    m = re.match(r"\s*(-?\d+(?:\.\d+)?)", str(v).replace(",", "."))
    return float(m.group(1)) if m else None


def ring(geom):
    return [project(p["lat"], p["lon"]) for p in geom if p]


def clean(poly):
    poly = poly.buffer(0) if not poly.is_valid else poly
    poly = poly.intersection(CLIP)
    if poly.is_empty:
        return []
    if isinstance(poly, Polygon):
        return [poly]
    return [g for g in getattr(poly, "geoms", []) if isinstance(g, Polygon) and g.area > 1]


def way_polygon(el):
    pts = ring(el.get("geometry", []))
    if len(pts) < 4 or pts[0] != pts[-1]:
        return []
    return clean(Polygon(pts))


def relation_polygons(el):
    outers, inners = [], []
    for m in el.get("members", []):
        if m.get("type") != "way" or not m.get("geometry"):
            continue
        line = LineString(ring(m["geometry"]))
        (inners if m.get("role") == "inner" else outers).append(line)
    if not outers:
        return []
    outer = unary_union(list(polygonize(linemerge(outers))))
    if inners:
        outer = outer.difference(unary_union(list(polygonize(linemerge(inners)))))
    return clean(outer)


def polygons(el):
    return relation_polygons(el) if el["type"] == "relation" else way_polygon(el)


def flat(coords):
    out = []
    for x, z in coords:
        out += [round(x, 1), round(z, 1)]
    return out


def encode(poly, tolerance=0.3):
    poly = poly.simplify(tolerance, preserve_topology=True)
    if poly.is_empty or not isinstance(poly, Polygon):
        return None
    outer = list(poly.exterior.coords)[:-1]
    if len(outer) < 3:
        return None
    holes = [flat(list(r.coords)[:-1]) for r in poly.interiors if len(r.coords) > 3]
    return {"p": flat(outer), "h": holes} if holes else {"p": flat(outer)}


def building_height(tags, area):
    h = num(tags.get("height"))
    levels = num(tags.get("building:levels"))
    kind = tags.get("building") or tags.get("building:part") or "yes"
    if h is None and levels is not None:
        h = levels * 3.4 + (1 if levels > 0 else 0)
    if h is None:
        if kind in ("house", "detached", "terrace", "semidetached_house"):
            h = 8
        elif kind in ("shed", "garage", "hut", "kiosk", "greenhouse", "service", "garages"):
            h = 3.5
        elif kind == "roof":
            h = 4
        elif kind in ("apartments", "dormitory", "residential"):
            h = 16 if area > 400 else 9
        else:
            h = 4 if area < 80 else 8 if area < 500 else 13 if area < 2500 else 17
    min_h = num(tags.get("min_height"))
    if min_h is None and num(tags.get("building:min_level")) is not None:
        min_h = num(tags.get("building:min_level")) * 3.4
    if min_h is None and kind == "roof":
        min_h = max(h - 0.6, 2.8)
    if min_h is None and kind == "bridge":
        min_h = max(h - 2.5, 4)
    return round(max(h, 2.5), 1), round(min_h or 0, 1)


DETAIL_NUMBERS = {"l": "building:levels", "rl": "roof:levels", "rh": "roof:height"}
DETAIL_TEXT = {
    "rs": "roof:shape", "mt": "building:material", "c": "building:colour",
    "rc": "roof:colour", "rm": "roof:material", "a": "amenity",
}


def building_details(tags):
    out = {}
    for key, tag in DETAIL_NUMBERS.items():
        v = num(tags.get(tag))
        if v is not None and v >= 0:
            out[key] = round(v, 1)
    for key, tag in DETAIL_TEXT.items():
        if tags.get(tag):
            out[key] = tags[tag].strip().lower()
    if "building:part" in tags:
        out["pt"] = 1
    return out


def land_polygon(elements):
    lines = [LineString(ring(e["geometry"])) for e in elements
             if e.get("tags", {}).get("natural") == "coastline" and e.get("geometry")]
    ordered, rest = [], lines[:]
    first = max(rest, key=lambda l: l.coords[0][0])
    rest.remove(first)
    ordered.append(first)
    while rest:
        end = ordered[-1].coords[-1]
        nxt = min(rest, key=lambda l: Point(l.coords[0]).distance(Point(end)))
        rest.remove(nxt)
        ordered.append(nxt)
    coast = [c for line in ordered for c in line.coords]
    sx, sz = coast[0]
    ex, ez = coast[-1]
    far_e, far_s = WORLD.bounds[2] + 400, WORLD.bounds[3] + 400
    shape = [(far_e, sz)] + coast + [(ex, far_s), (far_e, far_s)]
    land = Polygon(shape).buffer(0).intersection(WORLD.buffer(300, join_style=2))
    if isinstance(land, MultiPolygon):
        land = max(land.geoms, key=lambda g: g.area)
    return land


def scatter(region, density, rng, cap):
    if region.is_empty:
        return []
    minx, minz, maxx, maxz = region.bounds
    target = min(int(region.area * density), cap)
    pr = prep(region)
    pts, tries = [], 0
    while len(pts) < target and tries < target * 30:
        tries += 1
        x, z = rng.uniform(minx, maxx), rng.uniform(minz, maxz)
        if pr.contains(Point(x, z)):
            pts.append((x, z))
    return pts


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fetch", action="store_true", help="download fresh data from Overpass")
    ap.add_argument("--input", default=str(ROOT / "tools" / "osm-export.json"))
    ap.add_argument("--output", default=str(ROOT / "data" / "campus.json"))
    args = ap.parse_args()

    src = Path(args.input)
    if args.fetch:
        q = (ROOT / "tools" / "query.overpassql").read_text().replace("{{bbox}}", f"{SOUTH},{WEST},{NORTH},{EAST}")
        req = urllib.request.Request(
            "https://overpass-api.de/api/interpreter",
            data=urllib.parse.urlencode({"data": q}).encode(),
            headers={"User-Agent": "ubc-simulator-data-builder/1.0", "Accept": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=240) as resp:
            src.write_bytes(resp.read())
    elements = json.loads(src.read_text())["elements"]

    global CLIP
    land = land_polygon(elements)
    CLIP = land.intersection(WORLD)
    rng = random.Random(49)
    buildings, areas, roads, trees, pois = [], [], [], [], []
    building_shapes, road_lines = [], []
    part_union = unary_union([
        poly for el in elements
        if "building:part" in el.get("tags", {}) and not num(el["tags"].get("min_height")) and el["tags"].get("building:part") != "roof"
        for poly in polygons(el)
    ])

    for el in elements:
        tags = el.get("tags", {})
        if "building" in tags or "building:part" in tags:
            if tags.get("building") in ("no", "construction", "ruins") or tags.get("location") == "underground":
                continue
            for poly in polygons(el):
                if "building:part" not in tags and not part_union.is_empty and poly.intersection(part_union).area > 0.8 * poly.area:
                    continue
                h, mh = building_height(tags, poly.area)
                enc = encode(poly, 0.25)
                if not enc:
                    continue
                enc.update({"H": h, "id": el["id"] % 9973})
                if mh:
                    enc["m"] = mh
                if tags.get("name"):
                    enc["n"] = tags["name"]
                kind = tags.get("building", "yes")
                if kind not in ("yes", "university"):
                    enc["k"] = kind
                enc.update(building_details(tags))
                buildings.append(enc)
                if mh < 2:
                    building_shapes.append(poly)
            continue

        hw = tags.get("highway")
        if hw and el["type"] == "way" and el.get("geometry"):
            if tags.get("area") == "yes" or (hw == "pedestrian" and el["geometry"][0] == el["geometry"][-1] and tags.get("area") != "no" and len(el["geometry"]) > 4 and tags.get("area") == "yes"):
                for poly in way_polygon(el):
                    enc = encode(poly)
                    if enc:
                        enc["t"] = "plaza"
                        areas.append(enc)
                continue
            if tags.get("tunnel") in ("yes", "building_passage") or tags.get("indoor") == "yes" or num(tags.get("layer") or 0) < 0:
                continue
            width = ROADS.get(hw) or PATHS.get(hw)
            if not width:
                continue
            line = LineString(ring(el["geometry"])).intersection(CLIP)
            if line.is_empty:
                continue
            parts = [line] if isinstance(line, LineString) else [g for g in getattr(line, "geoms", []) if isinstance(g, LineString)]
            for part in parts:
                part = part.simplify(0.4)
                if len(part.coords) < 2:
                    continue
                road = {"t": "road" if hw in ROADS else "steps" if hw == "steps" else "path", "w": width, "p": flat(part.coords)}
                if tags.get("name"):
                    road["n"] = tags["name"]
                roads.append(road)
                road_lines.append(part.buffer(width / 2 + 0.5))
            continue

        kind = None
        for (k, v), t in AREA_TYPES.items():
            if k != "highway" and tags.get(k) == v:
                kind = t
                break
        if tags.get("water") and not kind:
            kind = "water"
        if kind == "parking" and (tags.get("parking") == "underground" or tags.get("layer", "0").startswith("-")):
            kind = None
        if kind and el["type"] in ("way", "relation"):
            for poly in polygons(el):
                enc = encode(poly, 0.5)
                if enc:
                    enc["t"] = kind
                    if tags.get("name"):
                        enc["n"] = tags["name"]
                    areas.append(enc)
                    if kind == "wood":
                        areas[-1]["_poly"] = poly

        if tags.get("natural") == "tree" and el["type"] == "node":
            x, z = project(el["lat"], el["lon"])
            if CLIP.contains(Point(x, z)):
                conifer = tags.get("leaf_type") == "needleleaved" or (tags.get("leaf_type") != "broadleaved" and rng.random() < 0.45)
                trees.append([round(x, 1), round(z, 1), round(rng.uniform(0.8, 1.3), 2), 1 if conifer else 0])

        is_monument = tags.get("historic") in ("monument", "memorial") and tags.get("name") and el["type"] == "node"
        if tags.get("amenity") == "fountain" or tags.get("man_made") == "flagpole" or is_monument or tags.get("tourism") in ("artwork", "attraction", "museum", "viewpoint"):
            if el["type"] == "node":
                x, z = project(el["lat"], el["lon"])
            else:
                shapes = polygons(el)
                if not shapes:
                    continue
                c = shapes[0].centroid
                x, z = c.x, c.y
            if not WORLD.contains(Point(x, z)):
                continue
            if tags.get("amenity") == "fountain":
                kind = "fountain"
            elif tags.get("man_made") == "flagpole":
                kind = "flagpole"
            elif "cairn" in tags.get("name", "").lower():
                kind = "cairn"
            else:
                kind = tags.get("artwork_type") or tags.get("tourism") or tags.get("memorial") or "monument"
            poi = {"t": kind, "x": round(x, 1), "z": round(z, 1)}
            name = tags.get("name") or (tags.get("flag:name") if kind == "flagpole" else None)
            if name:
                poi["n"] = name
            pois.append(poi)

    blocked = unary_union(building_shapes + road_lines)
    wood = unary_union([a.pop("_poly") for a in areas if "_poly" in a])
    for x, z in scatter(wood.difference(blocked), 1 / 170, rng, 16000):
        trees.append([round(x, 1), round(z, 1), round(rng.uniform(0.85, 1.6), 2), 1 if rng.random() < 0.8 else 0])
    parks = unary_union([Polygon(list(zip(a["p"][0::2], a["p"][1::2]))).buffer(0) for a in areas if a["t"] in ("park", "garden", "grass")])
    for x, z in scatter(parks.difference(blocked).difference(wood), 1 / 1400, rng, 2500):
        trees.append([round(x, 1), round(z, 1), round(rng.uniform(0.7, 1.2), 2), 1 if rng.random() < 0.5 else 0])

    order = ["farm", "grass", "park", "garden", "scrub", "wood", "dirt", "sand", "pitch", "track", "parking", "plaza", "pool", "water"]
    areas.sort(key=lambda a: order.index(a["t"]))

    out = {
        "origin": {"lat": LAT0, "lon": LON0, "kx": KX, "kz": KZ},
        "bounds": [round(v, 1) for v in WORLD.bounds],
        "land": encode(land, 1.5),
        "buildings": buildings,
        "areas": areas,
        "roads": roads,
        "trees": trees,
        "pois": pois,
    }
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    Path(args.output).write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    print(f"{len(buildings)} buildings, {len(areas)} areas, {len(roads)} roads, {len(trees)} trees, {len(pois)} pois -> {args.output}")


if __name__ == "__main__":
    main()
