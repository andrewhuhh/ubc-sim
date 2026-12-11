"""The campus trees UBC has surveyed, in place of the generated ones where the survey covers (build_campus_data.py, a full
rebuild and --survey).

UBC Campus + Community Planning's tree inventory (ubcv_campus_trees.geojson; UBC Geodata, PDDL 1.0) lists about 9,200 live
trees over the campus core with their taxon and, for about half, their measured height and crown widths. In the surveyed
area it lists more than twice as many trees as the canopy height map's crowns, and puts them where the trunks are (the
map's crowns land 5 to 12 m off and miss 44% of the surveyed trees over 8 m), so there the survey replaces:

- the trees of data["trees"] (OSM trees and the build's park and wood scatter) inside the surveyed area;
- at runtime, the canopy-map trees, street trees, avenue trees and lawn scatter that would stand in it: veg.survey is the
  area as a bitmap the client reads (world/vegetation.js surveyed()).

A surveyed tree inside a building footprint or within INDOOR m of one is left out (drop_indoor): the survey's points sit
up to a few metres off, and a building's shell can't hold a tree.

The surveyed area is every CELL m cell within REACH m of a surveyed tree, less the game's woods (the survey leaves the
forest out, and the woods keep their trees until something measures them). Each surveyed tree is
[x, z, scale, conifer, species, crown, 1]: species is world/trees.js SPECIES by genus (GENUS), scale its measured height
over the species' (else the median of its taxon's measured trees, else its genus's, else 1), crown its measured crown
radius over the species' at that scale, and the trailing 1 marks it measured, which world/trees.js draws as it is (no
seeded size or stretch).
"""

import base64
import json
import math
import urllib.request
from collections import defaultdict
from pathlib import Path
from statistics import median

import numpy as np
from shapely.geometry import Point, Polygon
from shapely.strtree import STRtree
from shapely import contains_xy

ROOT = Path(__file__).resolve().parent.parent
TREES_URL = ("https://raw.githubusercontent.com/UBCGeodata/ubc-geospatial-opendata/885732d332a20a59143f655c83fb15e1367ebe4d/"
             "ubcv/landscape/geojson/ubcv_campus_trees.geojson")
TREES = ROOT / "tools" / "ubc-campus-trees.geojson"
CELL, REACH = 10, 20
# A surveyed tree this close to a building footprint (m), or inside it, is dropped (drop_indoor).
INDOOR = 1
OAK, MAPLE, ORNAMENTAL, FIR, CEDAR = range(5)
# world/trees.js SPECIES: height, crown radius, conifer.
SPECIES = [(17, 7.6, 0), (11.5, 4.8, 0), (6.6, 3.8, 0), (30, 4.8, 1), (21, 4.9, 1)]
GENUS = {
    **dict.fromkeys(["Quercus", "Fagus", "Platanus", "Liriodendron", "Aesculus", "Castanea", "Juglans", "Ulmus", "Zelkova", "Pterocarya"], OAK),
    **dict.fromkeys(["Prunus", "Malus", "Pyrus", "Cornus", "Magnolia", "Styrax", "Parrotia", "Stewartia", "Cercis", "Amelanchier", "Crataegus",
                     "Sorbus", "Hamamelis", "Syringa", "Ilex", "Laburnum", "Halesia", "Davidia", "Cotinus", "Rhododendron", "Arbutus", "Oxydendrum"], ORNAMENTAL),
    **dict.fromkeys(["Pseudotsuga", "Pinus", "Picea", "Abies", "Tsuga", "Sequoia", "Sequoiadendron", "Metasequoia", "Larix", "Cedrus", "Araucaria"], FIR),
    **dict.fromkeys(["Thuja", "Chamaecyparis", "Calocedrus", "Cupressus", "Juniperus", "Cryptomeria", "Taxus", "Xanthocyparis", "Cupressocyparis", "Taxodium"], CEDAR),
}
# Small maples (Japanese, vine, paperbark) are ornamentals; every other maple and broadleaf is drawn as a maple.
SMALL_MAPLES = {"palmatum", "circinatum", "griseum", "japonicum", "shirasawanum", "ginnala", "tataricum"}


def survey(project):
    """The surveyed live trees as dicts {x, z, sp, h, crown} (h and crown None where unmeasured); the geojson is cached in tools/ (gitignored)."""
    if not TREES.exists():
        req = urllib.request.Request(TREES_URL, headers={"User-Agent": "ubc-simulator-data-builder/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r:
            TREES.write_bytes(r.read())
    out = []
    for f in json.loads(TREES.read_text())["features"]:
        p, g = f["properties"], f["geometry"]
        if not g or p.get("LIVE_TREE") == "Dead":
            continue
        taxa = (p.get("TAXA") or "").split()
        genus = taxa[0] if taxa else ""
        if genus == "Acer":
            sp = ORNAMENTAL if len(taxa) > 1 and taxa[1] in SMALL_MAPLES else MAPLE
        else:
            sp = GENUS.get(genus, FIR if (p.get("TREE_TYPE") or "").startswith("C") else MAPLE)
        widths = [w for w in (p.get("CROWNWIDTH1"), p.get("CROWNWIDTH2")) if w and w > 0]
        x, z = project(g["coordinates"][1], g["coordinates"][0])
        out.append({"x": x, "z": z, "sp": sp, "taxon": " ".join(taxa[:2]), "genus": genus,
                    "h": p["THEIGHT"] if (p.get("THEIGHT") or 0) > 0.5 else None, "crown": sum(widths) / len(widths) if widths else None})
    return out


def area_bitmap(trees, data):
    """The surveyed area as a bitmap over data bounds: cells within REACH m of a surveyed tree, less the woods."""
    minx, minz, maxx, maxz = data["bounds"]
    x0, z0 = math.floor(minx / CELL) * CELL, math.floor(minz / CELL) * CELL
    w, h = int(math.ceil((maxx - x0) / CELL)), int(math.ceil((maxz - z0) / CELL))
    grid = np.zeros((h, w), bool)
    k = int(math.ceil(REACH / CELL))
    for t in trees:
        ci, cj = int((t["x"] - x0) // CELL), int((t["z"] - z0) // CELL)
        for j in range(max(0, cj - k), min(h, cj + k + 1)):
            for i in range(max(0, ci - k), min(w, ci + k + 1)):
                if math.hypot(x0 + (i + 0.5) * CELL - t["x"], z0 + (j + 0.5) * CELL - t["z"]) <= REACH:
                    grid[j, i] = True
    pairs = lambda f: list(zip(f[0::2], f[1::2]))
    xs, zs = np.meshgrid(x0 + (np.arange(w) + 0.5) * CELL, z0 + (np.arange(h) + 0.5) * CELL)
    for a in data["areas"]:
        if a["t"] == "wood":
            grid &= ~contains_xy(Polygon(pairs(a["p"]), [pairs(r) for r in a.get("h", [])]).buffer(0), xs, zs)
    return {"cell": CELL, "x0": x0, "z0": z0, "w": w, "h": h, "bits": base64.b64encode(np.packbits(grid.ravel(), bitorder="little").tobytes()).decode()}, grid


def apply_survey(data, project):
    """Replaces data["trees"] inside the surveyed area with the surveyed trees and writes veg.survey. Returns a summary line."""
    trees = survey(project)
    by_taxon, by_genus = defaultdict(list), defaultdict(list)
    for t in trees:
        if t["h"]:
            by_taxon[t["taxon"]].append(t)
            by_genus[t["genus"]].append(t)

    def typical(t, key):
        for group in (by_taxon.get(t["taxon"]), by_genus.get(t["genus"])):
            vals = [o[key] for o in group or [] if o[key]]
            if len(vals) >= 3:
                return median(vals)
        return None

    bitmap, grid = area_bitmap(trees, data)
    inside = lambda x, z: 0 <= (i := int((x - bitmap["x0"]) // CELL)) < bitmap["w"] and 0 <= (j := int((z - bitmap["z0"]) // CELL)) < bitmap["h"] and grid[j, i]
    before = len(data["trees"])
    kept = [t for t in data["trees"] if not inside(t[0], t[1])]
    added = 0
    for t in trees:
        H, R, conifer = SPECIES[t["sp"]]
        height = t["h"] or typical(t, "h") or H
        scale = min(2.5, max(0.2, height / H))
        crown = t["crown"] or typical(t, "crown")
        width = min(2.5, max(0.3, (crown / 2) / (R * (1 if conifer else 0.92) * scale))) if crown else 1
        kept.append([round(t["x"], 1), round(t["z"], 1), round(scale, 2), conifer, t["sp"], round(width, 2), 1])
        added += 1
    data["trees"] = kept
    indoors = drop_indoor(data)
    data.setdefault("veg", {})["survey"] = bitmap
    return (f"{added - indoors} surveyed trees in place of {before - (len(kept) - added)} generated or OSM ones over "
            f"{int(grid.sum()) * CELL * CELL / 1e4:.0f} ha ({indoors} inside a building footprint dropped)")


def drop_indoor(data):
    """Drops the surveyed trees standing inside a building footprint or within INDOOR m of one (the survey's points sit up
    to a few metres off, and a shell can't hold a tree); returns how many."""
    pairs = lambda f: list(zip(f[0::2], f[1::2]))
    shapes = [Polygon(pairs(b["p"]), [pairs(r) for r in b.get("h", [])]).buffer(INDOOR) for b in data["buildings"] if len(b["p"]) >= 6]
    tree = STRtree(shapes)
    keep = [t for t in data["trees"] if not (len(t) > 6 and t[6] and len(tree.query(Point(t[0], t[1]), predicate="within")))]
    dropped = len(data["trees"]) - len(keep)
    data["trees"] = keep
    return dropped
