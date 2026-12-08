"""Fit four lawn terraces from Main Mall orthophoto pixels and original LAS returns."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates
from scipy.optimize import least_squares
from scipy.signal import find_peaks
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1]
PHOTO = ROOT / "captures/ortho/mainmall75.png"
POINTS = ROOT / "captures/lidar/points.npz"
OUT = ROOT / "src/landmarks/mallstepsdata.js"
WINDOW = (1720, 2180, 2410, 2850)
# Approximate centreline picks on the image window, ordered from low to high.
# Constrain extraction to the stone courses, excluding the path, stepping stones and tree crowns.
GUIDES = [
    [(281,269), (312,269), (340,278), (363,292), (380,314)],
    [(290,238), (320,240), (355,250), (387,275)],
    [(391,175), (424,194), (449,214), (464,235)],
    [(427,127), (459,149), (492,181), (526,229)],
]


def fit_arc(picks, image, world, las, step):
    picks = np.asarray(picks)
    design = np.column_stack((2*picks, np.ones(len(picks))))
    c = np.linalg.lstsq(design, np.square(picks).sum(1), rcond=None)[0][:2]
    r = np.linalg.norm(picks-c, axis=1).mean()
    v, u = np.where((image.min(2) > 150) & (image[:,:,0]-image[:,:,2] < 70))
    q = np.column_stack((u, v))
    keep = (cKDTree(picks).query(q)[0] < 23) & (abs(np.linalg.norm(q-c, axis=1)-r) < 12)
    q = q[keep]
    if len(q) < 300:
        raise ValueError("Insufficient bright pavement pixels")
    def residual(f):
        return np.linalg.norm(q-f[:2], axis=1)-f[2]
    fit = least_squares(residual, [*c, r], loss="soft_l1").x
    c, r = fit[:2], fit[2]
    # Locate the contiguous visible stones. Robust endpoints reject outlying bright pixels.
    angles = np.arctan2(q[:,1]-c[1], q[:,0]-c[0])
    a0, a1 = np.quantile(angles, [.01, .99])
    width = np.clip(np.diff(np.quantile(residual(fit), [.1, .9]))[0] * step / .8, .4, .72)
    length = (a1-a0)*r*step
    # Detect joints as local minima in brightness across the middle 30 cm of each arc.
    a = np.linspace(a0, a1, round(length / step)+1)
    d = r+np.arange(-2, 3)[:, None]
    light = map_coordinates(image.min(2), [c[1]+d*np.sin(a), c[0]+d*np.cos(a)], order=1).mean(0)
    dark = find_peaks(-light, prominence=18, distance=9)[0]
    joints = [a0, *a[dark[(dark >= 7) & (dark <= len(a)-8)]], a1]
    # Subdivide long uninterrupted spans for a close polygonal fit to the arc.
    cuts = [joints[0]]
    for left, right in zip(joints, joints[1:]):
        n = int(np.ceil((right-left)*r*step/1.12))
        cuts.extend(np.linspace(left, right, n+1)[1:])
    cx, cz = world+c*step
    x, y, z = las
    t = np.arctan2(z-cz, x-cx)
    delta = np.hypot(x-cx, z-cz)-r*step
    valid = (t > a0+.02) & (t < a1-.02)
    # Measure the local ground on each side using medians. Avoid the stone edge itself.
    def band(lo, hi):
        values = y[valid & (delta >= lo) & (delta < hi)]
        if len(values) < 15:
            raise ValueError("Sparse returns on lawn")
        return float(np.median(values)), len(values)
    y0, lower = band(-1, -.35)
    y1, upper = band(.55, 1.1)
    if not .25 < y1-y0 < .85 or not 6 < r*step < 24:
        raise ValueError("Terrace survey out of expected range")
    print(f"r={r*step:.3f}, width={width:.3f}, length={length:.2f}, lower={y0:.3f} ({lower}), "
          f"upper={y1:.3f} ({upper}), rise={y1-y0:.3f}, pixels={len(q)}, pieces={len(cuts)-1}")
    return dict(x=round(cx, 3), z=round(cz, 3), r=round(r*step, 3), width=round(width, 3),
                rise=round(y1-y0, 3), cuts=np.round(cuts, 6).tolist())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="compare the fitted values without writing")
    args = parser.parse_args()
    meta = json.loads(PHOTO.with_suffix(".json").read_bytes())
    with Image.open(PHOTO) as photo:
        if hashlib.sha256(photo.convert("RGB").tobytes()).hexdigest() != "110cbb25c3571e4ce137d1e93f824aeb10b393c53942e1b481fcb6b7316e80db":
            raise ValueError("Review image guides after changing orthophotos")
        image = np.asarray(photo.crop(WINDOW).convert("RGB"), dtype=float)
    step = meta["metresPerPixelXZ"][0]
    world = np.array(meta["gameBoundsXZ"][:2]) + (np.array(WINDOW[:2])+.5)*step
    with np.load(POINTS) as p:
        x,y,z = p["x"], p["y"], p["z"]
        mask = (x>-702) & (x<-675) & (z>-762) & (z<-738) & ~np.isin(p["classification"], [7,18])
        las = x[mask], y[mask], z[mask]
    rows = [fit_arc(g, image, world, las, step) for g in GUIDES]
    js = ("// Fitted by pipeline/relief_steps.py. City of Vancouver and Metro Vancouver, see docs/relief-steps.md.\n"
          "export const ARCS = [\n" + "".join("  "+json.dumps(row)+",\n" for row in rows) + "];\n")
    if args.check:
        if js != OUT.read_text(encoding="utf8"):
            raise ValueError("Stale terrace geometry")
    else:
        OUT.write_text(js, encoding="utf8", newline="\n")


if __name__ == "__main__":
    main()
