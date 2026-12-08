"""Join the pinned UBC Locations export to existing game polygons. See docs/buildings-data.md."""

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
from statistics import mean, median
from urllib.request import urlopen

from shapely import Polygon, STRtree, box
from shapely.affinity import affine_transform
from shapely.geometry import shape

ROOT = Path(__file__).resolve().parents[1]
ASSET = ROOT / "data/building-survey.json"
MANIFEST = ROOT / "docs/building-survey.json"
REV = "885732d332a20a59143f655c83fb15e1367ebe4d"
SOURCE = f"https://raw.githubusercontent.com/UBCGeodata/ubc-geospatial-opendata/{REV}/ubcv/locations/geojson/ubcv_buildings.geojson"
DIGEST = "57433e92b67bf4b6bac7841963d388c6ad2559373155eae07f6287316c011d2e"
MAIN_MALL = box(-890, -1070, -140, -135)

# Hand-authored shells, planned interiors and their adjoining wings. Their effective heights
# are established in src/landmarks and src/interiors/places, often relative to an entry landing.
SPECIAL_IDS = {415, 417, 426, 467, 747, 1060, 2114, 2116, 2514, 4888, 4896, 5086,
               5371, 5372, 5465, 6722, 7234, 7955}
# src/activities/races/coursedata.js fixes the Skyline start and its rooftop masts at absolute Y.
SKYLINE = {"East Tower", "South Tower", "Tapestry at Wesbrook Village - Building 1",
           "The Laureates", "Eton", "TRIUMF ISAC2 Building", "Ivy on the Park - Highrise",
           "Bartlett House", "Arbutus House"}
SPECIAL_NAMES = re.compile(
    r"Green College|Building A (North|South)|Cecil Green Park|Brock Hall|Buchanan|Haida House|"
    r"Mortuary House|War Memorial Gym|Asian Centre|First Nations Longhouse|Pharmaceutical Sciences|"
    r"Old Administration Building|Vancouver School of Economics|Museum of Anthropology|Thea Koerner|"
    r"Forest Sciences Centre|Earth Sciences Building|Rose Garden|Nitobe|Ichibo-an|Ladner Clock|"
    r"Chan Centre|Recreation Centre North|Henry Angus|Life Building|Orchard Commons|Beaty Biodiversity|"
    r"Allard Hall|Robert H. Lee Alumni Centre|Bookstore|Learning Centre|Student Recreation Centre", re.I)


def acquire(path):
    if path is None:
        with urlopen(SOURCE, timeout=90) as response:
            raw = response.read()
    else:
        raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Unexpected UBC snapshot. Review the new source, schema and license before updating the pin.")
    return json.loads(raw)["features"]


def polygon(b):
    def pairs(p):
        return list(zip(p[::2], p[1::2], strict=True))

    return Polygon(pairs(b["p"]), [pairs(h) for h in b.get("h", [])]).buffer(0)


def hold_reason(b, p, src, game, iou, neighbours):
    if b.get("n") in SKYLINE:
        return "skyline"
    if b["id"] in SPECIAL_IDS or SPECIAL_NAMES.search(b.get("n", "")):
        return "custom"
    if b.get("pt") or b.get("m") or b.get("k") in {"roof", "bridge", "parking"}:
        return "partOrDeck"
    if p["HAS_SUBBLDGS"] != 0 or src.geom_type != "Polygon" or neighbours:
        return "multiple"
    if iou < 0.7 or game.geom_type != "Polygon" or b.get("rs", "flat") != "flat":
        return "shape"
    h = p["BLDG_HEIGHT"]
    if not h or not max(3.5, b.get("l", 0) * 2.5) <= h <= 90:
        return "height"
    return None


def match(campus, features, selected):
    o = campus["origin"]
    affine = [o["kx"], 0, 0, -o["kz"], -o["lon"] * o["kx"], o["lat"] * o["kz"]]
    buildings = campus["buildings"]
    geometries = [polygon(b) for b in buildings]
    index = STRtree(geometries)
    candidates = {}
    for feature in features:
        p = feature["properties"]
        if p["CONSTR_STATUS"] != "Complete":
            continue
        src = affine_transform(shape(feature["geometry"]), affine).buffer(0)
        if src.is_empty or not src.is_valid:
            raise ValueError(f"Unusable UBC footprint {p['BLDG_UID']}")
        if selected and not selected(p, src):
            continue
        scores = []
        for i in index.query(src):
            game = geometries[i]
            overlap = game.intersection(src).area
            if overlap > 0:
                scores.append((overlap / (src.area + game.area - overlap), int(i)))
        if not scores:
            continue
        iou, i = max(scores)
        if iou < 0.6:
            continue
        b, game = buildings[i], geometries[i]
        # A roof, skybridge, or stacked part can be meaningful even when it covers
        # only a tiny fraction of the full footprint. Test overlap with the actual game shell.
        overlapping = any(j != i and game.intersection(geometries[j]).area > 1 for j in index.query(game))
        hold = hold_reason(b, p, src, game, iou, overlapping)
        # Some ids are truncated OSM ids shared by unrelated polygons. Retain one
        # guarded row per key. Prefer an eligible height over a protected landmark.
        key = str(b["id"])
        row = dict(uid=p["BLDG_UID"], code=p["BLDG_CODE"], name=p["NAME"],
                   anchor=[*b["p"][:2], len(b["p"])], gameName=b.get("n", ""),
                   height=round(p["BLDG_HEIGHT"], 2) if p["BLDG_HEIGHT"] else None,
                   material=p["CONSTR_TYPE"], usage=p["BLDG_USAGE"], iou=round(iou, 4),
                   applyHeight=hold is None)
        rank = (hold is None, iou, row["uid"])
        if key not in candidates or rank > candidates[key][0]:
            candidates[key] = (rank, row, hold, src.centroid.distance(game.centroid), b["H"])
    return candidates


def encode(rows):
    return ("{\n" + ",\n".join(
        f'  "{key}":' + json.dumps(rows[key], ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        for key in sorted(rows, key=int)) + "\n}\n").encode()


def manifest(campus, features, candidates, data):
    props = [f["properties"] for f in features]
    complete = [p for p in props if p["CONSTR_STATUS"] == "Complete"]
    diffs = [abs(baseline - row["height"]) for _, row, hold, _, baseline in candidates.values() if not hold]
    excluded = Counter(hold for _, _, hold, _, _ in candidates.values() if hold)
    return dict(dataset="UBC Vancouver Locations — buildings", revision=REV, source=SOURCE, sha256=DIGEST,
                snapshotDate="2026-08-04", license="PDDL-1.0",
                licenseUrl="https://opendatacommons.org/licenses/pddl/1-0/",
                metadata=f"https://github.com/UBCGeodata/ubc-geospatial-opendata/tree/{REV}/ubcv/locations",
                coverage="UBC Vancouver and neighbourhoods, including UNA. Completed records only.",
                resolution="Individual building envelopes. Survey accuracy unspecified.",
                units="EPSG:4326 longitude/latitude. BLDG_HEIGHT in metres above grade to highest roof point.",
                use="Spatial join to existing game polygons, selective roof heights and structural material hints.",
                sourceRecords=len(props), complete=len(complete),
                completeWithHeight=sum(p["BLDG_HEIGHT"] is not None for p in complete),
                gameRecords=len(campus["buildings"]), matched=len(candidates),
                eligibleHeights=len(diffs), heldByFirstReason=dict(sorted(excluded.items())),
                medianMatchedIoU=round(median(x[1]["iou"] for x in candidates.values()), 4),
                medianMatchedCentroidOffsetM=round(median(x[3] for x in candidates.values()), 3),
                meanAbsoluteChangeFromRawGameM=round(mean(diffs), 3),
                medianAbsoluteChangeFromRawGameM=round(median(diffs), 3),
                assetBytes=len(data), assetSha256=hashlib.sha256(data).hexdigest())


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--source", type=Path, help="local copy of the pinned GeoJSON for offline builds")
    ap.add_argument("--check", action="store_true", help="compare outputs without writing")
    scope = ap.add_mutually_exclusive_group()
    scope.add_argument("--region", choices=["main-mall", "full-campus"], default="full-campus")
    scope.add_argument("--building", help="UBC building code or UID, e.g. IBLC or VBL10080")
    args = ap.parse_args()
    features = acquire(args.source)
    campus = json.loads((ROOT / "data/campus.json").read_bytes())
    selected = None
    if args.building:
        selected = lambda p, src: args.building.upper() in (p["BLDG_UID"], p["BLDG_CODE"])
    elif args.region == "main-mall":
        selected = lambda p, src: MAIN_MALL.covers(src.centroid)
    candidates = match(campus, features, selected)
    if not candidates:
        ap.error("No eligible footprint matches in the requested selection")
    rows = {key: candidate[1] for key, candidate in candidates.items()}
    if selected:
        # Keep all records outside the selection, including the full-campus
        # winner when unrelated game polygons share a truncated id.
        original = json.loads(ASSET.read_bytes())
        for key, row in list(rows.items()):
            if key in original and original[key]["uid"] != row["uid"]:
                if args.building:
                    ap.error(f"Ambiguous game id {key}. Rebuild the full campus to resolve.")
                del rows[key]
        previous = {v["uid"]: k for k, v in original.items()}
        for key, row in rows.items():
            if row["uid"] in previous:
                original.pop(previous[row["uid"]])
        data = encode(original | rows)
        if args.check and data != ASSET.read_bytes().replace(b"\r\n", b"\n"):
            raise SystemExit(f"Stale selection in {ASSET}")
        if not args.check:
            ASSET.write_bytes(data)
        print(f"{len(rows)} selected rows. Run a full check before releasing.")
        return
    data = encode(rows)
    report = manifest(campus, features, candidates, data)
    outputs = {ASSET: data, MANIFEST: (json.dumps(report, indent=2, ensure_ascii=False) + "\n").encode()}
    for path, expected in outputs.items():
        if args.check:
            if path.read_bytes().replace(b"\r\n", b"\n") != expected:
                raise SystemExit(f"Stale output {path}")
        else:
            path.write_bytes(expected)
    print(json.dumps(report, indent=2, ensure_ascii=True))


if __name__ == "__main__":
    main()
