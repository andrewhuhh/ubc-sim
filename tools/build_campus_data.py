"""Turn an Overpass export of UBC Point Grey into compact game data.

Usage (from the ubc-simulator directory):
    uv run --with shapely tools/build_campus_data.py --fetch
    uv run --with shapely tools/build_campus_data.py --input path/to/export.json
    uv run --with shapely tools/build_campus_data.py --furniture --fetch

--furniture only refreshes the street furniture list (benches, bins, bike racks...)
in an existing data/campus.json from tools/osm-furniture.json, leaving the rest as is.
"""

import argparse
import json
import math
import random
import re
import time
import urllib.error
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

FURNITURE = [
    ("amenity", "bench", "bench"),
    ("leisure", "picnic_table", "picnic"),
    ("amenity", "picnic_table", "picnic"),
    ("amenity", "waste_basket", "bin"),
    ("amenity", "recycling", "recycle"),
    ("amenity", "waste_disposal", "dumpster"),
    ("amenity", "bicycle_parking", "rack"),
    ("amenity", "drinking_water", "water"),
    ("amenity", "post_box", "post"),
    ("amenity", "telephone", "phone"),
    ("emergency", "phone", "sos"),
    ("amenity", "vending_machine", "vending"),
    ("amenity", "bicycle_repair_station", "fixit"),
    ("barrier", "bollard", "bollard"),
    ("tourism", "information", "board"),
]
COMPASS = {"N": 0, "NNE": 22.5, "NE": 45, "ENE": 67.5, "E": 90, "ESE": 112.5, "SE": 135, "SSE": 157.5,
           "S": 180, "SSW": 202.5, "SW": 225, "WSW": 247.5, "W": 270, "WNW": 292.5, "NW": 315, "NNW": 337.5}


def furniture_kind(tags):
    if tags.get("indoor") == "yes" or tags.get("location") in ("indoor", "underground") or num(tags.get("level") or 0) not in (0, None):
        return None
    for key, value, kind in FURNITURE:
        if tags.get(key) != value:
            continue
        if kind == "board" and tags.get("information") not in ("board", "map"):
            return None
        if kind == "bench" and tags.get("backrest") == "no":
            return "seat"
        if kind == "rack" and tags.get("bicycle_parking") in ("shed", "building", "lockers", "floor", "wall_loops"):
            return None
        return kind
    return None


def furniture(elements, blocked):
    """Street furniture as {kind: [x, z, facing, size, ...]}; facing is compass degrees or -1, size the rack capacity."""
    out = {}
    pr = prep(blocked) if not blocked.is_empty else None
    for el in elements:
        if el["type"] != "node":
            continue
        tags = el.get("tags", {})
        kind = furniture_kind(tags)
        if not kind:
            continue
        x, z = project(el["lat"], el["lon"])
        if not WORLD.contains(Point(x, z)) or (pr and pr.contains(Point(x, z))):
            continue
        d = tags.get("direction", "").strip().upper()
        facing = COMPASS.get(d, num(d))
        size = int(min(num(tags.get("capacity")) or 0, 40)) if kind == "rack" else 0
        out.setdefault(kind, []).extend([round(x, 1), round(z, 1), round(facing) % 360 if facing is not None else -1, size])
    return dict(sorted(out.items()))


def overpass(query_file, out_path, endpoint="https://overpass-api.de/api/interpreter"):
    q = (ROOT / "tools" / query_file).read_text().replace("{{bbox}}", f"{SOUTH},{WEST},{NORTH},{EAST}")
    for attempt in range(6):
        req = urllib.request.Request(
            endpoint,
            data=urllib.parse.urlencode({"data": q}).encode(),
            headers={"User-Agent": "ubc-simulator-data-builder/1.0", "Accept": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=240) as resp:
                body = resp.read()
            json.loads(body)
            out_path.write_bytes(body)
            return
        except (urllib.error.URLError, json.JSONDecodeError) as e:
            wait = 15 * 2 ** attempt
            print(f"Overpass busy ({e}), retrying in {wait}s")
            time.sleep(wait)
    raise SystemExit("Overpass did not answer")


def refresh_furniture(args):
    src = ROOT / "tools" / "osm-furniture.json"
    if args.fetch:
        overpass("furniture.overpassql", src, args.endpoint)
    data_path = Path(args.output)
    text = data_path.read_text(encoding="utf-8")
    data = json.loads(text)
    solid = [Polygon(list(zip(b["p"][0::2], b["p"][1::2]))).buffer(0) for b in data["buildings"] if b.get("m", 0) < 2 and b.get("k") != "roof"]
    data["furniture"] = furniture(json.loads(src.read_text())["elements"], unary_union(solid))
    data_path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print({k: len(v) // 4 for k, v in data["furniture"].items()}, "->", data_path)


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


SHOP_AMENITIES = {
    "cafe": "cafe", "restaurant": "food", "fast_food": "food", "food_court": "food", "ice_cream": "cafe",
    "bar": "bar", "pub": "bar", "bank": "bank", "pharmacy": "pharmacy", "post_office": "service",
    "bureau_de_change": "service", "dentist": "service", "doctors": "service", "clinic": "service",
}
SHOP_KINDS = {
    "books": "books", "convenience": "grocery", "supermarket": "grocery", "greengrocer": "grocery", "bakery": "cafe",
    "deli": "food", "alcohol": "grocery", "chemist": "pharmacy", "hairdresser": "service", "beauty": "service",
    "optician": "service", "dry_cleaning": "service", "laundry": "service", "copyshop": "service", "bicycle": "shop",
    "clothes": "shop", "gift": "shop", "mobile_phone": "shop", "computer": "shop", "electronics": "shop",
}


def shop_entry(el, tags):
    """A named storefront (shop=* or a food, drink, bank or pharmacy amenity) as {n, t, k, x, z, lv}."""
    kind = tags.get("shop")
    if kind:
        cat = SHOP_KINDS.get(kind, "shop")
    elif tags.get("amenity") in SHOP_AMENITIES:
        kind = tags["amenity"]
        cat = SHOP_AMENITIES[kind]
    else:
        return None
    name = tags.get("name") or tags.get("brand")
    if not name or kind in ("vacant", "no"):
        return None
    if el["type"] == "node":
        x, z = project(el["lat"], el["lon"])
    else:
        shapes = polygons(el)
        if not shapes:
            return None
        c = shapes[0].representative_point()
        x, z = c.x, c.y
    if not WORLD.contains(Point(x, z)):
        return None
    out = {"n": name.strip(), "t": cat, "k": kind, "x": round(x, 1), "z": round(z, 1)}
    level = tags.get("level") or tags.get("addr:floor")
    if level and re.match(r"^-?\d+(\.\d+)?$", level.split(";")[0].strip()):
        out["lv"] = float(level.split(";")[0])
    if tags.get("cuisine"):
        out["c"] = tags["cuisine"].split(";")[0].replace("_", " ")
    return out


def shop_list(elements):
    shops, seen = [], set()
    for el in elements:
        s = shop_entry(el, el.get("tags", {}))
        if not s or (s["n"], round(s["x"]), round(s["z"])) in seen:
            continue
        seen.add((s["n"], round(s["x"]), round(s["z"])))
        shops.append(s)
    shops.sort(key=lambda s: (s["x"], s["z"]))
    return shops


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
    ap.add_argument("--furniture", action="store_true", help="only refresh the street furniture in an existing campus.json")
    ap.add_argument("--shops-only", action="store_true", help="refresh only the storefront list in an existing campus.json")
    ap.add_argument("--endpoint", default="https://overpass-api.de/api/interpreter")
    args = ap.parse_args()
    if args.furniture:
        return refresh_furniture(args)

    if args.shops_only:
        src = ROOT / "tools" / "osm-shops.json"
        overpass("query-shops.overpassql", src, args.endpoint)
        elements = json.loads(src.read_text())["elements"]
        data = json.loads(Path(args.output).read_text())
        data["shops"] = shop_list(elements)
        Path(args.output).write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False))
        print(f"{len(data['shops'])} shops -> {args.output}")
        return

    src = Path(args.input)
    if args.fetch:
        overpass("query.overpassql", src, args.endpoint)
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
        "furniture": furniture(elements, unary_union(building_shapes)),
        "shops": shop_list(elements),
    }
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    Path(args.output).write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    print(f"{len(buildings)} buildings, {len(areas)} areas, {len(roads)} roads, {len(trees)} trees, {len(pois)} pois -> {args.output}")


if __name__ == "__main__":
    main()
