"""The coverage layer of build_campus_data.py: named sites, OSM metadata, extra POIs, entrances and path surfaces.

Everything here is additive to campus.json; the schema is in docs/OSM-COVERAGE.md.
- meta(tags): the short metadata keys carried on buildings, POIs and sites.
- sites(...): every named non-building area (campuses, colleges, residences, research fields, construction
  sites, parks...) with its outline, label point and metadata. Construction sites and research fields with no
  OSM buildings inside get a generated layout (g: 1, gen), rebuilt from scratch on every run and kept clear of
  OSM buildings and paths, so it gives way to real footprints as soon as OSM has them.
- extra_pois(...): named points the main POI pass skips (research plots, information boards, ruins, towers, plaques).
- entrances(...), surface(...): building entrances and the surface of unpaved or special paths.
"""

import math
import random

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.prepared import prep

TEXT_META = {
    "op": ("operator",),
    "alt": ("alt_name", "short_name", "loc_name", "official_name"),
    "d": ("description",),
    "w": ("website", "contact:website"),
    "sd": ("start_date",),
    "ar": ("artist_name", "artist"),
    "ins": ("inscription",),
    "ma": ("material",),
    "no": ("ubc:building_num",),
}
LONG = 160


def meta(tags):
    """Short metadata keys from OSM tags: ad address, op operator, alt other name, d description, w website,
    sd start date, ar artist, ins inscription, ma material, no UBC building number."""
    out = {}
    street, number = (tags.get("addr:street") or "").strip(), (tags.get("addr:housenumber") or "").strip()
    if street:
        out["ad"] = f"{number} {street}" if number else street
    for key, names in TEXT_META.items():
        for name in names:
            v = (tags.get(name) or "").strip()
            if v and v != tags.get("name"):
                out[key] = v if len(v) <= LONG else v[:LONG - 1].rstrip() + "…"
                break
    return out


SITE_KINDS = [
    (("amenity", "university"), "campus"),
    (("amenity", "college"), "college"),
    (("amenity", "research_institute"), "research"),
    (("amenity", "school"), "school"),
    (("amenity", "kindergarten"), "school"),
    (("amenity", "childcare"), "school"),
    (("amenity", "hospital"), "health"),
    (("amenity", "place_of_worship"), "worship"),
    (("landuse", "construction"), "construction"),
    (("landuse", "residential"), "residence"),
    (("landuse", "education"), "campus"),
    (("landuse", "institutional"), "campus"),
    (("landuse", "religious"), "worship"),
    (("landuse", "commercial"), "commercial"),
    (("landuse", "retail"), "commercial"),
    (("landuse", "industrial"), "industrial"),
    (("landuse", "civic"), "civic"),
    (("landuse", "farmland"), "farm"),
    (("landuse", "farmyard"), "farm"),
    (("landuse", "allotments"), "farm"),
    (("landuse", "plant_nursery"), "farm"),
    (("landuse", "greenhouse_horticulture"), "farm"),
    (("leisure", "nature_reserve"), "reserve"),
    (("boundary", "protected_area"), "reserve"),
    (("leisure", "park"), "park"),
    (("leisure", "garden"), "park"),
    (("leisure", "playground"), "park"),
    (("leisure", "dog_park"), "park"),
    (("landuse", "grass"), "park"),
    (("landuse", "recreation_ground"), "park"),
    (("landuse", "meadow"), "park"),
    (("landuse", "forest"), "park"),
    (("natural", "wood"), "park"),
    (("natural", "beach"), "park"),
    (("leisure", "sports_centre"), "sports"),
    (("leisure", "stadium"), "sports"),
    (("leisure", "pitch"), "sports"),
    (("leisure", "track"), "sports"),
    (("leisure", "golf_course"), "sports"),
    (("tourism", "museum"), "civic"),
    (("tourism", "attraction"), "civic"),
    (("historic", "ruins"), "historic"),
    (("historic", "monument"), "historic"),
]


def site_kind(tags):
    for (k, v), kind in SITE_KINDS:
        if tags.get(k) == v:
            return kind, f"{k}={v}"
    return None, None


def footprints(buildings):
    return [Polygon(list(zip(b["p"][0::2], b["p"][1::2]))).buffer(0) for b in buildings if b.get("m", 0) < 2]


def sites(elements, polygons, encode, project, buildings, areas, roads, seed=129):
    """Named non-building areas as {n, t, k, x, z, r, p, h?, ...meta, g?, gen?, fl?, fh?}, largest first. fl and fh are
    the storeys and height of a construction site's structure when its tags give them (a topped-out frame)."""
    rng = random.Random(seed)
    solid = unary_union(footprints(buildings))
    water = unary_union([Polygon(list(zip(a["p"][0::2], a["p"][1::2]))).buffer(0) for a in areas if a["t"] in ("water", "pool")])
    stations = [Point(*project(e["lat"], e["lon"])) for e in elements
                if e["type"] == "node" and e.get("tags", {}).get("man_made") == "monitoring_station"]
    out, seen = [], set()
    for el in elements:
        tags = el.get("tags", {})
        name = (tags.get("name") or "").strip()
        if not name or el["type"] == "node" or "building" in tags or "highway" in tags:
            continue
        kind, key = site_kind(tags)
        if not kind:
            continue
        if kind == "farm" and "research" in name.lower():
            kind = "research"
        shapes = polygons(el)
        if not shapes or (name, key) in seen:
            continue
        main = max(shapes, key=lambda g: g.area)
        if main.area < 150:
            continue
        seen.add((name, key))
        enc = encode(main, 1.5 if main.area < 200000 else 4)
        if not enc:
            continue
        label = main.centroid if main.contains(main.centroid) else main.representative_point()
        minx, minz, maxx, maxz = main.bounds
        site = {"n": name, "t": kind, "k": key, "x": round(label.x, 1), "z": round(label.y, 1),
                "r": round(math.hypot(maxx - minx, maxz - minz) / 2), **enc, **meta(tags)}
        if kind in ("construction", "research"):
            gen = None if main.intersection(water).area > 0.02 * main.area else generate(kind, main, solid, roads, stations, rng)
            if gen:
                site["g"] = 1
                site["gen"] = gen
        if kind == "construction" and tags.get("building:levels"):
            site["fl"] = int(tags["building:levels"])
            if tags.get("height"):
                site["fh"] = float(tags["height"])
        out.append(site)
    out.sort(key=lambda s: -s["r"])
    return out


def lines_of(geom):
    if geom.is_empty:
        return []
    if isinstance(geom, LineString):
        return [geom]
    return [g for g in getattr(geom, "geoms", []) if isinstance(g, LineString)]


def generate(kind, shape, solid, roads, stations, rng):
    """A plausible layout for a named site OSM leaves empty, placed clear of every OSM building and path.
    construction: hoarding along the boundary (gaps where paths cross), a tower crane on big sites, site
    trailers, a container and a material pile. research: a climate station (unless OSM maps one inside),
    a tool shed and corner stakes of up to ten 18 x 8 m trial plots."""
    if shape.area < 2500 or (not solid.is_empty and shape.intersection(solid).area > 0.05 * shape.area):
        return None
    area = shape.buffer(12)
    near_roads = unary_union([r for r in roads if r.intersects(area)])
    near_solid = solid.intersection(area) if not solid.is_empty else Polygon()
    free = shape.buffer(-3).difference(unary_union([near_roads, near_solid]).buffer(2.5))
    if free.is_empty:
        return None
    free_p = prep(free)
    x0, z0, x1, z1 = free.bounds
    items = []

    def place(what, clearance):
        for _ in range(80):
            x, z = rng.uniform(x0, x1), rng.uniform(z0, z1)
            if free_p.contains(Point(x, z).buffer(clearance)) and all(math.hypot(x - i[1], z - i[2]) > clearance + 4 for i in items):
                items.append([what, round(x, 1), round(z, 1), round(rng.uniform(0, math.pi), 2)])
                return

    gen = {}
    if kind == "construction":
        edge = shape.exterior if near_roads.is_empty else shape.exterior.difference(near_roads.buffer(1.5))
        hoard = [[round(c, 1) for xy in line.simplify(0.5).coords for c in xy] for line in lines_of(edge) if line.length > 4]
        if hoard:
            gen["hoard"] = hoard
        if shape.area > 6000:
            place("crane", 7)
        for what in ("trailer", "trailer", "container", "pile"):
            place(what, 4)
    else:
        if not any(shape.contains(s) for s in stations):
            place("station", 4)
        place("shed", 4)
        rect = list(shape.minimum_rotated_rectangle.exterior.coords)
        edge = max(zip(rect, rect[1:]), key=lambda e: math.dist(*e))
        yaw = math.atan2(edge[1][1] - edge[0][1], edge[1][0] - edge[0][0])
        ux, uz = math.cos(yaw), math.sin(yaw)
        for _ in range(10):
            place("plot", 12)
        plots, items[:] = [i for i in items if i[0] == "plot"], [i for i in items if i[0] != "plot"]
        for _, cx, cz, _ in plots:
            for a, b in ((-9, -4), (9, -4), (9, 4), (-9, 4)):
                items.append(["stake", round(cx + a * ux - b * uz, 1), round(cz + a * uz + b * ux, 1), 0])
    if items:
        gen["items"] = items
    return gen or None


def extra_kind(tags):
    if tags.get("tourism") == "artwork" or tags.get("indoor") == "yes":
        return None
    if tags.get("amenity") == "research_institute":
        return "research"
    if tags.get("historic") == "ruins":
        return "ruins"
    if tags.get("historic") == "memorial" and tags.get("memorial") == "plaque" and not tags.get("name"):
        return "plaque"
    if tags.get("tourism") == "information" and tags.get("information") == "board" and not tags.get("historic"):
        return "board"
    if tags.get("man_made") == "tower" and tags.get("tower:type") not in ("communication", "lighting", "bell_tower"):
        return "tower"
    return None


def extra_pois(elements, project, world, buildings):
    """Points the main POI pass skips, as POIs {t, x, z, n?, ...meta}: named research plots, information
    boards, ruins and towers, and unnamed plaques that carry an inscription. Points inside a building are left out."""
    solid = prep(unary_union(footprints(buildings)))
    out = []
    for el in elements:
        if el["type"] != "node":
            continue
        tags = el.get("tags", {})
        kind = extra_kind(tags)
        name = (tags.get("name") or "").strip()
        if not kind or not (name or tags.get("inscription")):
            continue
        x, z = project(el["lat"], el["lon"])
        if not world.contains(Point(x, z)) or solid.contains(Point(x, z)) or tags.get("addr:unit") or tags.get("level"):
            continue
        poi = {"t": kind, "x": round(x, 1), "z": round(z, 1)}
        if name:
            poi["n"] = name
        poi.update(meta(tags))
        out.append(poi)
    return out


def entrances(elements, project, world):
    """Building entrances as {kind: [x, z, ...]}, kind being OSM's entrance value (main, yes, service, exit...)."""
    out = {}
    for el in elements:
        tags = el.get("tags", {})
        kind = (tags.get("entrance") or "").split(";")[0].strip()
        if el["type"] != "node" or not kind or kind == "no" or tags.get("indoor") == "yes":
            continue
        x, z = project(el["lat"], el["lon"])
        if world.contains(Point(x, z)):
            out.setdefault(kind, []).extend([round(x, 1), round(z, 1)])
    return dict(sorted(out.items()))


PLAIN = {"asphalt", "concrete", "paved", "concrete:plates"}


def surface(tags):
    """A path or road's OSM surface when it isn't plain paving (asphalt, concrete), else None."""
    s = (tags.get("surface") or "").split(";")[0].strip()
    return s if s and s not in PLAIN else None
