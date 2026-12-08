"""Derive small roof tiers from Wang (2025), CC BY 4.0. See docs/sources.md."""
import argparse
import hashlib
import json
import os
import shutil
import tempfile
import urllib.request
from pathlib import Path

import numpy as np
import pyproj
import shapefile
import shapely as shp

ROOT = Path(__file__).resolve().parents[1]
URL = "https://borealisdata.ca/api/access/datafile/898230"
SHA256 = "c95b04e0aaa0de1c693ae3f790a42327a153ee1dee86b9f7aade54da54df591e"
STEP = 1.5


def source(path):
    if not path.is_file():
        path.parent.mkdir(exist_ok=True, parents=True)
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as dst:
            temp = Path(dst.name)
            try:
                with urllib.request.urlopen(URL, timeout=120) as src:
                    shutil.copyfileobj(src, dst)
            except Exception:
                dst.close()
                temp.unlink(missing_ok=True)
                raise
        if hashlib.sha256(temp.read_bytes()).hexdigest() != SHA256:
            temp.unlink()
            raise ValueError("Unexpected Borealis download checksum")
        os.replace(temp, path)
    elif hashlib.sha256(path.read_bytes()).hexdigest() != SHA256:
        raise ValueError(f"Unexpected cached archive checksum: {path}")
    return shapefile.Reader(str(path))


def triangles(shape):
    # Triangle strips are followed by planar base rings. Exclude seams between
    # strips and vertical faces, which have no unique elevation in plan view.
    starts = np.asarray(shape.parts)
    ends = np.r_[starts[1:], len(shape.points)]
    types = np.asarray(shape.partTypes)
    counts = np.where(types == 0, ends - starts - 2, 0)
    if np.any(counts < 0) or np.any(~np.isin(types, [0, 2, 3])):
        raise ValueError("Unexpected MultiPatch part type or size")
    offsets = np.repeat(starts - np.cumsum(counts) + counts, counts)
    return (offsets + np.arange(len(offsets)))[:, None] + np.arange(3)


def surface(uv, heights, faces, dims):
    """Rasterize an upper envelope at cell centres using barycentric interpolation."""
    f = uv[faces]
    lo = np.maximum(np.ceil(f.min(axis=1)).astype(int), 0)
    hi = np.minimum(np.floor(f.max(axis=1)).astype(int), dims - 1)
    w, h = np.maximum(hi - lo + 1, 0).T
    count = w * h
    if count.sum() > 5_000_000:
        raise ValueError("Excessive raster work")
    ids = np.repeat(np.arange(len(faces)), count)
    index = np.arange(len(ids)) - np.repeat(np.cumsum(count) - count, count)
    i = lo[ids, 0] + index % w[ids]
    j = lo[ids, 1] + index // w[ids]
    a, b, c = f[ids].transpose(1, 0, 2)
    bx, by = (b - a).T
    cx, cy = (c - a).T
    dx, dy = i - a[:, 0], j - a[:, 1]
    det = bx * cy - by * cx
    det[np.abs(det) < 1e-8] = np.nan
    s, t = (dx * cy - dy * cx) / det, (dy * bx - dx * by) / det
    keep = (s >= -1e-7) & (t >= -1e-7) & (s + t <= 1.0000001)
    za, zb, zc = heights[faces[ids]].T
    grid = np.full(dims, -np.inf)
    np.maximum.at(grid, (i[keep], j[keep]), (za + (zb - za) * s + (zc - za) * t)[keep])
    return grid


def tiers(poly, xy, heights, faces):
    # Sample on a building-aligned grid so a straight parapet stays straight.
    edges = np.diff(np.asarray(poly.exterior.coords), axis=0)
    u = edges[np.argmax(np.linalg.norm(edges, axis=1))]
    u = u / np.linalg.norm(u)
    frame = np.array([u, [-u[1], u[0]]])
    bounds = np.asarray(poly.exterior.coords) @ frame.T
    origin = bounds.min(axis=0) + STEP / 2
    dims = np.ceil(np.ptp(bounds, axis=0) / STEP).astype(int)
    if dims.prod() > 30000:
        return
    sample = surface((xy @ frame.T - origin) / STEP, heights, faces, dims)
    grid = (np.indices(dims).reshape(2, -1).T * STEP + origin) @ frame
    inset = poly.buffer(-0.65)
    inside = shp.contains_xy(inset, *grid.T).reshape(dims)
    valid = inside & np.isfinite(sample) & (sample > 2)
    coverage = valid.sum() / max(1, inside.sum())
    if coverage < 0.88 or valid.sum() < 35:
        return
    roof = sample[valid]
    # The most represented half-metre band anchors the deck. Require a broad,
    # relatively flat deck to reject ridges and noisy or mixed surfaces.
    band = np.round(roof * 2).astype(int)
    mode = np.bincount(band).argmax() / 2
    near = roof[np.abs(roof - mode) < 0.65]
    if len(near) < len(roof) * 0.32 or np.quantile(roof, 0.18) < mode - 1.5:
        return
    deck = float(np.median(near))
    raised = valid & (sample > deck + 1.35) & (sample < deck + 12)
    if raised.sum() < 6 or raised.sum() > valid.sum() * 0.5:
        return
    i, j = np.where(raised)
    regions = shp.coverage_union_all(shp.box(i - 0.5, j - 0.5, i + 0.5, j + 0.5))
    out = []
    for part in sorted(shp.get_parts(regions), key=lambda p: -p.area):
        if part.area < 6 or len(out) >= 8 or part.interiors:
            continue
        dz = sample[i, j][shp.contains_xy(part, i, j)] - deck
        if not dz.size or np.quantile(dz, 0.8) - np.quantile(dz, 0.2) > 2.5:
            continue
        level = round(float(np.median(dz)), 1)
        shell = shp.Polygon((np.asarray(part.exterior.coords) * STEP + origin) @ frame)
        trimmed = shell.simplify(0.85).intersection(inset)
        if not isinstance(trimmed, shp.Polygon) or trimmed.area < 12 or trimmed.interiors:
            continue
        p = np.round(np.asarray(trimmed.exterior.coords)[:-1], 1)
        simplified = shp.Polygon(p)
        if len(p) > 40 or not simplified.is_valid or not poly.contains(simplified):
            continue
        if any(simplified.intersects(other) for _, _, other in out):
            continue
        out.append((level, p.ravel().tolist(), simplified))
    if out:
        return [[h, p] for h, p, _ in out], {
            "deck": round(deck, 1), "top": round(deck + max(h for h, _, _ in out), 1),
            "coverage": round(float(coverage), 3),
        }


def key(b):
    return f"{b['id']}@{b['p'][0]:g},{b['p'][1]:g}"


def footprint(b):
    return shp.Polygon(np.array(b["p"]).reshape(-1, 2),
                       [np.array(r).reshape(-1, 2) for r in b.get("h", [])])


def validate(survey, campus):
    shells = {key(b): b for b in campus["buildings"]}
    profiles = survey["profiles"]
    if profiles.keys() != survey["buildings"].keys():
        raise ValueError("Profile and tier keys differ")
    for k, levels in survey["buildings"].items():
        if k not in shells or not 1 <= len(levels) <= 8:
            raise ValueError(f"Missing footprint or invalid tier count: {k}")
        shell = footprint(shells[k])
        profile = profiles[k]
        if not (0.8 <= profile["overlap"] <= 1 and 0.88 <= profile["coverage"] <= 1
                and 0 <= profile["source"] < 434 and 2 <= profile["deck"] < profile["top"]
                and abs(profile["top"] - profile["deck"] - max(h for h, _ in levels)) < 0.11):
            raise ValueError(f"Invalid roof profile: {k}")
        seen = []
        for rise, coords in levels:
            roof = shp.Polygon(np.asarray(coords).reshape(-1, 2))
            if not (1.3 <= rise <= 12 and roof.is_valid and roof.area > 0 and shell.contains(roof)
                    and all(roof.disjoint(other) for other in seen)):
                raise ValueError(f"Invalid, overlapping or out-of-bounds roof: {k}")
            seen.append(roof)
    print(f"{len(profiles)} matched footprints, {sum(map(len, survey['buildings'].values()))} tiers")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, default=Path(tempfile.gettempdir()) / "ubcsim-wang-2021.zip")
    parser.add_argument("--output", type=Path, default=ROOT / "data/roof-survey.json")
    parser.add_argument("--id", type=int, action="append", help="Refresh IDs in an existing output")
    parser.add_argument("--validate-only", action="store_true", help="Check saved output offline")
    args = parser.parse_args()
    campus = json.loads((ROOT / "data/campus.json").read_text(encoding="utf8"))
    if args.validate_only:
        validate(json.loads(args.output.read_text(encoding="utf8")), campus)
        return
    o = campus["origin"]
    # The file's PRJ specifies NAD83(CSRS) UTM 10N (not generic NAD83) and
    # CGVD2013 heights. Only local height differences enter the game.
    to_geo = pyproj.Transformer.from_crs(3157, 4326, always_xy=True)
    buildings = [b for b in campus["buildings"] if not args.id or b["id"] in args.id]
    polys = [footprint(b) for b in buildings]
    if args.id and set(args.id) - {b["id"] for b in buildings}:
        parser.error("Unknown building ID")
    tree = shp.STRtree(polys)
    survey = {"buildings": {}, "profiles": {}}
    if args.id and args.output.exists():
        survey = json.loads(args.output.read_text())
        for section in survey.values():
            for k in list(section):
                if int(k.split("@")[0]) in args.id:
                    del section[k]
    with source(args.archive) as reader:
        for row, shape in enumerate(reader.iterShapes()):
            if not shape.points:
                continue
            if args.id:
                west, south, east, north = to_geo.transform_bounds(*shape.bbox)
                window = shp.box((west - o["lon"]) * o["kx"], (o["lat"] - north) * o["kz"],
                                 (east - o["lon"]) * o["kx"], (o["lat"] - south) * o["kz"])
                if not tree.query(window).size:
                    continue
            lon, lat = to_geo.transform(*np.asarray(shape.points).T)
            xy = np.c_[(lon - o["lon"]) * o["kx"], (o["lat"] - lat) * o["kz"]]
            base = [xy[a:b] for a, b, kind in zip(shape.parts, [*shape.parts[1:], len(xy)], shape.partTypes)
                    if kind in (2, 3)]
            if not base or shape.partTypes.count(2) != 1:
                continue
            extent = shp.Polygon(base[0], base[1:]).buffer(0)
            if extent.is_empty:
                continue
            heights = np.asarray(shape.z) - np.min(shape.z)
            faces = None
            for idx in tree.query(extent):
                poly, b = polys[idx], buildings[idx]
                if not poly.is_valid or poly.area < 100 or b.get("rs", "flat") != "flat":
                    continue
                overlap = extent.intersection(poly).area / poly.area
                if overlap < 0.8:
                    continue
                if faces is None:
                    faces = triangles(shape)
                result = tiers(poly, xy, heights, faces)
                if result:
                    detail, profile = result
                    k = key(b)
                    if k in survey["profiles"] and survey["profiles"][k]["coverage"] >= profile["coverage"]:
                        continue
                    survey["buildings"][k] = detail
                    survey["profiles"][k] = dict(profile, source=row, overlap=round(overlap, 3))
    validate(survey, campus)
    args.output.write_text(json.dumps(survey, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n",
                           encoding="utf8", newline="\n")


if __name__ == "__main__":
    main()
