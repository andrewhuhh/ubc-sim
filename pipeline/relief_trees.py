"""Fit asymmetric broadleaf crowns to Main Mall's 2022 LiDAR returns."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import subprocess
import urllib.request

import numpy as np
from scipy.spatial import cKDTree
import shapely as shp

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "src/world/reliefcrowns.js"
MALL = ROOT / "data/mainmall"
NEAR, MID = 24, 10


def clusters(points, count, envelope):
    # Deterministic farthest-point seeds, then three Lloyd passes. Coordinates
    # are relative to a single stem, with no rotation into a generic tree frame.
    seeds = [np.argmax(points[:, 1])]
    d2 = np.full(len(points), np.inf)
    for _ in range(count - 1):
        d2 = np.minimum(d2, ((points - points[seeds[-1]]) ** 2).sum(axis=1))
        seeds.append(d2.argmax())
    centres = points[seeds].copy()
    for _ in range(3):
        _, labels = cKDTree(centres).query(points)
        for j in range(count):
            if (labels == j).any():
                centres[j] = points[labels == j].mean(axis=0)
    radii = []
    for j, c in enumerate(centres):
        r = np.linalg.norm(points[labels == j] - c, axis=1)
        radii.append(np.quantile(r, 0.85) if len(r) else 0.8)
    # A finite leaf spray occupies the cluster's volume. Keep upper cards
    # centred below the measured top and the lower cards above head level.
    radii = np.clip(np.array(radii) * 1.12, 0.85, 3.35 if count == NEAR else 4.8)
    centres[:, 1] = np.clip(centres[:, 1], 2.75 + radii * 0.6, envelope - radii * 0.5)
    compressed = np.column_stack((centres[:, 0] * 10 + 128, centres[:, 1] * 5,
                                  centres[:, 2] * 10 + 128, radii * 10))
    return np.clip(np.rint(compressed), 0, 255).astype("u1").tobytes()


def game_trees():
    # Include the three surveyed gap oaks and use the previous pass's forms.
    js = """
      import './tools/browserish.mjs';
      import fs from 'node:fs';
      const {treeSpec, SPECIES} = await import('./src/world/trees.js');
      const {applyMallCanopy, withMallOaks} = await import('./src/world/mainmalltrees.js');
      const list = withMallOaks(JSON.parse(fs.readFileSync('data/world/ubc/c/high/trees.json')));
      console.log(JSON.stringify(list.filter(([x,z])=>x>-862&&x<-438&&z>-1002&&z<-418).map(t=>{
        const s=treeSpec(t);
        const trunk=[.56,.31,.18,.56,.7][s.sp]*s.s;
        applyMallCanopy(t,s,SPECIES[s.sp].H);
        return [t[0],t[1],s.sp,trunk];
      })));
    """
    return np.array(json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js], cwd=ROOT)))


def survey_trees(origin, filepath):
    src = json.loads((ROOT / "docs/tree-inventory.json").read_bytes())
    raw = filepath.read_bytes() if filepath else urllib.request.urlopen(src["source"], timeout=90).read()
    if hashlib.sha256(raw).hexdigest() != src["sha256"]:
        raise ValueError("Unexpected inventory checksum")
    xy, genera = [], []
    for f in json.loads(raw)["features"]:
        p = f["properties"]
        if p["TREE_STATUS"] or p["LIVE_TREE"] == "Dead" or not p["TAXA"]:
            continue
        lon, lat = f["geometry"]["coordinates"]
        xy.append(((lon - origin["lon"]) * origin["kx"], (origin["lat"] - lat) * origin["kz"]))
        genera.append(p["TAXA"].strip().split(" ")[0].lower())
    return cKDTree(xy), genera


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--inventory", type=Path, help="Offline GeoJSON pinned by pipeline/trees.mjs")
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    source = np.load(ROOT / "captures/lidar/points.npz")
    campus = json.loads((ROOT / "data/campus.json").read_bytes())
    grid = np.fromfile(MALL / "lidar-ground.bin", dtype="<i2").reshape(560, 400) / 100
    flags = np.fromfile(MALL / "lidar-flags.bin", dtype="u1").reshape(560, 400)
    x, z = source["x"], source["z"]
    u, v = np.floor(x + 850).astype(int), np.floor(z + 990).astype(int)
    y = source["y"] - grid[v, u]
    # 0/1 are unclassified, not vegetation classes. Require a multi-return
    # signal for each crown and keep the footprint exclusion independent.
    good = np.isin(source["classification"], (0, 1)) & (y >= 3.0) & (y < 46) & ((flags[v, u] & 8) == 0)
    obstacle = shp.union_all([shp.Polygon(np.array(b["p"]).reshape(-1, 2)).buffer(1.8) for b in campus["buildings"]
                              if min(b["p"][::2]) < -430 and max(b["p"][::2]) > -870
                              and min(b["p"][1::2]) < -410 and max(b["p"][1::2]) > -1010])
    shp.prepare(obstacle)
    good[good] &= ~shp.contains_xy(obstacle, x[good], z[good])
    points = np.column_stack((x[good], y[good], z[good]))
    multiple = source["number_of_returns"][good] > 1
    trees = game_trees()
    survey, genus = survey_trees(campus["origin"], args.inventory)
    d, tree = cKDTree(trees[:, :2]).query(points[:, [0, 2]], k=2)
    # Do not assign the seam where two adjacent crowns are equally plausible.
    selected = np.flatnonzero((d[:, 0] <= 11.5) & (d[:, 1] - d[:, 0] > 0.45))
    selected = selected[np.argsort(tree[selected, 0], kind="stable")]
    buckets = tree[selected, 0]
    rows, counts, conversions = [], [], 0
    for i, (tx, tz, prev, trunk) in enumerate(trees):
        if not (-838 < tx < -462 and -978 < tz < -442):
            continue
        distance, index = survey.query([tx, tz], k=2)
        name = genus[index[0]] if distance[0] < 3.45 and distance[1] - distance[0] > 0.65 else ""
        if name in {"thuja", "pinus", "pseudotsuga", "chamaecyparis", "tsuga", "picea", "abies", "sequoiadendron"}:
            continue
        form = 0 if name in {"quercus", "platanus", "fagus", "fraxinus", "ulmus", "tilia"} else 1 if name in {"acer", "betula", "liquidambar"} else int(prev)
        if form > 2:
            continue
        start, end = np.searchsorted(buckets, [i, i+1])
        indices = selected[start:end]
        if len(indices) < 100 or multiple[indices].sum() < 18:
            continue
        data = points[indices] - [tx, 0, tz]
        height = np.quantile(data[:, 1], 0.992)
        if not 7.0 < height < 41.5:
            continue
        # Require actual growth around the stem instead of a neighbouring
        # overhang, and enough occupied sectors for a plausible crown.
        radius = np.hypot(data[:, 0], data[:, 2])
        if np.sum((radius < 2.5) & (data[:, 1] > height * 0.52)) < 9:
            continue
        data = data[(data[:, 1] > max(3.4, height * 0.34)) & (data[:, 1] <= height + 0.35)]
        if len(data) < 90:
            continue
        angle = np.arctan2(data[:, 0], data[:, 2])
        if np.count_nonzero(np.histogram(angle, bins=8, range=(-np.pi, np.pi))[0] >= 5) < 5:
            continue
        sc = np.quantile(np.hypot(data[:, 0], data[:, 2]), 0.93)
        if sc < 2.5 or sc > height * 0.85:
            continue
        lobes = clusters(data, NEAR, height) + clusters(data, MID, height)
        rows.append([round(tx * 10), round(tz * 10), form, round(height * 10), round(sc * 10),
                     round(trunk * 100), base64.b64encode(lobes).decode()])
        counts.append(len(data))
        conversions += int(form != prev)
    if not rows or len({tuple(row[:2]) for row in rows}) != len(rows):
        raise ValueError("Missing or duplicate tree anchor")
    content = "// Generated by pipeline/relief_trees.py. See docs/relief-trees.md.\n" + \
              "// Contains information licensed under the Open Government Licence – Metro Vancouver.\n" + \
              "export const CROWNS = [\n" + "".join("  " + json.dumps(r, separators=(",", ":")) + ",\n" for r in sorted(rows)) + "];\n"
    if args.check:
        if TARGET.read_text(encoding="utf8") != content:
            raise ValueError("Stale crown layer")
    else:
        TARGET.write_text(content, encoding="utf8", newline="\n")
    print({"trees": len(rows), "returns": sum(counts), "median": np.median(counts).item(),
           "formsUpdated": conversions, "sourceBytes": len(content.encode()),
           "clock100m": sum(np.hypot(r[0]/10+666.5, r[1]/10+757.4) < 100 for r in rows).item()})


if __name__ == "__main__":
    main()
