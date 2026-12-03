"""The power layer of build_campus_data.py: overhead power lines and substations as `power` in campus.json.

- power(elements, project, inside, polygons, encode): {"l": [{"k", "p"}], "s": [{"p", "h"?}], "n": [x, z, ...]}. k is 0 for
  power=line (towers) and 1 for power=minor_line (poles); p the support positions in world metres. s are substation
  outlines, n substations mapped as nodes. Underground lines and cables are skipped.
"""


def power(elements, project, inside, polygons, encode):
    lines, subs, nodes = [], [], []
    for el in elements:
        tags = el.get("tags", {})
        kind = tags.get("power")
        if kind in ("line", "minor_line") and el["type"] == "way":
            if tags.get("location") == "underground" or tags.get("layer", "0").startswith("-"):
                continue
            pts = [project(g["lat"], g["lon"]) for g in el.get("geometry", [])]
            keep = [i for i, (x, z) in enumerate(pts) if inside(x, z)]
            if not keep:
                continue
            pts = pts[max(0, keep[0] - 1):keep[-1] + 2]
            if len(pts) >= 2:
                lines.append({"k": 0 if kind == "line" else 1, "p": [round(v, 1) for x, z in pts for v in (x, z)]})
        elif kind == "substation":
            if el["type"] == "node":
                x, z = project(el["lat"], el["lon"])
                if inside(x, z):
                    nodes.extend([round(x, 1), round(z, 1)])
                continue
            for poly in polygons(el):
                c = poly.representative_point()
                enc = encode(poly, 0.3)
                if enc and inside(c.x, c.y):
                    subs.append(enc)
    return {"l": lines, "s": subs, "n": nodes}
