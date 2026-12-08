"""Cross-check Main Mall tree crowns against LiDAR. See docs/mainmall-trees.json.

Run after pipeline/mainmall_lidar.py and node tools/bake-chunks.mjs. The High
tree cache provides the stable anchors for the optional visual layer. Its own
render adjustments are deliberately excluded from that cache.
"""

import argparse
import hashlib
import io
import json
import subprocess
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
import pyproj
import shapefile
import shapely as shp

ROOT = Path(__file__).resolve().parents[1]
URL = "https://borealisdata.ca/api/access/datafile/898226"
SHA = "c857976c60863e0e0c5c711bbd101c7d2cae80e21eb7e2e2fe821b0212bf7e33"
BOX = (-850, -990, -450, -430)
MALL = ROOT / "data/mainmall"
MODULE = ROOT / "src/world/mainmalltrees.js"
REPORT = ROOT / "docs/mainmall-trees.json"


def crowns(raw, origin):
    if hashlib.sha256(raw).hexdigest() != SHA:
        raise ValueError("Unexpected Tree_2021.zip checksum")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        prefix = "tree_2021_pyjoined."
        prj = pyproj.CRS.from_wkt(z.read(prefix + "prj").decode())
        if prj.to_epsg() != 3857:
            raise ValueError("Unexpected tree point CRS")
        sf = shapefile.Reader(**{ext: io.BytesIO(z.read(prefix + ext)) for ext in ("shp", "dbf", "shx")})
    ll = pyproj.Transformer.from_crs(prj, 4326, always_xy=True)
    found = []
    for rec in sf.iterShapeRecords(fields=["date", "height", "height_lid", "theight", "live_tree"]):
        p = rec.record
        if p.date.year != 2021:
            raise ValueError("Unexpected tree year")
        lon, lat = ll.transform(*rec.shape.points[0])
        x, z = (lon - origin["lon"]) * origin["kx"], (origin["lat"] - lat) * origin["kz"]
        # The margin keeps nearest-neighbour comparisons valid at the raster boundary.
        if BOX[0] - 5 < x < BOX[2] + 5 and BOX[1] - 5 < z < BOX[3] + 5:
            found.append((x, z, p.height, p.height_lid, p.theight, p.live_tree == "Dead"))
    return np.array(found)


def anchors():
    # Reuse final artist edits, original gameplay scales and parkour definitions.
    script = """
      import fs from 'node:fs';
      import './tools/browserish.mjs';
      const { nearLine } = await import('./src/activities/races/racerules.js');
      const { treeSpec, SPECIES } = await import('./src/world/trees.js');
      const trees = JSON.parse(fs.readFileSync('data/world/ubc/c/high/trees.json'));
      const selected = trees.filter(([x,z]) => x>=-855 && x<=-445 && z>=-995 && z<=-425);
      console.log(JSON.stringify(selected.map(t => {
        const {sp,sy} = treeSpec(t);
        return [t[0],t[1],sp,sy*SPECIES[sp].H,!!t[5]?.[1],nearLine(t[0],t[1],63)];
      })));
    """
    return json.loads(subprocess.check_output(["node", "--input-type=module", "-e", script], cwd=ROOT))


def extract(points, trees, campus, grid):
    game = np.array([t[:2] for t in trees])
    distances = np.linalg.norm(game[:, None] - points[None, :, :2], axis=2)
    nearest = distances.argmin(axis=1)
    reverse = distances.argmin(axis=0)
    seconds = np.partition(distances, 1, axis=1)[:, 1]
    other = np.partition(distances, 1, axis=0)[1]
    walls = shp.STRtree([shp.Polygon(np.array(b["p"]).reshape(-1, 2)) for b in campus["buildings"]])
    hits, offsets, discrepancy = [], [], []
    pairs = 0
    for i, (x, z, sp, old, measured, route) in enumerate(trees):
        if not (BOX[0] <= x < BOX[2] and BOX[1] <= z < BOX[3]) or measured:
            continue
        j = nearest[i]
        gap = distances[i, j]
        if reverse[j] != i or gap > 3 or min(seconds[i], other[j]) < gap + 0.6:
            continue
        cx, cz, height, previous, field, dead = points[j]
        if dead or not 4 <= height <= 42:
            continue
        if walls.query(shp.Point(cx, cz), predicate="dwithin", distance=4).size:
            continue
        pairs += 1
        if grid is not None:
            # A tall surface alone is insufficient evidence for vegetation. Require a
            # segmented crown and several supporting returns in the same small area.
            ix, iz = int(cx - BOX[0]), int(cz - BOX[1])
            if ix < 3 or iz < 3 or ix >= grid.shape[1] - 3 or iz >= grid.shape[0] - 3:
                continue
            patch = grid[iz-3:iz+4, ix-3:ix+4]
            rows, cols = np.ogrid[iz-3:iz+4, ix-3:ix+4]
            close = (cols + BOX[0] + 0.5 - cx)**2 + (rows + BOX[1] + 0.5 - cz)**2 <= 3**2
            samples = patch[close & (patch >= 3) & (patch <= 55)]
            if len(samples) < 9:
                continue
            surface = float(np.percentile(samples, 90))
            if abs(height - surface) > max(2, 0.18 * height):
                continue
        else:
            # Archive-only fallback requires agreement with a second height field.
            if not any(v > 0 and abs(height - v) <= max(1.5, 0.15 * height) for v in (previous, field)):
                continue
            surface = height
        target = round(surface * 10)
        # Bound visual divergence from the old interaction geometry. Never lower a
        # climbing crown beneath a fixed swing anchor (86% of the gameplay height).
        if not ((0.96 if route else 0.72) * old <= target / 10 <= (1.4 if route else 1.65) * old):
            continue
        hits.append([round(x * 10), round(z * 10), sp, target])
        offsets.append(gap)
        discrepancy.append(abs(surface - height))
    if not hits or len({(x, z) for x, z, *_ in hits}) != len(hits):
        raise ValueError("Empty or conflicting canopy height overlay")
    return sorted(hits), pairs, round(float(np.median(offsets)), 3), round(float(np.median(discrepancy)), 3)


def oak_rows(trees, origin, grid, offline):
    """Surveyed oak pairs and three reviewed gaps along the two rows beside the Mall."""
    if grid is None:
        return [], []
    source = json.loads((ROOT / "docs/tree-inventory.json").read_bytes())
    raw = offline.read_bytes() if offline else urllib.request.urlopen(source["source"], timeout=90).read()
    if hashlib.sha256(raw).hexdigest() != source["sha256"]:
        raise ValueError("Unexpected UBC tree inventory")
    game = np.array([t[:2] for t in trees])
    additions, updates = [], []
    for f in json.loads(raw)["features"]:
        p = f["properties"]
        if not (p["TAXA"] or "").startswith("Quercus ") or p["LIVE_TREE"] != "Live" or p["TREE_STATUS"]:
            continue
        h, a, b = p["THEIGHT"], p["CROWNWIDTH1"], p["CROWNWIDTH2"]
        if not all(v and 3 < v < 35 for v in (h, a, b)):
            continue
        lon, lat = f["geometry"]["coordinates"]
        x, z = (lon - origin["lon"]) * origin["kx"], (origin["lat"] - lat) * origin["kz"]
        if not (-790 <= x <= -640 and -790 <= z <= -530 and abs(x + 655 - (z + 560) * 120 / 228) <= 25):
            continue
        u, v = int(x - BOX[0]), int(z - BOX[1])
        area = grid[v-2:v+3, u-2:u+3]
        observed = area[(area >= 3) & (area <= 45)]
        if len(observed) < 15:
            continue
        estimate = float(np.percentile(observed, 90))
        if abs(estimate - h) > max(2, 0.21 * h):
            continue
        d = np.linalg.norm(game - (x, z), axis=1)
        i, j = np.argsort(d)[:2]
        width = round((a + b) * 5)
        if p["TREEID"] in {"2018", "2024", "2112"} and d[i] > 7:
            additions.append([round(x, 1), round(z, 1), 1, 0, 0, [0, round(h * 10), width]])
        elif d[i] <= 3 and d[j] >= d[i] + 1:
            tx, tz, sp, old, measured, route = trees[i]
            if not measured and h >= old * (0.95 if route else 0.75):
                updates.append([round(tx * 10), round(tz * 10), sp, round(h * 10), width])
    return sorted(additions), sorted(updates)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, help="Offline copy of Tree_2021.zip")
    parser.add_argument("--inventory", type=Path, help="Offline copy of the GeoJSON pinned by pipeline/trees.mjs")
    parser.add_argument("--archive-only", action="store_true", help="Use DBF cross-check without the Metro Vancouver raster")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    raw = args.archive.read_bytes() if args.archive else urllib.request.urlopen(URL, timeout=90).read()
    campus = json.loads((ROOT / "data/campus.json").read_bytes())
    points = crowns(raw, campus["origin"])
    grid = None if args.archive_only else np.fromfile(MALL / "lidar-height.bin", dtype="<u2").reshape(560, 400) / 10
    if grid is not None:
        flags = np.fromfile(MALL / "lidar-flags.bin", dtype="u1").reshape(grid.shape)
        grid[(flags & 10) != 2] = np.nan  # missing top or >5 m to the nearest observed ground
    trees = anchors()
    rows, pairs, offset, error = extract(points, trees, campus, grid)
    additions, updates = oak_rows(trees, campus["origin"], grid, args.inventory)
    lidar_count = len(rows)
    oak_keys = {tuple(row[:2]) for row in updates}
    rows = [row for row in rows if tuple(row[:2]) not in oak_keys]
    report = {
        "source": "Nan Wang (2025), Historically Changed 3D University of British Columbia (UBC) Buildings and Landscapes",
        "doi": "https://doi.org/10.5683/SP3/QBKO8S", "download": URL, "sha256": SHA,
        "license": "CC BY 4.0", "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
        "file": "Tree_2021.zip", "dbfDate": "2021-07-01", "crs": "EPSG:3857 verified in PRJ and bounding box",
        "units": "Estimated height above a 1 m TIN-derived DTM, metres", "boxXZ": BOX,
        "rasterMetadata": None if grid is None else "../data/mainmall/lidar.json",
        "singleSource": grid is None, "pairsBeforeHeightChecks": pairs, "visualUpdatesHigh": len(rows) + len(updates),
        "renderHeightOnly": len(rows), "canopyMatchesBeforeInventoryOverrides": lidar_count,
        "sourceInventory": "tree-inventory.json", "oakFormUpdates": len(updates), "additionalVisualOaks": len(additions),
        "rasterCredit": "Contains information licensed under the Open Government Licence – Metro Vancouver.",
        "medianHorizontalGapM": offset, "medianCrossSourceHeightDifferenceM": None if grid is None else error,
        "method": "Reciprocal matches within 3 m with 0.6 m separation from alternatives. Require 4 m from buildings. Compare the 2021 segment height to the 90th percentile of the 2022 surface in a 3 m radius. Reject samples without a ground observation within 5 m. The surface has no dedicated vegetation class.",
        "metricsScope": "Median offsets and cross-source height differences are for accepted segmented crowns before oak overrides. These are agreement metrics, not measured errors against ground truth.",
        "oakMethod": "Use live UBC inventory oaks with measured heights and crown diameters supported by 2022 LiDAR. Reviewed gap candidates have UBC IDs 2018, 2024, 2112. New trunks require clear ground and 6 m separation from current trees.",
        "use": "Adjust existing visual scales and supplement the render and collider lists. Gameplay tree IDs and swing anchors are unchanged. No raw UBC point cloud is redistributed.",
    }
    data = "\n".join("  [" + str(x * 65536 + z) + ", " + json.dumps(values) + "]," for x, z, *values in sorted(rows + updates))
    module = """// Generated by pipeline/mainmall_trees.py. Nan Wang, CC BY 4.0, see docs/mainmall-trees.json.
// Contains information licensed under the Open Government Licence – Metro Vancouver.
// Key: packed decimetre x,z. Value: original game form, height and optional oak width in dm.
import { isClear } from './clear.js';

const query = new URLSearchParams(location.search);
const enabled = query.get('mall') !== '0' && query.get('survey') !== '0';
const heights = new Map([
""" + data + """
]);
const oaks = """ + json.dumps(additions) + """;

// Append to the render and collider list. Keep original gameplay IDs and swing anchors.
export function withMallOaks(trees) {
  if (!enabled) return trees;
  const extra = oaks.filter(([x, z]) => isClear(x, z, 1.4, new Set()) &&
    !trees.some((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 < 36));
  return extra.length ? trees.concat(extra) : trees;
}

// Only the transient render scale changes. Cached trees, anchor order, colliders
// and multiplayer traversal retain their original gameplay transforms.
export function applyMallCanopy(t, spec, nominalHeight) {
  if (!enabled || t[0] < -850 || t[0] >= -450 || t[1] < -990 || t[1] >= -430 || t[5]?.[1]) return;
  const row = heights.get(Math.round(t[0] * 10) * 65536 + Math.round(t[1] * 10));
  if (!row || row[0] !== spec.sp) return;
  if (row[2]) {
    // Oak template: 17 m tall, nominal radius 7.6 m.
    spec.sp = 0;
    spec.s = Math.min(1.7, row[2] / 152);
    nominalHeight = 17;
  }
  spec.sy = row[1] / (10 * nominalHeight);
}
"""
    for path, content in [(MODULE, module), (REPORT, json.dumps(report, indent=2) + "\n")]:
        if args.check:
            if path.read_text(encoding="utf8") != content:
                raise ValueError(f"Stale tree result: {path}")
        else:
            path.write_text(content, encoding="utf8", newline="\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
