"""Grows data/campus.json and data/lots.json east and south (AGA-437) without rebuilding what is already there.

The build scripts bake the whole box from a fresh Overpass fetch, which also picks up every OSM edit made since the
last bake and re-seeds the scattered woodland trees. This keeps every existing feature as it is and adds only what lies
in the ring between the old box and the new one, taken from a build of the larger box:

  1. copy tools/ and data/ to a scratch folder, set SOUTH and EAST in its tools/build_campus_data.py, and run there
     build_campus_data.py --fetch, build_lots.py --fetch and build_campus_data.py --vegetation --fetch;
  2. uv run --with shapely tools/grow_ring.py <scratch folder>

Areas, roads and barriers crossing the old edge are clipped to the ring, so they meet the existing pieces at the edge.
Buildings, trees, points and lots are taken whole when they sit in the ring (by centroid for footprints and lots).
A ring lot's frontage road index is mapped to the merged road it faces. The box can only grow east and south: the
baked rasters (veg) decode from its min corner.
"""
import base64
import json
import sys
from pathlib import Path

from shapely.geometry import LineString, MultiLineString, MultiPolygon, Point, Polygon, box
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
STRIDE = {"furniture": 4, "entrances": 2, "ctl": {"ped": 5, "stop": 5, "give": 4, "walk": 6, "calm": 6, "speed": 5}}


def pairs(p):
    return list(zip(p[0::2], p[1::2]))


def flat(coords):
    out = []
    for x, z in coords:
        out += [round(x, 1), round(z, 1)]
    return out


def centroid(p):
    xs, zs = p[0::2], p[1::2]
    return sum(xs) / len(xs), sum(zs) / len(zs)


def main():
    src = Path(sys.argv[1])
    old = json.loads((ROOT / "data" / "campus.json").read_text())
    new = json.loads((src / "data" / "campus.json").read_text())
    ob, nb = old["bounds"], new["bounds"]
    if ob[0] != nb[0] or ob[1] != nb[1] or nb[2] < ob[2] or nb[3] < ob[3]:
        raise SystemExit("the box may only grow east and south")
    inner, outer = box(*ob), box(*nb)
    ring = outer.difference(inner)
    in_ring = lambda x, z: nb[0] <= x <= nb[2] and nb[1] <= z <= nb[3] and not (ob[0] <= x <= ob[2] and ob[1] <= z <= ob[3])
    added = {}

    def note(key, n):
        added[key] = added.get(key, 0) + n

    # Footprints and trees whole, by centroid.
    for key in ("buildings",):
        extra = [b for b in new[key] if in_ring(*centroid(b["p"]))]
        old[key] += extra
        note(key, len(extra))
    extra = [t for t in new["trees"] if in_ring(t[0], t[1])]
    old["trees"] += extra
    note("trees", len(extra))

    # Areas and roads clipped to the ring.
    for a in new["areas"]:
        poly = Polygon(pairs(a["p"]), [pairs(h) for h in a.get("h", [])]).buffer(0)
        part = poly.intersection(ring)
        for g in (part.geoms if isinstance(part, MultiPolygon) else [part]):
            if not isinstance(g, Polygon) or g.is_empty or g.area < 4:
                continue
            item = {k: v for k, v in a.items() if k not in ("p", "h")}
            item["p"] = flat(list(g.exterior.coords)[:-1])
            holes = [flat(list(r.coords)[:-1]) for r in g.interiors if len(r.coords) > 3]
            if holes:
                item["h"] = holes
            old["areas"].append(item)
            note("areas", 1)

    def clip_line(p):
        part = LineString(pairs(p)).intersection(ring)
        if part.is_empty:
            return []
        lines = part.geoms if isinstance(part, MultiLineString) else [part] if isinstance(part, LineString) else [g for g in getattr(part, "geoms", []) if isinstance(g, LineString)]
        return [flat(list(l.coords)) for l in lines if l.length >= 0.5]

    road_of = {}
    for i, r in enumerate(new["roads"]):
        for p in clip_line(r["p"]):
            road_of.setdefault(i, len(old["roads"]))
            old["roads"].append({**r, "p": p})
            note("roads", 1)

    # Points.
    for key in ("pois", "shops", "stops"):
        extra = [p for p in new.get(key, []) if in_ring(p["x"], p["z"])]
        old[key] += extra
        note(key, len(extra))
    for group in ("furniture", "entrances", "ctl"):
        for kind, arr in new[group].items():
            if arr and isinstance(arr[0], dict):
                extra = [s for s in arr if in_ring(s["x"], s["z"])]
                old[group].setdefault(kind, []).extend(extra)
                note(group, len(extra))
                continue
            s = STRIDE[group][kind] if isinstance(STRIDE[group], dict) else STRIDE[group]
            rows = [arr[i:i + s] for i in range(0, len(arr), s) if in_ring(arr[i], arr[i + 1])]
            old[group].setdefault(kind, []).extend(v for row in rows for v in row)
            note(group, len(rows))

    # Canopy trees, shrubs and hedges: packed records from the floored min corner, which both boxes share.
    for kind in ("trees", "shrubs"):
        a, b = base64.b64decode(old["veg"][kind]), base64.b64decode(new["veg"][kind])
        x0, z0 = int(nb[0] // 1), int(nb[1] // 1)
        keep = bytearray()
        for i in range(0, len(b), 5):
            x = x0 + int.from_bytes(b[i:i + 2], "little") / 10
            z = z0 + int.from_bytes(b[i + 2:i + 4], "little") / 10
            if in_ring(x, z):
                keep += b[i:i + 5]
        old["veg"][kind] = base64.b64encode(a + bytes(keep)).decode()
        note("veg." + kind, len(keep) // 5)
    extra = [h for h in new["veg"].get("hedges", []) if in_ring(*centroid(h["p"]))]
    old["veg"]["hedges"] += extra
    note("veg.hedges", len(extra))

    old["bounds"] = nb
    (ROOT / "data" / "campus.json").write_text(json.dumps(old, separators=(",", ":"), ensure_ascii=False))

    # Lots: whole by centroid, frontage road mapped to the merged road it faces.
    lo = json.loads((ROOT / "data" / "lots.json").read_text())
    ln = json.loads((src / "data" / "lots.json").read_text())
    merged = [LineString(pairs(r["p"])) if len(r["p"]) >= 4 else None for r in old["roads"]]
    for lot in ln["lots"]:
        if not in_ring(*centroid(lot["ring"])):
            continue
        item = dict(lot)
        if lot.get("road") is not None:
            r = new["roads"][lot["road"]]
            at = Polygon(pairs(lot["ring"])).centroid
            pick = min((i for i, g in enumerate(merged) if g is not None and old["roads"][i]["t"] == r["t"] and old["roads"][i].get("n") == r.get("n")),
                       key=lambda i: merged[i].distance(at), default=None)
            item["road"] = pick
        lo["lots"].append(item)
        note("lots", 1)
    for bar in ln.get("barriers", []):
        for p in clip_line(bar["p"]):
            lo["barriers"].append({**bar, "p": p})
            note("lots.barriers", 1)
    g = ln.get("gateNodes", [])
    rows = [g[i:i + 2] for i in range(0, len(g), 2) if in_ring(g[i], g[i + 1])]
    lo["gateNodes"] += [v for row in rows for v in row]
    note("lots.gateNodes", len(rows))
    (ROOT / "data" / "lots.json").write_text(json.dumps(lo, separators=(",", ":"), ensure_ascii=False))
    print("grew", ob, "->", nb, json.dumps(added))


if __name__ == "__main__":
    main()
