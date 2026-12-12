"""Turn an Overpass export of UBC Point Grey into compact game data.

Usage (from the ubc-simulator directory):
    uv run --with shapely tools/build_campus_data.py --fetch
    uv run --with shapely tools/build_campus_data.py --input path/to/export.json
    uv run --with shapely tools/build_campus_data.py --furniture --fetch
    uv run --with shapely tools/build_campus_data.py --vehicles --fetch
    uv run --with shapely tools/build_campus_data.py --stops
    uv run --with shapely tools/build_campus_data.py --overlaps
    uv run --with shapely tools/build_campus_data.py --heights

--furniture only refreshes the street furniture list (benches, bins, bike racks...)
in an existing data/campus.json from tools/osm-furniture.json, leaving the rest as is.
--vehicles does the same for parked cars (OSM parking lots and tagged parking lanes)
and buses (UBC Exchange bays and bus stops) from tools/osm-vehicles.json.
--stops does the same for the bus stops (fast-travel points), from the same tools/osm-vehicles.json.
--overlaps only resolves overlapping building parts (see separate_parts) in an existing data/campus.json.
--heights only applies the measured heights in tools/data/heights.json (tools/build_heights.py) to an existing data/campus.json;
a full rebuild applies them too.
--widths only narrows the one-way carriageways of an existing data/campus.json to their lanes (osm_control.carriageway, which a
full rebuild applies too), finding parking lanes from the cars parked along them, then fits the roads to UBC's measured road
outlines (road_fit.py, which a full rebuild applies too), moving the parked cars and the control nodes (ctl) with them.
--vegetation only refreshes the "veg" key (real tree crowns, shrubs, hedges) from tools/osm-vegetation.json and a window of
Meta/WRI's 1 m canopy height map cut into tools/canopy-ubc.tif; run it with --with rasterio --with scipy as well.
--fill only refreshes "veg.fill", the forest filler for the coast belt and around Nitobe (forest_fill), from the same
canopy window; --vegetation refreshes it too.
A full rebuild keeps the existing "veg" key.
--survey only puts UBC's surveyed campus trees in place of the generated ones inside the surveyed area (survey_trees.py,
which a full rebuild applies too) and writes veg.survey; it runs once on a campus.json.
"""

import argparse
import json
import math
import os
import random
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from shapely import affinity, set_precision
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import linemerge, polygonize, unary_union
from shapely.prepared import prep
from shapely.strtree import STRtree

from osm_control import PARKING_LANE, carriageway, road_attrs, road_control
from osm_utilities import power
from osm_sites import entrances, extra_pois, meta, sites, surface
from road_fit import fit_roads, road_outlines
from survey_trees import apply_survey

ROOT = Path(__file__).resolve().parent.parent
SOUTH, WEST, NORTH, EAST = 49.2396090, -123.273, 49.2825, -123.2159356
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
# Trails OSM doesn't have that a race course needs, kept like any other path: the singletrack from Iron Knee Trail to
# Powerline Trail on the Pacific Spirit Gravel course (the two trails pass without a shared node).
# OSM ways whose tags are missing what photos and sources show, merged over the OSM tags before anything reads them;
# a None value drops that tag.
TAG_FIXES = {
    83429055: {"building:material": "concrete", "building:colour": "#b3ac9f"},  # Walter Gage East Tower: warm grey precast (photos)
    83429056: {"building:material": "concrete", "building:colour": "#b3ac9f"},  # Walter Gage South Tower
    83429058: {"building:levels": "19", "building:material": "concrete", "building:colour": "#b3ac9f"},  # Walter Gage North Tower: one of three identical towers; OSM tags South and East with 19
    36810751: {"building:levels": "2"},  # Old Administration Building (1925): two storeys under a flat roof (Commons photos)
    98837484: {"building:levels": "18"},  # Marine Drive Residence Building 1 (Simon K.Y. Lee HKU-UBC House): 18-storey tower (UBC LCA report, 2010)
    98837489: {"building:levels": "18"},  # Marine Drive Residence Building 4: 18-storey tower (same report)
    98837492: {"building:levels": "5"},  # Marine Drive Residence Building 2: the 5-storey podium (same report)
    1414170847: {"landuse": None, "construction": None, "name": None},  # Jack Bell Building Renewal: reopened March 2026 (facilities.ubc.ca, Apr 17 2026)
    258742026: {"building:levels": "4"},  # Allard Hall (Allard School of Law): four storeys (allard.ubc.ca/about-us/allard-hall)
    89185122: {"building:levels": "4"},  # Forest Sciences Centre: four-storey lab and office blocks (woodtour.forestry.ubc.ca)
    99272772: {"building:levels": "3"},  # Health Sciences Parkade: "3 and 1/2 floor parkade" (UBC Archives, campus buildings)
    98838327: {"building:levels": "2"},  # University Services Building: two storeys (Atlas Anchor project page)
    98824374: {"building:levels": "3", "roof:shape": "gabled"},  # Fairview Crescent: 3-storey wood-frame townhouses under asphalt-shingle roofs (UBC SEEDS LCA of Fairview Crescent)
    98824376: {"building:levels": "3", "roof:shape": "gabled"},  # Fairview Crescent: same
    98824379: {"building:levels": "3", "roof:shape": "gabled"},  # Fairview Crescent: same
    98824380: {"building:levels": "3", "roof:shape": "gabled"},  # Fairview Crescent: same
    98824399: {"building:levels": "3", "roof:shape": "gabled"},  # Fairview Crescent: same
    98824408: {"building:levels": "3", "roof:shape": "gabled"},  # Fairview Crescent: same
    1537359319: {"building:levels": "6", "height": "32"},  # The Edge: six storeys over 5 m slab to slab, topped out Nov 2026 (Axiom Builders)
}
AUTHORED_PATHS = [{"t": "path", "w": 2, "p": [1497.5, 1147.7, 1515, 1160, 1528, 1172, 1536, 1186, 1538, 1199.6], "s": "dirt"}]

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
    ("emergency", "fire_hydrant", "hydrant"),
    ("amenity", "bicycle_rental", "mobi"),
    ("amenity", "toilets", "toilets"),
    ("man_made", "mast", "mast"),
    ("power", "pole", "pole"),
    ("power", "tower", "tower"),
    ("power", "transformer", "transformer"),
    ("man_made", "street_cabinet", "cabinet"),
    ("man_made", "manhole", "manhole"),
    ("amenity", "parking_entrance", "parkade"),
    ("amenity", "car_sharing", "carshare"),
    ("barrier", "kerb", "kerb"),
    ("highway", "street_lamp", "lamp"),
]
KERBS = {"flush": 0, "lowered": 1, "raised": 2, "rolled": 3, "no": 0}
COMPASS = {"N": 0, "NNE": 22.5, "NE": 45, "ENE": 67.5, "E": 90, "ESE": 112.5, "SE": 135, "SSE": 157.5,
           "S": 180, "SSW": 202.5, "SW": 225, "WSW": 247.5, "W": 270, "WNW": 292.5, "NW": 315, "NNW": 337.5}


TREE_GENUS = {"quercus": 0, "ulmus": 0, "platanus": 0, "fagus": 0, "tilia": 0, "fraxinus": 0, "acer": 1, "betula": 1, "liquidambar": 1,
              "cercidiphyllum": 2, "prunus": 2, "malus": 2, "magnolia": 2, "cornus": 2, "pseudotsuga": 3, "abies": 3, "picea": 3,
              "pinus": 3, "tsuga": 3, "thuja": 4, "chamaecyparis": 4, "cupressus": 4, "sequoiadendron": 4}
TREE_SMALL = {"acer palmatum": 2, "japanese maple": 2}
# OSM tree nodes that photos show gone: the Nest Knoll's concrete seat steps are open (Commons, Flickr 32602420590).
TREE_DROPS = {6358838857, 6358838858, 6358838859}


def tree_species(tags):
    """Index into world/trees.js SPECIES (oak, maple, ornamental, fir, cedar) from species/genus tags, or None."""
    names = [(tags.get(k) or "").strip().lower() for k in ("species", "genus", "species:en")]
    for n in names:
        if n in TREE_SMALL:
            return TREE_SMALL[n]
    for n in names:
        if n and n.split()[0] in TREE_GENUS:
            return TREE_GENUS[n.split()[0]]
    en = names[2]
    for word, sp in (("oak", 0), ("maple", 1), ("fir", 3), ("cedar", 4)):
        if word in en:
            return sp
    return None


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


def clearance(v):
    """maxheight in centimetres (metres or feet and inches), 210 when missing."""
    m = re.match(r"\s*(\d+)'\s*(\d+)?", v or "")
    if m:
        return round((int(m[1]) * 12 + int(m[2] or 0)) * 2.54)
    return round((num(v) or 2.1) * 100)


def furniture(elements, blocked):
    """Street furniture as {kind: [x, z, facing, size, ...]}; facing is compass degrees or -1, size the rack or dock capacity,
    a mast's height, for a playground the side of its square-equivalent area in metres, a parking entrance's clearance in cm,
    a car-share bay's operator (1 Modo, 2 Evo, 0 other), or for a kerb its kind (0 flush, 1 lowered, 2 raised, 3 rolled) plus 10
    with tactile paving."""
    out = {}
    pr = prep(blocked) if not blocked.is_empty else None
    for el in elements:
        if el["type"] == "way" and el.get("tags", {}).get("leisure") == "playground" and len(el.get("geometry", [])) >= 4:
            poly = Polygon([project(g["lat"], g["lon"]) for g in el["geometry"]]).buffer(0)
            c = poly.representative_point()
            if poly.area >= 40 and WORLD.contains(c) and not (pr and pr.contains(c)):
                out.setdefault("playground", []).extend([round(c.x, 1), round(c.y, 1), -1, int(min(poly.area ** 0.5, 60))])
            continue
        if el["type"] != "node":
            continue
        tags = el.get("tags", {})
        kind = furniture_kind(tags)
        if not kind:
            continue
        x, z = project(el["lat"], el["lon"])
        if not WORLD.contains(Point(x, z)) or (kind != "parkade" and pr and pr.contains(Point(x, z))):
            continue
        d = tags.get("direction", "").strip().upper()
        facing = COMPASS.get(d, num(d))
        size = int(min(num(tags.get("capacity")) or 0, 40)) if kind in ("rack", "mobi") else 0
        if kind == "carshare":
            size = {"Modo": 1, "Evo": 2}.get(tags.get("operator") or tags.get("name"), 0)
        if kind == "parkade":
            size = clearance(tags.get("maxheight"))
        if kind == "kerb":
            size = KERBS.get(tags.get("kerb"), 1) + (10 if tags.get("tactile_paving") in ("yes", "contrasted", "incorrect") else 0)
        if kind == "mast":
            size = int(min(num(tags.get("height")) or (18 if tags.get("tower:type") == "lighting" else 40), 80))
        if kind == "hydrant" and tags.get("fire_hydrant:type") not in (None, "pillar"):
            continue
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


LANE_PARKING = PARKING_LANE
CAR_L, CAR_W, BUS_L, BUS_W = 4.6, 1.9, 18.3, 2.6


def rect(x, z, ux, uz, hl, hw):
    vx, vz = -uz, ux
    return Polygon([(x + ux * hl + vx * hw, z + uz * hl + vz * hw), (x - ux * hl + vx * hw, z - uz * hl + vz * hw),
                    (x - ux * hl - vx * hw, z - uz * hl - vz * hw), (x + ux * hl - vx * hw, z + uz * hl - vz * hw)])


def lane_sides(tags):
    sides = set()
    for side in ("both", "left", "right"):
        v = tags.get(f"parking:{side}") or tags.get(f"parking:lane:{side}")
        if v in LANE_PARKING:
            sides |= {"left", "right"} if side == "both" else {side}
    return sides


def vehicles(elements, data):
    """Parked cars and buses as {car: [x, z, yaw(deg), ...], bus: [...]}; yaw turns the model's +z nose."""
    rng = random.Random(1916)
    pairs = lambda p: list(zip(p[0::2], p[1::2]))
    solid = unary_union([Polygon(pairs(b["p"])).buffer(0) for b in data["buildings"] if b.get("m", 0) < 2 and b.get("k") != "roof"]).buffer(0.5)
    walk = unary_union([LineString(pairs(r["p"])).buffer(r["w"] / 2 + 0.4, cap_style=2) for r in data["roads"] if r["t"] != "road" and len(r["p"]) >= 4])
    roads = [(LineString(pairs(r["p"])), r["w"] / 2) for r in data["roads"] if r["t"] == "road" and len(r["p"]) >= 4]
    road_area = unary_union([g.buffer(hw, cap_style=2) for g, hw in roads])
    stops = [project(e["lat"], e["lon"]) for e in elements if e["type"] == "node" and e.get("tags", {}).get("highway") == "bus_stop"]
    crossings = unary_union([Point(project(e["lat"], e["lon"])).buffer(5) for e in elements if e["type"] == "node" and e.get("tags", {}).get("highway") == "crossing"])
    no_car = unary_union([solid, walk, crossings] + [Point(s).buffer(16) for s in stops])
    pr_no, pr_road = prep(no_car), prep(road_area)
    aisles = [LineString(ring(e["geometry"])) for e in elements if e["type"] == "way" and e.get("tags", {}).get("service") == "parking_aisle" and len(e.get("geometry", [])) >= 2]
    cars, taken, stalls = [], [], []
    run = []

    def stall(x, z, ux, uz, bx, bz, kind, ok):
        """Collects marked stalls as runs [x0, z0, along deg, count, back deg, kind]: kind 0 is a 2.7 m bay, 1 a 6.4 m parallel space."""
        if ok:
            run.append((x, z, ux, uz, bx, bz, kind))
            return
        if run:
            x0, z0, ux0, uz0, bx0, bz0, k0 = run[0]
            stalls.extend([round(x0, 2), round(z0, 2), round(math.degrees(math.atan2(ux0, uz0)), 2), len(run), round(math.degrees(math.atan2(bx0, bz0))) % 360, k0])
            run.clear()

    def put(poly, x, z, ux, uz, keep):
        if rng.random() > keep or pr_no.intersects(poly) or any(t.intersects(poly) for t in taken[-400:]):
            return
        taken.append(poly)
        yaw = math.degrees(math.atan2(ux, uz)) + (180 if rng.random() < 0.5 else 0)
        cars.extend([round(x, 2), round(z, 2), round(yaw) % 360])

    lots = 0
    for el in elements:
        tags = el.get("tags", {})
        if tags.get("amenity") != "parking" or tags.get("parking") in ("multi-storey", "underground", "rooftop", "garage", "carports") or tags.get("location") == "underground":
            continue
        for lot in polygons(el):
            if lot.area < 30 or lot.intersection(solid).area > lot.area * 0.3:
                continue
            lots += 1
            inner = prep(lot.buffer(-0.25))
            keep = rng.uniform(0.2, 0.45)
            mine = [a.intersection(lot.buffer(2)) for a in aisles if a.intersects(lot)]
            mine = [g for m in mine for g in ([m] if isinstance(m, LineString) else getattr(m, "geoms", [])) if isinstance(g, LineString) and g.length > 4]
            if mine:
                for line in mine:
                    c = list(line.coords)
                    for (ax, az), (bx, bz) in zip(c, c[1:]):
                        L = math.hypot(bx - ax, bz - az)
                        if L < 3:
                            continue
                        ux, uz = (bx - ax) / L, (bz - az) / L
                        bays = {-1: [], 1: []}
                        for k in range(int(L // 2.7)):
                            t = 1.35 + k * 2.7
                            for s in (-1, 1):
                                x, z = ax + ux * t - uz * s * 5.05, az + uz * t + ux * s * 5.05
                                poly = rect(x, z, -uz, ux, CAR_L / 2, CAR_W / 2)
                                ok = inner.contains(poly) and not pr_road.intersects(poly)
                                bays[s].append((x, z, ok and not pr_no.intersects(poly)))
                                if ok:
                                    put(poly, x, z, -uz, ux, keep)
                        for s, row in bays.items():
                            for x, z, ok in row + [(0, 0, False)]:
                                stall(x, z, ux, uz, -uz * s, ux * s, 0, ok)
                continue
            mrr = lot.minimum_rotated_rectangle
            if not isinstance(mrr, Polygon):
                continue
            q = list(mrr.exterior.coords)
            e1, e2 = (q[1][0] - q[0][0], q[1][1] - q[0][1]), (q[2][0] - q[1][0], q[2][1] - q[1][1])
            (lx, lz), (sx, sz) = (e1, e2) if math.hypot(*e1) >= math.hypot(*e2) else (e2, e1)
            Lg, Ws = math.hypot(lx, lz), math.hypot(sx, sz)
            ux, uz, vx, vz = lx / Lg, lz / Lg, sx / Ws, sz / Ws
            cx, cz = mrr.centroid.x, mrr.centroid.y
            if Ws < 4.6 or tags.get("parking") in ("street_side", "lane") and Ws < 7:
                parallel = Ws < 4.6
                step, hl, hw = (6.4, CAR_L / 2, CAR_W / 2) if parallel else (2.7, CAR_W / 2, CAR_L / 2)
                for k in range(int(Lg // step)):
                    t = -Lg / 2 + step / 2 + k * step
                    x, z = cx + ux * t, cz + uz * t
                    poly = rect(x, z, ux, uz, hl, hw)
                    stall(x, z, ux, uz, vx, vz, 1 if parallel else 0, inner.contains(poly) and not pr_no.intersects(poly))
                    if inner.contains(poly):
                        put(poly, x, z, ux if parallel else vx, uz if parallel else vz, keep)
                stall(0, 0, 0, 0, 0, 0, 0, False)
                continue
            period = 16.9
            rows = [o for j in range(int(Ws // period) + 1) for o in (j * period + 2.6, j * period + 7.8)]
            for o in rows:
                off = -Ws / 2 + o
                for k in range(int(Lg // 2.7)):
                    t = -Lg / 2 + 1.35 + k * 2.7
                    x, z = cx + ux * t + vx * off, cz + uz * t + vz * off
                    poly = rect(x, z, vx, vz, CAR_L / 2, CAR_W / 2)
                    ok = inner.contains(poly) and not pr_road.intersects(poly)
                    stall(x, z, ux, uz, -vx, -vz, 0, ok and not pr_no.intersects(poly))
                    if ok:
                        put(poly, x, z, vx, vz, keep)
                stall(0, 0, 0, 0, 0, 0, 0, False)
    lot_cars = len(cars) // 3

    junctions = unary_union([Point(p).buffer(12) for g, _ in roads for p in (g.coords[0], g.coords[-1])])
    pr_junction = prep(junctions)
    for el in elements:
        tags = el.get("tags", {})
        if el["type"] != "way" or not tags.get("highway") or tags.get("amenity"):
            continue
        sides = lane_sides(tags)
        if not sides:
            continue
        line = LineString(ring(el["geometry"]))
        hw = min(((g.distance(line.interpolate(0.5, normalized=True)), w) for g, w in roads), default=(99, 3.5))[1]
        c = list(line.coords)
        for (ax, az), (bx, bz) in zip(c, c[1:]):
            L = math.hypot(bx - ax, bz - az)
            if L < 7:
                continue
            ux, uz = (bx - ax) / L, (bz - az) / L
            for side in sides:
                s = 1 if side == "right" else -1
                off = max(hw - 1.15, 2.2)
                for k in range(int((L - 1) // 6.4)):
                    t = 3.7 + k * 6.4
                    x, z = ax + ux * t - uz * s * off, az + uz * t + ux * s * off
                    poly = rect(x, z, ux, uz, CAR_L / 2, CAR_W / 2)
                    if not pr_junction.intersects(poly):
                        put(poly, x, z, ux * s, uz * s, 0.55)

    buses = []
    exchange = [project(e["lat"], e["lon"]) for e in elements if e["type"] == "node" and re.match(r"UBC Exchange Bay", e.get("tags", {}).get("name", ""))]
    street = [project(e["lat"], e["lon"]) for e in elements if e["type"] == "node" and e.get("tags", {}).get("highway") == "bus_stop"
              and not re.match(r"UBC Exchange", e.get("tags", {}).get("name", "")) and WORLD.contains(Point(project(e["lat"], e["lon"])))]
    street.sort(key=lambda p: math.hypot(p[0] + 230, p[1] + 700))
    picks = [(p, True) for i, p in enumerate(sorted(exchange)) if i % 2 == 0] + [(p, False) for p in street[:24:3]]
    for (sx, sz), bay in picks:
        best = min(((g.distance(Point(sx, sz)), g, w) for g, w in roads), key=lambda r: r[0], default=None)
        if not best or best[0] > 14:
            continue
        _, g, w = best
        t = g.project(Point(sx, sz))
        p0, p1 = g.interpolate(max(t - 1, 0)), g.interpolate(min(t + 1, g.length))
        L = math.hypot(p1.x - p0.x, p1.y - p0.y) or 1
        ux, uz = (p1.x - p0.x) / L, (p1.y - p0.y) / L
        px, pz = g.interpolate(t).x, g.interpolate(t).y
        if (sx - px) * -uz + (sz - pz) * ux < 0:
            ux, uz = -ux, -uz
        off = max(w - 1.6, 1.5)
        x, z = px - uz * off - ux * 7, pz + ux * off - uz * 7
        poly = rect(x, z, ux, uz, BUS_L / 2, BUS_W / 2)
        if solid.intersects(poly) or any(t.intersects(poly) for t in taken):
            continue
        taken.append(poly)
        buses.extend([round(x, 2), round(z, 2), round(math.degrees(math.atan2(ux, uz))) % 360])
    print(f"{lots} lots, {lot_cars} lot cars, {len(cars) // 3 - lot_cars} lane cars, {len(buses) // 3} buses")
    return {"car": cars, "bus": buses}, stalls


def refresh_vehicles(args):
    src = ROOT / "tools" / "osm-vehicles.json"
    if args.fetch:
        overpass("vehicles.overpassql", src, args.endpoint)
    data_path = Path(args.output)
    data = json.loads(data_path.read_text(encoding="utf-8"))
    data["vehicles"], data["stalls"] = vehicles(json.loads(src.read_text())["elements"], data)
    data_path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")


STOP_FIXES = [(r"\s*\((?:NB|SB|EB|WB)\)", ""), (r"\bAvenue\b", "Ave"), (r"\bBoulevard\b", "Blvd"), (r"\bParkway\b", "Pkwy"), (r"\bMalll\b", "Mall"),
              (r"\bWestbrook\b", "Wesbrook"), (r"\bWestern Pkwy\b", "Western Pkwy"), (r"\bBlvd Eagles\b", "Blvd at Eagles")]


def bus_stops(elements):
    """Bus stops as [{n, x, z, ref, sh}]: OSM bus_stop nodes clustered into one stop per stop pair (both sides of
    the road) and one for all of UBC Exchange's bays. Each stop sits on its pole nearest the cluster's middle."""
    poles = []
    for e in elements:
        tags = e.get("tags", {})
        if e["type"] != "node" or tags.get("highway") != "bus_stop":
            continue
        x, z = project(e["lat"], e["lon"])
        if not WORLD.contains(Point(x, z)):
            continue
        name = tags.get("name", "")
        for pat, rep in STOP_FIXES:
            name = re.sub(pat, rep, name)
        if name.startswith("UBC Exchange"):
            name = "UBC Exchange"
        poles.append({"n": name.strip(), "x": x, "z": z, "ref": tags.get("ref", ""), "sh": tags.get("shelter") == "yes"})
    parent = list(range(len(poles)))
    key = lambda n: frozenset(n.split(" at "))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i, a in enumerate(poles):
        for j in range(i):
            b = poles[j]
            d = math.hypot(a["x"] - b["x"], a["z"] - b["z"])
            if (a["n"] and key(a["n"]) == key(b["n"]) and d < 260) or d < (240 if "UBC Exchange" in (a["n"], b["n"]) else 45):
                parent[root(i)] = root(j)
    groups = {}
    for i, p in enumerate(poles):
        groups.setdefault(root(i), []).append(p)
    stops = []
    for g in groups.values():
        names = sorted({p["n"] for p in g if p["n"]}, key=lambda n: (n != "UBC Exchange", len(n), n))
        if not names:
            continue
        cx, cz = sum(p["x"] for p in g) / len(g), sum(p["z"] for p in g) / len(g)
        pole = min(g, key=lambda p: math.hypot(p["x"] - cx, p["z"] - cz))
        refs = sorted(p["ref"] for p in g if p["ref"])
        stops.append({"n": names[0], "x": round(pole["x"], 1), "z": round(pole["z"], 1), **({"ref": refs[0]} if refs else {}), **({"sh": 1} if pole["sh"] else {})})
    stops.sort(key=lambda s: s["n"])
    print(f"{len(poles)} bus stop poles -> {len(stops)} stops")
    return stops


def refresh_stops(args):
    src = ROOT / "tools" / "osm-vehicles.json"
    if args.fetch:
        overpass("vehicles.overpassql", src, args.endpoint)
    data_path = Path(args.output)
    data = json.loads(data_path.read_text(encoding="utf-8"))
    data["stops"] = bus_stops(json.loads(src.read_text())["elements"])
    data_path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")


CHM_URL = "https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/021212222.tif"
VEG_BLOCKED = ("water", "pool", "pitch", "track", "parking", "plaza", "sand", "farm")


def canopy_window(path):
    """Cut the UBC window out of Meta/WRI's 1 m global canopy height map (CC-BY 4.0) once and keep it in tools/."""
    import rasterio
    from rasterio.warp import transform_bounds
    from rasterio.windows import from_bounds
    if path.exists():
        return
    os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
    with rasterio.open("/vsicurl/" + CHM_URL) as src:
        w = from_bounds(*transform_bounds("EPSG:4326", src.crs, WEST - 0.001, SOUTH - 0.001, EAST + 0.001, NORTH + 0.001), src.transform)
        w = w.round_offsets().round_lengths()
        a = src.read(1, window=w)
        prof = src.profile
        prof.update(width=a.shape[1], height=a.shape[0], transform=src.window_transform(w), compress="deflate")
        with rasterio.open(path, "w", **prof) as out:
            out.write(a, 1)


def canopy_grid(path, minx, minz, nx, nz):
    """The canopy heights in metres resampled onto a 1 m grid in game coordinates (row = z, column = x)."""
    import numpy as np
    import rasterio
    with rasterio.open(path) as src:
        a = src.read(1)
        inv = ~src.transform
    xs = minx + 0.5 + np.arange(nx)
    zs = minz + 0.5 + np.arange(nz)
    lon = LON0 + xs / KX
    lat = LAT0 - zs / KZ
    mx = np.radians(lon) * 6378137.0
    my = np.log(np.tan(np.pi / 4 + np.radians(lat) / 2)) * 6378137.0
    col = np.floor(inv.a * mx + inv.c).astype(int)
    row = np.floor(inv.e * my + inv.f).astype(int)
    col = np.clip(col, 0, a.shape[1] - 1)
    row = np.clip(row, 0, a.shape[0] - 1)
    return a[row[:, None], col[None, :]]


def vegetation(data, elements, chm_path):
    """Trees and shrubs from the canopy height map, hedges and tree rows from OSM, for the 'veg' key.

    Points are packed as base64 of uint16 x, uint16 z (decimetres from the floored bounds min) and a uint8 height.
    trees: canopy-map crowns of 4.5 m and up, tallest first, spaced by height (5-12 m) from each other and from the
    trees already in the data, outside the woods (which world.js already fills);
    height in 0.2 m steps (world/vegetation.js picks the species and scale from it).
    shrubs: height in decimetres per bush,
    a 2.5 m sample of 0.8-4 m vegetation outside the woods, buildings, roads and hard ground.
    hedges: [{p: polyline, h: height}] from barrier=hedge.
    """
    import base64
    import numpy as np
    from rasterio import features
    from rasterio.transform import Affine
    from scipy import ndimage
    minx, minz, maxx, maxz = data["bounds"]
    minx, minz = math.floor(minx), math.floor(minz)
    nx, nz = int(math.ceil(maxx - minx)), int(math.ceil(maxz - minz))
    h = canopy_grid(chm_path, minx, minz, nx, nz).astype(np.float32)
    grid = Affine(1, 0, minx, 0, 1, minz)
    pairs = lambda f: list(zip(f[0::2], f[1::2]))
    shape = lambda a: Polygon(pairs(a["p"]), [pairs(r) for r in a.get("h", [])]).buffer(0)
    burn = lambda geoms: features.rasterize(((g, 1) for g in geoms if not g.is_empty), out_shape=(nz, nx), transform=grid, dtype="uint8").astype(bool) if geoms else np.zeros((nz, nx), bool)
    land = burn([shape(data["land"])])
    blds = burn([shape(b).buffer(1.2) for b in data["buildings"] if b.get("m", 0) < 2])
    roads = burn([LineString(pairs(r["p"])).buffer(r["w"] / 2 + 0.6) for r in data["roads"] if len(r["p"]) >= 4])
    hard = burn([shape(a) for a in data["areas"] if a["t"] in VEG_BLOCKED])
    wood = burn([shape(a) for a in data["areas"] if a["t"] == "wood"])
    open_ground = land & ~blds & ~roads & ~hard

    trees = []
    have = [(t[0], t[1]) for t in data["trees"]]
    taken = STRtree([Point(p) for p in have]) if have else None
    sm = ndimage.gaussian_filter(h, 1.5)
    cand = (sm >= 4.5) & open_ground & ~wood
    cand[1::2, :] = False
    cand[:, 1::2] = False
    zz, xx = np.nonzero(cand)
    order = np.argsort(-(sm[zz, xx] + np.random.default_rng(125).uniform(0, 1.5, len(zz))))
    near = {}
    for z, x in zip(zz[order], xx[order]):
        hm = float(sm[z, x])
        gx, gz = minx + x + 0.5, minz + z + 0.5
        gap = min(12.0, max(5.0, hm * 0.7))
        if taken is not None and len(taken.query(Point(gx, gz).buffer(gap * 0.8))):
            continue
        cx, cz = int(gx // 12), int(gz // 12)
        if any(math.hypot(tx - gx, tz - gz) < gap for i in (-1, 0, 1) for j in (-1, 0, 1) for tx, tz in near.get((cx + i, cz + j), ())):
            continue
        near.setdefault((cx, cz), []).append((gx, gz))
        trees.append((gx, gz, float(h[max(0, z - 2):z + 3, max(0, x - 2):x + 3].max())))

    for el in elements:
        tags = el.get("tags", {})
        if tags.get("natural") != "tree_row" or not el.get("geometry"):
            continue
        line = LineString(ring(el["geometry"]))
        for d in np.arange(3.5, line.length, 7.0):
            p = line.interpolate(d)
            x, z = int(p.x - minx), int(p.y - minz)
            if not (0 <= x < nx and 0 <= z < nz) or not open_ground[z, x]:
                continue
            if any(math.hypot(t[0] - p.x, t[1] - p.y) < 4 for t in trees[-40:]):
                continue
            trees.append((p.x, p.y, 10.0))

    low = ((h >= 0.8) & (h < 4) & open_ground & ~wood).astype(np.float32)
    S = 5
    cz, cx = nz // S, nx // S
    frac = low[: cz * S, : cx * S].reshape(cz, S, cx, S).mean(axis=(1, 3))
    hgt = np.where(low > 0, h, 0)[: cz * S, : cx * S].reshape(cz, S, cx, S).max(axis=(1, 3))
    rng = np.random.default_rng(121)
    packed = bytearray()
    count = 0
    for z, x in zip(*np.nonzero(frac >= 0.35)):
        for k in range(2 if frac[z, x] > 0.75 else 1):
            gx = minx + (x + rng.uniform(0.1, 0.9)) * S
            gz = minz + (z + rng.uniform(0.1, 0.9)) * S
            ix, iz = int(gx - minx), int(gz - minz)
            if not open_ground[iz, ix]:
                continue
            dx, dz = int(round((gx - minx) * 10)), int(round((gz - minz) * 10))
            ht = int(min(255, round(max(0.8, min(3.2, hgt[z, x] * rng.uniform(0.7, 1.0))) * 10)))
            packed += dx.to_bytes(2, "little") + dz.to_bytes(2, "little") + bytes([ht])
            count += 1

    hedges = []
    for el in elements:
        tags = el.get("tags", {})
        if tags.get("barrier") != "hedge" or not el.get("geometry"):
            continue
        line = LineString(ring(el["geometry"])).intersection(CLIP)
        for part in ([line] if isinstance(line, LineString) else [g for g in getattr(line, "geoms", []) if isinstance(g, LineString)]):
            part = part.simplify(0.3)
            if part.is_empty or part.length < 2:
                continue
            ys = [h[int(p.y - minz), int(p.x - minx)] for p in (part.interpolate(d) for d in np.arange(0, part.length, 2.0)) if 0 <= int(p.x - minx) < nx and 0 <= int(p.y - minz) < nz]
            seen = float(np.median(ys)) if ys else 0
            height = num(tags.get("height")) or (min(3.0, max(1.1, seen)) if seen >= 0.8 else 1.5)
            hedges.append({"p": flat(part.coords), "h": round(height, 1)})
    crowns = bytearray()
    for x, z, hm in trees:
        crowns += int(round((x - minx) * 10)).to_bytes(2, "little") + int(round((z - minz) * 10)).to_bytes(2, "little") + bytes([int(min(255, round(hm * 5)))])
    print(f"vegetation: {len(trees)} trees, {count} shrubs, {len(hedges)} hedges")
    return {"trees": base64.b64encode(bytes(crowns)).decode(), "shrubs": base64.b64encode(bytes(packed)).decode(), "hedges": hedges}


FILL_ZONES = (
    # The forest belt between the foreshore and NW Marine Drive, Norman MacKenzie House down past Place Vanier.
    ("coast", "conifer"),
    # The ring of canopy around Nitobe Memorial Garden and the Asian Centre.
    ("nitobe", "mixed"),
)


def fill_zones(data):
    """The fill zones as shapely polygons: the coast belt and the 60 m ring around Nitobe (garden excluded)."""
    pairs = lambda f: list(zip(f[0::2], f[1::2]))
    shape = lambda a: Polygon(pairs(a["p"]), [pairs(r) for r in a.get("h", [])]).buffer(0)
    land = shape(data["land"])
    drive = sorted({q for r in data["roads"] if r.get("n") == "Northwest Marine Drive" for q in pairs(r["p"]) if -850 <= q[1] <= -230}, key=lambda q: q[1])
    west = Polygon([(data["bounds"][0] - 100, drive[0][1])] + drive + [(data["bounds"][0] - 100, drive[-1][1])])
    wet = unary_union([shape(a) for a in data["areas"] if a["t"] in ("sand", "water")])
    garden = next(shape(a) for a in data["areas"] if a.get("n") == "Nitobe Memorial Garden")
    asian = next(shape(b) for b in data["buildings"] if b.get("n") == "Asian Centre")
    return {"coast": west.intersection(land).difference(wet), "nitobe": unary_union([garden, asian]).buffer(60).difference(garden).intersection(land)}


def forest_fill(data, chm_path):
    """Filler for the canopy the map lacks in FILL_ZONES, for the 'veg.fill' key (world/treefill.js, world/vegetation.js).

    The canopy height map's cover (3 m and up) minus the crowns already in the data (OSM and wood trees, the canopy-map
    crowns at full density) is the gap. Per zone: trees, candidate stands in the gap 4.5 m and taller, off buildings,
    3 m clear of path and road edges and 2-3 m off existing crowns, spaced 6 m (coast) or 8 m (Nitobe), packed as veg.trees
    (uint16 x, uint16 z in decimetres from the floored bounds min, uint8 height in 0.2 m steps); shrubs, an understory under
    the whole canopy 4.5 m apart and 3 m off paths, packed as veg.shrubs (height in decimetres). The client drops any stand
    a planted tree or reserved ground has since taken; neither has colliders.
    """
    import base64
    import numpy as np
    from rasterio import features
    from rasterio.transform import Affine
    from scipy import ndimage
    minx, minz, maxx, maxz = data["bounds"]
    minx, minz = math.floor(minx), math.floor(minz)
    nx, nz = int(math.ceil(maxx - minx)), int(math.ceil(maxz - minz))
    h = canopy_grid(chm_path, minx, minz, nx, nz).astype(np.float32)
    grid = Affine(1, 0, minx, 0, 1, minz)
    pairs = lambda f: list(zip(f[0::2], f[1::2]))
    shape = lambda a: Polygon(pairs(a["p"]), [pairs(r) for r in a.get("h", [])]).buffer(0)
    burn = lambda geoms: features.rasterize(((g, 1) for g in geoms if not g.is_empty), out_shape=(nz, nx), transform=grid, dtype="uint8").astype(bool) if geoms else np.zeros((nz, nx), bool)
    crowns = []
    for t in data["trees"]:
        s = 0.72 + (t[2] - 0.7) * 0.55 if t[3] == 1 else t[2]
        crowns.append((t[0], t[1], (4.8 if t[3] == 1 else 4.4) * s))
    raw = base64.b64decode(data.get("veg", {}).get("trees", ""))
    for i in range(0, len(raw) - 4, 5):
        x, z, hm = minx + (raw[i] | raw[i + 1] << 8) / 10, minz + (raw[i + 2] | raw[i + 3] << 8) / 10, raw[i + 4] / 5
        H, R = (30, 4.8) if hm >= 27 else (21, 4.9) if hm >= 22 else (17, 7.0) if hm >= 15 else (11.5, 4.4)
        crowns.append((x, z, R * min(1.4, max(0.7, hm / H))))
    taken = np.zeros((nz, nx), bool)
    yy, xx = np.mgrid[-8:9, -8:9]
    for x, z, r in crowns:
        ix, iz = int(x - minx), int(z - minz)
        if 8 <= ix < nx - 8 and 8 <= iz < nz - 8:
            taken[iz - 8:iz + 9, ix - 8:ix + 9] |= xx * xx + yy * yy < r * r
    off_crown = ndimage.distance_transform_edt(~taken)
    blds = burn([shape(b).buffer(2) for b in data["buildings"] if b.get("m", 0) < 2])
    walk = burn([LineString(pairs(r["p"])).buffer(r["w"] / 2 + 3) for r in data["roads"] if len(r["p"]) >= 4])
    canopy = h >= 3

    def sample(mask, step, spacing, rng):
        js, iz = np.nonzero(mask.any(axis=1))[0], np.nonzero(mask.any(axis=0))[0]
        if not len(js):
            return []
        cand = [(i + rng.random() * step, j + rng.random() * step) for j in range(js[0], js[-1] + 1, step) for i in range(iz[0], iz[-1] + 1, step) if mask[j, i]]
        rng.shuffle(cand)
        kept, cells = [], {}
        for x, z in cand:
            if not mask[int(z), int(x)]:
                continue
            gx, gz = int(x // spacing), int(z // spacing)
            if any((qx - x) ** 2 + (qz - z) ** 2 < spacing * spacing for a in (-1, 0, 1) for c in (-1, 0, 1) for qx, qz in cells.get((gx + a, gz + c), ())):
                continue
            cells.setdefault((gx, gz), []).append((x, z))
            kept.append((x, z))
        return kept

    pack = lambda pts: base64.b64encode(b"".join(int(round(x * 10)).to_bytes(2, "little") + int(round(z * 10)).to_bytes(2, "little") + bytes([v]) for x, z, v in pts)).decode()
    zones, polys = [], fill_zones(data)
    for name, kind in FILL_ZONES:
        poly = polys[name]
        zone = burn([poly])
        rng = random.Random(458)
        spacing, clear = (6.0, 2.0) if kind == "conifer" else (8.0, 3.0)
        stands = [(x, z, int(min(255, round(float(h[int(z), int(x)]) * 5)))) for x, z in sample(zone & canopy & ~taken & ~blds & ~walk & (off_crown >= clear), 3, spacing, rng)]
        stands = [p for p in stands if p[2] >= 23]
        shrubs = [(x, z, int(round((0.9 + rng.random() * 1.4) * 10))) for x, z in sample(zone & canopy & ~blds & ~walk, 2, 4.5, rng)]
        rings = [flat(list(g.simplify(1.5).exterior.coords)[:-1]) for g in getattr(poly, "geoms", [poly]) if g.area > 100]
        zones.append({"n": name, "kind": kind, "p": rings, "trees": pack(stands), "shrubs": pack(shrubs)})
        print(f"fill {name}: {len(stands)} stands, {len(shrubs)} shrubs over {poly.area / 1e4:.1f} ha ({int((zone & canopy).sum()) / 1e4:.1f} ha canopy)")
    return {"zones": zones}


def refresh_fill(args):
    chm = ROOT / "tools" / "canopy-ubc.tif"
    canopy_window(chm)
    data_path = Path(args.output)
    data = json.loads(data_path.read_text(encoding="utf-8"))
    data.setdefault("veg", {})["fill"] = forest_fill(data, chm)
    data_path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")


def refresh_vegetation(args):
    src = ROOT / "tools" / "osm-vegetation.json"
    chm = ROOT / "tools" / "canopy-ubc.tif"
    if args.fetch or not src.exists():
        overpass("vegetation.overpassql", src, args.endpoint)
    canopy_window(chm)
    data_path = Path(args.output)
    data = json.loads(data_path.read_text(encoding="utf-8"))
    data["veg"] = vegetation(data, json.loads(src.read_text())["elements"], chm)
    data["veg"]["fill"] = forest_fill(data, chm)
    data_path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")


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


def footprint(b):
    pairs = lambda f: list(zip(f[0::2], f[1::2]))
    return Polygon(pairs(b["p"]), [pairs(h) for h in b.get("h", [])]).buffer(0)


def separate_parts(buildings):
    """Resolve buildings and parts that overlap and share wall lines, which render as z-fighting.

    For each footprint lying (90%+) inside a larger one with a common wall line and overlapping
    heights: a part hidden in the other's volume is dropped, stacked tiers are trimmed to meet
    instead of overlapping, and a taller part standing inside a lower block is cut out of the block.
    """
    polys = [footprint(b) for b in buildings]
    drop = set()
    for _ in range(6):
        changed = False
        tree = STRtree(polys)
        for i, a in enumerate(polys):
            if i in drop or a.is_empty:
                continue
            for j in tree.query(a):
                j = int(j)
                o = polys[j]
                if j == i or j in drop or o.is_empty or o.area < a.area or (o.area == a.area and j < i):
                    continue
                if a.intersection(o).area < 0.9 * a.area or a.boundary.intersection(o.boundary.buffer(0.15)).length < 0.5:
                    continue
                A, B = buildings[i], buildings[j]
                am, bm = max(A.get("m", 0), 0), max(B.get("m", 0), 0)
                if am >= B["H"] - 0.05 or bm >= A["H"] - 0.05:
                    continue
                if am >= bm - 0.05 and A["H"] <= B["H"] + 0.05:
                    drop.add(i)
                elif o.intersection(a).area >= 0.9 * o.area and bm >= am - 0.05 and B["H"] <= A["H"] + 0.05:
                    drop.add(j)
                elif am > bm:
                    A["m"] = B["H"]
                elif bm > am:
                    A["H"] = bm
                else:
                    rest = set_precision(o.difference(a).buffer(-0.1, join_style=2).buffer(0.1, join_style=2), 0.1)
                    pieces = sorted([g for g in getattr(rest, "geoms", [rest]) if isinstance(g, Polygon) and g.area > 4 and not g.buffer(-0.5).is_empty], key=lambda g: -g.area)
                    if not pieces:
                        drop.add(j)
                    for k, g in enumerate(pieces):
                        enc = encode(g, 0.05)
                        if not enc:
                            continue
                        if k == 0:
                            B.pop("h", None)
                            B.update(enc)
                            polys[j] = footprint(B)
                        else:
                            extra = {key: v for key, v in B.items() if key not in ("n", "p", "h")}
                            extra.update(enc)
                            buildings.append(extra)
                            polys.append(footprint(extra))
                changed = True
                break
        if not changed:
            break
    return [b for i, b in enumerate(buildings) if i not in drop]


def apply_heights(buildings):
    """Measured heights from tools/data/heights.json (tools/build_heights.py) over the bake's estimates, by campus id and
    first vertex ("#n" on the nth record sharing both). An entry applies only over the estimate it was measured against ("was"); "ih" caps the generic interior and "l" corrects (or, null, drops) a levels tag the height makes implausible."""
    path = ROOT / "tools" / "data" / "heights.json"
    if not path.exists():
        return 0, 0
    table = json.loads(path.read_text(encoding="utf-8"))["b"]
    done = stale = 0
    seen = {}
    for b in buildings:
        k = f"{b['id']}@{round(b['p'][0], 1)},{round(b['p'][1], 1)}"
        seen[k] = seen.get(k, 0) + 1
        e = table.get(k if seen[k] == 1 else f"{k}#{seen[k]}")
        if not e or "H" not in e:
            continue
        if abs(b["H"] - e["H"]) < 0.05 and abs(b.get("m", 0) - e.get("m", b.get("m", 0))) < 0.05:
            done += 1
            continue
        if abs(b["H"] - e["was"]) > 0.05:
            stale += 1
            continue
        b["H"] = e["H"]
        if "m" in e:
            b["m"] = e["m"]
        if "ih" in e:
            b["ih"] = e["ih"]
        if "l" in e:
            if e["l"] is None:
                b.pop("l", None)
            else:
                b["l"] = e["l"]
        done += 1
    return done, stale


def refresh_heights(args):
    data_path = Path(args.output)
    data = json.loads(data_path.read_text(encoding="utf-8"))
    done, stale = apply_heights(data["buildings"])
    data_path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"{done} measured heights applied, {stale} stale (rerun tools/build_heights.py) -> {data_path}")


def refresh_widths(args):
    """--widths: osm_control.carriageway over the roads of an existing campus.json (see the module docstring)."""
    data_path = Path(args.output)
    data = json.loads(data_path.read_text(encoding="utf-8"))
    if "roadfit" in data:
        raise SystemExit(f"{data_path} is already fitted (roadfit): rebuild it in full, or refresh from an unfitted one")
    pairs = lambda f: list(zip(f[0::2], f[1::2]))
    roads = [r for r in data["roads"] if r["t"] == "road" and len(r["p"]) >= 4]
    lines = [LineString(pairs(r["p"])) for r in roads]
    index = STRtree(lines)
    cars = data["vehicles"]["car"]

    def along(i, x, z):
        """The car's offset from road i's centreline (signed: + left of its direction) and whether it parks along it."""
        line = lines[i]
        t = line.project(Point(x, z))
        a, b = line.interpolate(max(0.0, t - 0.5)), line.interpolate(min(line.length, t + 0.5))
        ux, uz = b.x - a.x, b.y - a.y
        n = math.hypot(ux, uz) or 1
        ux, uz = ux / n, uz / n
        c = line.interpolate(t)
        return (x - c.x) * -uz + (z - c.y) * ux, (c.x, c.y, -uz, ux), ux, uz

    # Cars parked in a one-way's lane (vehicles(): parallel to it, inside its carriageway, where no lot car stands) mark its parking sides.
    lane_cars = {}
    for k in range(0, len(cars), 3):
        x, z, yaw = cars[k], cars[k + 1], cars[k + 2]
        hx, hz = math.sin(math.radians(yaw)), math.cos(math.radians(yaw))
        for i in index.query(Point(x, z).buffer(1)):
            r = roads[i]
            if not r.get("o") or lines[i].distance(Point(x, z)) > r["w"] / 2:
                continue
            off, foot, ux, uz = along(i, x, z)
            if abs(off) > 1 and abs(hx * ux + hz * uz) > 0.98:
                lane_cars.setdefault(i, []).append((k, off, foot))
                break

    narrowed = moved = 0
    for i, r in enumerate(roads):
        if not r.get("o"):
            continue
        class_w = r.get("cw", r["w"])
        if "cw" not in r and "pk" not in r and i in lane_cars:
            r["pk"] = len({off > 0 for _, off, _ in lane_cars[i]})
        w, cw = carriageway(class_w, r)
        if w == r["w"]:
            continue
        for k, off, (cx, cz, nx, nz) in lane_cars.get(i, []):
            o = math.copysign(max(w / 2 - 1.15, 2.2), off)
            cars[k], cars[k + 1] = round(cx + nx * o, 2), round(cz + nz * o, 2)
            moved += 1
        r["w"] = w
        if cw:
            r["cw"] = cw
        else:
            r.pop("cw", None)
        narrowed += 1

    # Then UBC's measured road outlines move and widen or narrow what they cover, the control nodes and parked cars with them.
    fitted = fit_roads(data, road_outlines(project), cars=True)
    data_path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"{narrowed} one-way roads narrowed to their lanes, {sum('pk' in r for r in roads)} with parking lanes, {moved} lane-parked cars moved; {fitted} -> {data_path}")


def refresh_survey(args):
    data_path = Path(args.output)
    data = json.loads(data_path.read_text(encoding="utf-8"))
    if "survey" in data.get("veg", {}):
        raise SystemExit(f"{data_path} already has the surveyed trees (veg.survey): rebuild it in full, or refresh an unsurveyed one")
    print(apply_survey(data, project), "->", data_path)
    data_path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")


def refresh_overlaps(args):
    data_path = Path(args.output)
    data = json.loads(data_path.read_text(encoding="utf-8"))
    before = len(data["buildings"])
    data["buildings"] = separate_parts(data["buildings"])
    data_path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"{before} -> {len(data['buildings'])} buildings -> {data_path}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fetch", action="store_true", help="download fresh data from Overpass")
    ap.add_argument("--input", default=str(ROOT / "tools" / "osm-export.json"))
    ap.add_argument("--output", default=str(ROOT / "data" / "campus.json"))
    ap.add_argument("--furniture", action="store_true", help="only refresh the street furniture in an existing campus.json")
    ap.add_argument("--shops-only", action="store_true", help="refresh only the storefront list in an existing campus.json")
    ap.add_argument("--endpoint", default="https://overpass-api.de/api/interpreter")
    ap.add_argument("--vehicles", action="store_true", help="only refresh the parked cars and buses in an existing campus.json")
    ap.add_argument("--stops", action="store_true", help="only refresh the bus stops in an existing campus.json")
    ap.add_argument("--overlaps", action="store_true", help="only resolve overlapping building parts in an existing campus.json")
    ap.add_argument("--heights", action="store_true", help="only apply tools/data/heights.json (tools/build_heights.py) to an existing campus.json")
    ap.add_argument("--survey", action="store_true", help="only put UBC's surveyed trees in place of the generated ones in an existing campus.json")
    ap.add_argument("--widths", action="store_true", help="only narrow the one-way carriageways of an existing campus.json to their lanes")
    ap.add_argument("--fill", action="store_true", help="only refresh the forest filler (veg.fill) in an existing campus.json (needs rasterio and scipy)")
    ap.add_argument("--vegetation", action="store_true", help="only refresh the canopy-map trees, shrubs and hedges in an existing campus.json (needs rasterio and scipy)")
    args = ap.parse_args()
    if args.vegetation:
        return refresh_vegetation(args)
    if args.fill:
        return refresh_fill(args)
    if args.heights:
        return refresh_heights(args)
    if args.widths:
        return refresh_widths(args)
    if args.survey:
        return refresh_survey(args)
    if args.overlaps:
        return refresh_overlaps(args)
    if args.furniture:
        return refresh_furniture(args)
    if args.vehicles:
        return refresh_vehicles(args)
    if args.stops:
        return refresh_stops(args)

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
    for el in elements:
        if el["type"] == "way" and el["id"] in TAG_FIXES:
            el["tags"] = {k: v for k, v in {**el.get("tags", {}), **TAG_FIXES[el["id"]]}.items() if v is not None}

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
        if "building" in tags or "building:part" in tags or (tags.get("amenity") == "parking" and tags.get("parking") == "multi-storey"):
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
                enc.update(meta(tags))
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
            attrs = road_attrs(tags) if hw in ROADS else {}
            width, class_w = carriageway(width, attrs) if hw in ROADS else (width, None)
            if not width:
                continue
            whole = LineString(ring(el["geometry"]))
            line = whole.intersection(CLIP)
            if line.is_empty:
                continue
            parts = [line] if isinstance(line, LineString) else [g for g in getattr(line, "geoms", []) if isinstance(g, LineString)]
            for part in parts:
                part = part.simplify(0.4)
                if (attrs.get("o") or attrs.get("c") or attrs.get("tf") or attrs.get("tb")) and not whole.is_ring and whole.project(Point(part.coords[0])) > whole.project(Point(part.coords[-1])):
                    part = LineString(part.coords[::-1])
                if len(part.coords) < 2:
                    continue
                road = {"t": "road" if hw in ROADS else "steps" if hw == "steps" else "path", "w": width, "p": flat(part.coords)}
                if class_w:
                    road["cw"] = class_w
                if tags.get("name"):
                    road["n"] = tags["name"]
                if surface(tags):
                    road["s"] = surface(tags)
                road.update(attrs)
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
                    if kind in ("pitch", "track") and tags.get("sport"):
                        enc["sp"] = tags["sport"]
                        if tags.get("surface"):
                            enc["s"] = tags["surface"]
                    areas.append(enc)
                    if kind == "wood":
                        areas[-1]["_poly"] = poly

        if tags.get("natural") == "tree" and el["type"] == "node":
            x, z = project(el["lat"], el["lon"])
            if CLIP.contains(Point(x, z)):
                conifer = tags.get("leaf_type") == "needleleaved" or (tags.get("leaf_type") != "broadleaved" and rng.random() < 0.45)
                tree = [round(x, 1), round(z, 1), round(rng.uniform(0.8, 1.3), 2), 1 if conifer else 0]
                sp = tree_species(tags)
                if sp is not None:
                    tree[3:] = [1 if sp >= 3 else 0, sp]
                if el["id"] not in TREE_DROPS:
                    trees.append(tree)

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
            poi.update(meta(tags))
            pois.append(poi)

    furniture_src = ROOT / "tools" / "osm-furniture.json"
    if args.fetch:
        overpass("furniture.overpassql", furniture_src, args.endpoint)
    furniture_elements = json.loads(furniture_src.read_text())["elements"] if furniture_src.exists() else elements

    blocked = unary_union(building_shapes + road_lines)
    fields = prep(unary_union([Polygon(list(zip(a["p"][0::2], a["p"][1::2]))).buffer(0) for a in areas if a["t"] in ("pitch", "track")]))
    wood = unary_union([a.pop("_poly") for a in areas if "_poly" in a])
    for x, z in scatter(wood.difference(blocked), 1 / 170, rng, 24000):
        if fields.contains(Point(x, z)):
            continue
        trees.append([round(x, 1), round(z, 1), round(rng.uniform(0.85, 1.6), 2), 1 if rng.random() < 0.8 else 0])
    parks = unary_union([Polygon(list(zip(a["p"][0::2], a["p"][1::2]))).buffer(0) for a in areas if a["t"] in ("park", "garden", "grass")])
    for x, z in scatter(parks.difference(blocked).difference(wood), 1 / 1400, rng, 2500):
        if fields.contains(Point(x, z)):
            continue
        trees.append([round(x, 1), round(z, 1), round(rng.uniform(0.7, 1.2), 2), 1 if rng.random() < 0.5 else 0])

    roads.extend(dict(r) for r in AUTHORED_PATHS)
    order = ["farm", "grass", "park", "garden", "scrub", "wood", "dirt", "sand", "pitch", "track", "parking", "plaza", "pool", "water"]
    areas.sort(key=lambda a: order.index(a["t"]))

    buildings = separate_parts(buildings)
    measured, stale = apply_heights(buildings)
    print(f"{measured} measured heights applied, {stale} stale (rerun tools/build_heights.py)")
    previous = json.loads(Path(args.output).read_text()) if Path(args.output).exists() else {}
    out = {
        "origin": {"lat": LAT0, "lon": LON0, "kx": KX, "kz": KZ},
        "bounds": [round(v, 1) for v in WORLD.bounds],
        "land": encode(land, 1.5),
        "buildings": buildings,
        "areas": areas,
        "roads": roads,
        "trees": trees,
        "pois": pois + extra_pois(elements, project, WORLD, buildings),
        "furniture": furniture(furniture_elements, unary_union(building_shapes)),
        "shops": shop_list(elements),
        "sites": sites(elements, polygons, encode, project, buildings, areas, road_lines),
        "entrances": entrances(elements, project, WORLD),
        "ctl": road_control(elements, project, lambda x, z: CLIP.contains(Point(x, z)), ROADS),
        "power": power(elements, project, lambda x, z: CLIP.contains(Point(x, z)), polygons, encode),
        **{k: previous[k] for k in ("vehicles", "stalls", "stops") if k in previous},
    }
    print(fit_roads(out, road_outlines(project)))
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    if Path(args.output).exists():
        old = json.loads(Path(args.output).read_text()).get("veg")
        if old:
            out["veg"] = old
    print(apply_survey(out, project))
    Path(args.output).write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    print(f"{len(buildings)} buildings, {len(areas)} areas, {len(roads)} roads, {len(trees)} trees, {len(pois)} pois -> {args.output}")


if __name__ == "__main__":
    main()
