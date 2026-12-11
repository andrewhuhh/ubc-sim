"""Fit the car roads of campus.json to UBC's measured road outlines (build_campus_data.py, a full rebuild and --widths).

OSM gives each road a centreline, and osm_control.carriageway a width from its class or lanes; neither is measured, and
OSM's lines sit up to a few metres off the kerbs (University Boulevard's south carriageway west of Wesbrook Mall: 2.4 m).
UBC Campus + Community Planning's landscape layer (ubcv_landscape_hard.geojson, LSHARD_TYPE "Road"; UBC Geodata, PDDL 1.0)
outlines the carriageways themselves over the campus core, parking lay-bys included (the game's own parking areas are taken
out of it first). Where it does:

- every STEP m along a road, a cross-section of the outline at right angles to it gives the carriageway there: the piece
  the centreline lies in, kept only when both its kerbs fall inside the cross-section, it is 2.5 to 25 m wide and no other
  road runs through it (two carriageways the outline doesn't part); stations within JUNCTION m of a node another road
  shares are skipped (junctions are open asphalt), and a road whose line misses its outline is left as it is;
- a road with MIN_STATIONS such stations over at least COVER of its length takes their median width as `w` (its class
  width stays in `cw`, as with a narrowed one-way);
- each vertex moves to put the road's centre where the stations within REACH m of it measure it. A vertex several roads
  share (a junction, or a footway joining one) takes the least-squares move that meets every road's measurement there, so
  everything that met at a point still meets; a vertex with no stations near it moves as its road's neighbours on either
  side do, interpolated. A shared vertex whose roads' measurements disagree by more than AGREE m stays, and no vertex
  moves more than SHIFT m.

Roads outside the outlines keep OSM's line and the carriageway() width. The control nodes on the roads (ctl) move with
them and take the width of the road they sit on; parked cars are moved by --widths only (a full rebuild carries them over
from the last campus.json, already fitted).
"""

import json
import math
import urllib.request
from collections import defaultdict
from pathlib import Path
from statistics import median

from shapely import transform
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.ops import unary_union
from shapely.prepared import prep
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parent.parent
OUTLINES_URL = ("https://raw.githubusercontent.com/UBCGeodata/ubc-geospatial-opendata/885732d332a20a59143f655c83fb15e1367ebe4d/"
                "ubcv/landscape/geojson/ubcv_landscape_hard.geojson")
OUTLINES = ROOT / "tools" / "ubc-landscape-hard.geojson"
STEP, SHIFT, JUNCTION, REACH, MIN_STATIONS, COVER, AGREE = 4.0, 4.0, 10.0, 15.0, 3, 0.4, 0.6
KEY = lambda x, z: (round(x, 1), round(z, 1))
pairs = lambda f: list(zip(f[0::2], f[1::2]))


def road_outlines(project):
    """UBC's measured carriageways as one shapely geometry in game metres; the geojson is cached in tools/ (gitignored)."""
    if not OUTLINES.exists():
        req = urllib.request.Request(OUTLINES_URL, headers={"User-Agent": "ubc-simulator-data-builder/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r:
            OUTLINES.write_bytes(r.read())
    feats = json.loads(OUTLINES.read_text())["features"]
    to_game = lambda c: [project(lat, lon) for lon, lat in c[:, :2]]
    polys = [transform(shape(f["geometry"]), to_game).buffer(0) for f in feats if f["geometry"] and f["properties"].get("LSHARD_TYPE") == "Road"]
    return unary_union(polys)


def _unit(ax, az, bx, bz):
    dx, dz = bx - ax, bz - az
    n = math.hypot(dx, dz) or 1
    return dx / n, dz / n


def _stations(i, line, w, outline, junction_tree, lines, line_tree):
    """(s, centre offset along the left normal, width) every STEP m where the outline measures this carriageway."""
    out, L = [], line.length
    n = max(1, round(L / STEP))
    half = w / 2 + 5
    for k in range(n + 1):
        s = L * k / n
        p = line.interpolate(s)
        if junction_tree is not None and len(junction_tree.query(p.buffer(JUNCTION))):
            continue
        a, b = line.interpolate(max(0.0, s - 1)), line.interpolate(min(L, s + 1))
        ux, uz = _unit(a.x, a.y, b.x, b.y)
        nx, nz = -uz, ux
        cut = LineString([(p.x - nx * half, p.y - nz * half), (p.x + nx * half, p.y + nz * half)]).intersection(outline)
        best = None
        for g in getattr(cut, "geoms", [cut]):
            if g.is_empty or g.geom_type != "LineString":
                continue
            ends = sorted((q[0] - p.x) * nx + (q[1] - p.y) * nz for q in (g.coords[0], g.coords[-1]))
            lo, hi = ends
            if lo <= -half + 0.05 or hi >= half - 0.05 or not 2.5 <= hi - lo <= 25 or not lo <= 0 <= hi:
                continue
            if any(j != i and lines[j].intersects(g) for j in line_tree.query(g)):
                continue
            best = (0, (lo + hi) / 2, hi - lo)
        if best:
            out.append((s, best[1], best[2]))
    return out


def fit_roads(data, outline, cars=False):
    """Fits data["roads"] (car roads; every record's shared vertices move with them) and data["ctl"] in place, and with
    cars=True the cars parked in the moved carriageways, once: a second fit would move the junctions the first left
    (their roads' measurements agree once their other points have moved), so data["roadfit"] records it and
    build_campus_data.py --widths refuses fitted data. Returns a summary line."""
    # Parking lay-bys the outline counts as road are the game's parking areas, drawn and filled with cars of their own.
    lots = [Polygon(pairs(a["p"]), [pairs(h) for h in a.get("h", [])]).buffer(0) for a in data["areas"] if a["t"] == "parking"]
    if lots:
        outline = outline.difference(unary_union(lots))
    disp, measured, moved_cars = _fit_pass(data, outline, cars)
    sync_ctl_widths(data)
    data["roadfit"] = {"src": OUTLINES_URL, "roads": measured, "points": len(disp)}
    shifts = [math.hypot(*d) for d in disp.values()]
    return (f"{measured} roads measured against UBC's road outlines, {len(disp)} points moved"
            f" (median {median(shifts) if shifts else 0:.1f} m, max {max(shifts, default=0):.1f} m), {moved_cars} parked vehicles moved")


def _fit_pass(data, outline, cars):
    """One pass of fit_roads: the moves by point key, the number of roads measured and of parked vehicles moved."""
    roads = [r for r in data["roads"] if r["t"] == "road" and len(r["p"]) >= 4]
    old = [LineString(pairs(r["p"])) for r in roads]
    old_w = [r["w"] for r in roads]
    uses = defaultdict(set)
    for i, r in enumerate(roads):
        for x, z in pairs(r["p"]):
            uses[KEY(x, z)].add(i)
    junctions = [Point(k) for k, s in uses.items() if len(s) > 1]
    old_tree = STRtree(old)
    jtree = STRtree(junctions) if junctions else None
    near_outline = prep(outline.buffer(SHIFT))

    cons = defaultdict(list)
    measured = {}
    for i, r in enumerate(roads):
        line = old[i]
        if not near_outline.intersects(line):
            continue
        st = _stations(i, line, max(r["w"], r.get("cw", r["w"])), outline, jtree, old, old_tree)
        if len(st) < MIN_STATIONS or len(st) * STEP < COVER * line.length:
            continue
        measured[i] = median(w for _, _, w in st)
        verts = pairs(r["p"])
        cum = [0.0]
        for (ax, az), (bx, bz) in zip(verts, verts[1:]):
            cum.append(cum[-1] + math.hypot(bx - ax, bz - az))
        for j, (x, z) in enumerate(verts):
            near = [o for s, o, _ in st if abs(s - cum[j]) <= REACH]
            if not near:
                continue
            a, b = verts[max(0, j - 1)], verts[min(len(verts) - 1, j + 1)]
            ux, uz = _unit(*a, *b)
            cons[KEY(x, z)].append((-uz, ux, median(near)))

    disp = {}
    for k, cs in cons.items():
        # Least squares over the roads through this point: n . d = o for each, with a small ridge for the min-norm move.
        a = sum(nx * nx for nx, _, _ in cs) + 0.01
        b = sum(nx * nz for nx, nz, _ in cs)
        c = sum(nz * nz for _, nz, _ in cs) + 0.01
        ex = sum(nx * o for nx, _, o in cs)
        ez = sum(nz * o for _, nz, o in cs)
        det = a * c - b * b
        dx, dz = (c * ex - b * ez) / det, (a * ez - b * ex) / det
        # A move no single measurement asks for (the roads through a junction disagree) or past SHIFT is no move.
        if math.hypot(dx, dz) <= SHIFT and all(abs(nx * dx + nz * dz - o) <= AGREE for nx, nz, o in cs):
            disp[k] = (dx, dz)
    # A vertex with no stations near it moves as its road's measured neighbours do, interpolated along the road; one
    # shared with another road and not measured stays, so nothing that met is pulled apart.
    for i in measured:
        verts = pairs(roads[i]["p"])
        cum = [0.0]
        for (ax, az), (bx, bz) in zip(verts, verts[1:]):
            cum.append(cum[-1] + math.hypot(bx - ax, bz - az))
        known = [(cum[j], disp[KEY(*v)]) for j, v in enumerate(verts) if KEY(*v) in disp]
        if not known:
            continue
        for j, v in enumerate(verts):
            k = KEY(*v)
            if k in disp or len(uses[k]) > 1:
                continue
            before = [q for q in known if q[0] <= cum[j]]
            after = [q for q in known if q[0] >= cum[j]]
            if before and after:
                (s0, d0), (s1, d1) = before[-1], after[0]
                t = (cum[j] - s0) / (s1 - s0) if s1 > s0 else 0
                disp[k] = (d0[0] + (d1[0] - d0[0]) * t, d0[1] + (d1[1] - d0[1]) * t)
            else:
                disp[k] = (before or after)[-1 if before else 0][1]

    for r in data["roads"]:
        p = r["p"]
        for j in range(0, len(p) - 1, 2):
            d = disp.get(KEY(p[j], p[j + 1]))
            if d:
                p[j], p[j + 1] = round(p[j] + d[0], 1), round(p[j + 1] + d[1], 1)
    for i, w in measured.items():
        r = roads[i]
        class_w = r.get("cw", r["w"])
        r["w"] = round(w, 1)
        if abs(r["w"] - class_w) < 0.05:
            r.pop("cw", None)
        else:
            r["cw"] = class_w

    def move(x, z):
        """The move of the old road under (x, z): its nearest segment's end moves, interpolated."""
        best = None
        for i in old_tree.query(Point(x, z).buffer(old_w_max / 2 + 0.5)):
            line = old[i]
            d = line.distance(Point(x, z))
            if d <= old_w[i] / 2 + 0.3 and (best is None or d < best[0]):
                best = (d, i)
        if best is None:
            return 0.0, 0.0
        line = old[best[1]]
        verts = list(line.coords)
        s = line.project(Point(x, z))
        cum = 0.0
        for (ax, az), (bx, bz) in zip(verts, verts[1:]):
            L = math.hypot(bx - ax, bz - az)
            if s <= cum + L or (bx, bz) == verts[-1]:
                t = (s - cum) / L if L else 0
                da, db = disp.get(KEY(ax, az), (0, 0)), disp.get(KEY(bx, bz), (0, 0))
                return da[0] + (db[0] - da[0]) * t, da[1] + (db[1] - da[1]) * t
            cum += L
        return 0.0, 0.0

    old_w_max = max(old_w) if old_w else 0
    ctl = data.get("ctl") or {}
    for key, stride in (("ped", 5), ("walk", 6), ("calm", 6), ("stop", 5), ("give", 4), ("speed", 5)):
        a = ctl.get(key, [])
        for k in range(0, len(a) - stride + 1, stride):
            dx, dz = move(a[k], a[k + 1])
            a[k], a[k + 1] = round(a[k] + dx, 1), round(a[k + 1] + dz, 1)
    for sig in ctl.get("sig", []):
        dx, dz = move(sig["x"], sig["z"])
        sig["x"], sig["z"] = round(sig["x"] + dx, 1), round(sig["z"] + dz, 1)
        for leg in sig["legs"]:
            dx, dz = move(leg[0], leg[1])
            leg[0], leg[1] = round(leg[0] + dx, 1), round(leg[1] + dz, 1)
    moved_cars = 0
    if cars:
        for kind in ("car", "bus"):
            a = data.get("vehicles", {}).get(kind, [])
            for k in range(0, len(a) - 2, 3):
                dx, dz = move(a[k], a[k + 1])
                if dx or dz:
                    a[k], a[k + 1] = round(a[k] + dx, 2), round(a[k + 1] + dz, 2)
                    moved_cars += 1
    return disp, len(measured), moved_cars


def sync_ctl_widths(data):
    """Every control node's w is the drawn width of the road it sits on: the nearest whose direction matches the node's
    (a leg's: the road it leaves along, sampled 4 m out). A signal leg on a road drawn narrower than its class also carries
    the class width as leg[6], which decides which legs get lights and which road is a junction's main one
    (world/trafficlights.js, world/signals.js), as before the roads were narrowed and fitted."""
    roads = [r for r in data["roads"] if r["t"] == "road" and len(r["p"]) >= 4]
    lines = [LineString(pairs(r["p"])) for r in roads]
    tree = STRtree(lines)

    def width(x, z, ux, uz, w):
        best = None
        for i in tree.query(Point(x, z).buffer(2)):
            line = lines[i]
            d = line.distance(Point(x, z))
            s = line.project(Point(x, z))
            a, b = line.interpolate(max(0.0, s - 1)), line.interpolate(min(line.length, s + 1))
            tx, tz = _unit(a.x, a.y, b.x, b.y)
            if d < 2 and abs(tx * ux + tz * uz) > 0.7 and (best is None or d < best[0]):
                best = (d, roads[i])
        return (best[1]["w"], best[1].get("cw", best[1]["w"])) if best else (w, None)

    ctl = data.get("ctl") or {}
    for key, stride in (("ped", 5), ("walk", 6), ("calm", 6)):
        a = ctl.get(key, [])
        for k in range(0, len(a) - stride + 1, stride):
            # ped, walk and calm carry the road's tangent (ux, uz) at the node.
            a[k + 4] = width(a[k], a[k + 1], a[k + 2], a[k + 3], a[k + 4])[0]
    for sig in ctl.get("sig", []):
        for leg in sig["legs"]:
            class_w = leg[6] if len(leg) > 6 else leg[4]
            w, cw = width(leg[0] + leg[2] * 4, leg[1] + leg[3] * 4, leg[2], leg[3], leg[4])
            cw = cw or class_w
            del leg[6:]
            leg[4] = w
            if cw - w >= 0.05:
                leg.append(cw)
