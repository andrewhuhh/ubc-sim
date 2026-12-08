"""Recompute the independent Main Mall orthophoto checks from digitized points.

Read docs/mainmall-alignment.md for interpretation. No registration is fitted.
"""
import hashlib
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PHOTO = ROOT / "captures/ortho/mainmall75.png"
PIXEL_HASH = "110cbb25c3571e4ce137d1e93f824aeb10b393c53942e1b481fcb6b7316e80db"

# Manual picks on four 426 x 426 windows of the uncorrected 4096 x 6144 PNG.
# Window origins are absolute pixel columns and rows. Vertices are local pixel
# indices and include no game-space adjustments.
OBSERVATIONS = {
    "UBC Echo Chamber": ((815, 1703), "circle", [
        (80, 185), (81, 222), (97, 264), (138, 305), (208, 321), (257, 306),
        (292, 277), (317, 185), (301, 136), (263, 102), (203, 83), (150, 94),
        (117, 116), (91, 151)]),
    "Frank E. Buck": ((2451, 2216), "polygon", [
        (157, 179), (162, 163), (174, 154), (209, 133), (222, 133), (231, 141),
        (284, 236), (284, 248), (273, 257), (235, 279), (222, 280), (211, 273),
        (193, 244), (201, 228), (195, 214), (177, 212)]),
    "Great Trek Cairn": ((2308, 4471), "circle", [
        (156, 207), (168, 175), (172, 172), (205, 249), (172, 238), (237, 234)]),
    "Martha Piper Fountain": ((3056, 5860), "circle", [
        (84, 200), (90, 160), (113, 122), (150, 94), (188, 81), (225, 83),
        (269, 102), (298, 132), (317, 180), (318, 215), (308, 254),
        (291, 281), (113, 280), (94, 253)]),
}


def centroid(vertices):
    p = np.asarray(vertices, dtype=float)
    q = np.roll(p, -1, axis=0)
    areas = p[:, 0] * q[:, 1] - p[:, 1] * q[:, 0]
    return areas @ (p + q) / (3 * areas.sum())


def circle(vertices):
    points = np.asarray(vertices, dtype=float)
    lhs = np.column_stack((2 * points, np.ones(len(points))))
    rhs = np.square(points).sum(axis=1)
    return np.linalg.lstsq(lhs, rhs, rcond=None)[0][:2]


def main():
    with Image.open(PHOTO) as raster:
        if raster.size != (4096, 6144) or hashlib.sha256(raster.convert("RGB").tobytes()).hexdigest() != PIXEL_HASH:
            raise ValueError("Raster pixels changed. Review the digitized controls before reusing them.")
    geo = json.loads(PHOTO.with_suffix(".json").read_text(encoding="utf8"))
    if geo["gameBoundsXZ"] != [-848, -930, -540.8, -469.2]:
        raise ValueError("Unexpected image extent")
    data = json.loads((ROOT / "data/campus.json").read_text(encoding="utf8"))
    points = {p["n"]: np.array([p["x"], p["z"]]) for p in data["pois"] if p.get("n") in OBSERVATIONS}
    # The game draws Echo Chamber at a manually corrected offset and uses
    # the polygon around the Buck fountain in preference to its POI.
    points["UBC Echo Chamber"] += [-1.2, -1.6]
    buck = next(a["p"] for a in data["areas"] if a.get("n") == "Frank E. Buck" and a["t"] == "water")
    points["Frank E. Buck"] = centroid(np.asarray(buck).reshape(-1, 2))
    errors = []
    for name, (window, kind, vertices) in OBSERVATIONS.items():
        local = (circle if kind == "circle" else centroid)(vertices)
        pixel = local + window + 0.5
        obs = pixel * geo["metresPerPixelXZ"] + geo["gameBoundsXZ"][:2]
        delta = obs - points[name]
        errors.append(delta)
        print(f"{name} | {obs[0]:.2f}, {obs[1]:.2f} | {points[name][0]:.2f}, {points[name][1]:.2f} | "
              f"{delta[0]:+.2f}, {delta[1]:+.2f} | {np.linalg.norm(delta):.2f}")
    lengths = np.linalg.norm(errors, axis=1)
    print(f"Planar RMSE {math.sqrt(np.mean(lengths ** 2)):.2f} m, median {np.median(lengths):.2f} m, "
          f"max {max(lengths):.2f} m. Average photo minus game x,z {np.mean(errors, axis=0).round(2)} m.")


if __name__ == "__main__":
    main()
