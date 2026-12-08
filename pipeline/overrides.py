"""Bake static, self-contained glTF 2 models into the game's near building meshes."""

import argparse
import io
import json
from pathlib import Path
import struct

import numpy as np
import shapely as shp
import trimesh

from buildings import ASSET, ROOT, polygon

OUTPUT = ROOT / "data/landmark-overrides.json"


def key(b):
    return f"{b['id']}@{b['p'][0]:g},{b['p'][1]:g}"


def load(path):
    kind = path.suffix.lower()[1:]
    if kind not in ("gltf", "glb") or path.stat().st_size > 8_000_000:
        raise ValueError("Expected a self-contained GLB or glTF up to 8 MB")
    raw = path.read_bytes()
    if kind == "glb":
        magic, version, length, n, chunk = struct.unpack_from("<4sIII4s", raw)
        if (magic, version, length, chunk) != (b"glTF", 2, len(raw), b"JSON"):
            raise ValueError("Invalid GLB header")
        doc = json.loads(raw[20:20+n])
    else:
        doc = json.loads(raw)
    if doc["asset"]["version"] != "2.0" or any(doc.get(k) for k in
            ("animations", "skins", "images", "textures", "extensionsRequired")):
        raise ValueError("Export static uncompressed glTF 2 with opaque colours only")
    if any("uri" in b and not b["uri"].startswith("data:") for b in doc["buffers"]):
        raise ValueError("Embed all buffers. No sidecar files or remote URLs")
    if any(m.get("alphaMode", "OPAQUE") != "OPAQUE" for m in doc.get("materials", [])):
        raise ValueError("Transparent materials cannot be baked into opaque triangles")
    for mesh in doc["meshes"]:
        for p in mesh["primitives"]:
            if p.get("mode", 4) != 4 or "targets" in p or "extensions" in p:
                raise ValueError("Expected plain triangle primitives")
            if "COLOR_0" in p["attributes"] and "material" in p:
                raise ValueError("Use either vertex colours or a material on each primitive")
    scene = trimesh.load_scene(io.BytesIO(raw), file_type=kind, process=False, allow_remote=False)
    if not scene.geometry or sum(len(scene.geometry[scene.graph[n][1]].faces)
                                 for n in scene.graph.nodes_geometry) > 12000:
        raise ValueError("Model must contain at most 12,000 triangles after instancing")
    return scene.dump()


def colours(mesh):
    visual = mesh.visual
    if visual.kind == "texture":
        colour = visual.material.baseColorFactor
        rgb = np.broadcast_to([255] * 3 if colour is None else colour[:3], (len(mesh.faces), 3))
    elif visual.defined:
        rgb = visual.face_colors[:, :3]
    else:
        rgb = np.full((len(mesh.faces), 3), 255)
    # glTF baseColorFactor and COLOR_0 are linear. Three.Color('#...') expects sRGB.
    c = rgb.astype(float) / 255
    srgb = np.where(c <= 0.0031308, 12.92 * c, 1.055 * c ** (1 / 2.4) - 0.055)
    return ["#" + bytes(row).hex() for row in np.rint(srgb * 255).astype("uint8")]


def check_fit(vertices, faces, envelope, height):
    if not np.isfinite(vertices).all() or not len(faces):
        raise ValueError("Missing faces or non-finite coordinates")
    y = vertices[:, 1]
    if abs(y.min()) > 0.2 or abs(y.max() - height) > 0.5:
        raise ValueError(f"Expected base 0 and top {height:g} m, got {y.min():g} and {y.max():g}")
    triangles = vertices[faces]
    normals = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    if np.any(np.linalg.norm(normals, axis=1) < 1e-7):
        raise ValueError("Degenerate triangle after millimetre rounding")
    plan = triangles[:, :, [0, 2]]
    footprint = shp.union_all(shp.polygons(plan[np.abs(normals[:, 1]) > 1e-7]))
    iou = footprint.intersection(envelope).area / footprint.union(envelope).area
    if iou < 0.90 or not envelope.buffer(1.5).covers(footprint):
        raise ValueError(f"Model footprint exceeds collision tolerance (IoU {iou:.3f})")
    # Verify contact with ground around the exterior and courtyards, even for open-bottom GLBs.
    edges = np.concatenate([triangles[:, [i, (i+1) % 3]] for i in range(3)])
    ground = edges[np.max(np.abs(edges[:, :, 1]), axis=1) <= 0.3]
    contact = shp.union_all(shp.linestrings(ground[:, :, [0, 2]]))
    if envelope.boundary.difference(contact.buffer(1.0)).length > envelope.length * 0.1:
        raise ValueError("Insufficient ground contact along the collision boundary")


def convert(path, spec, b, survey):
    row = survey.get(str(b["id"]))
    if not row or not row["applyHeight"] or b.get("a") == "parking" or row["gameName"] != b.get("n", "") or (
            row["anchor"] != [*b["p"][:2], len(b["p"])]):
        raise ValueError(f"Protected, stale or unmatched building {key(b)}")
    x, z = spec["anchor"]
    px, py, pz = spec["pivot"]
    scale = float(spec["scale"])
    angle = np.radians(float(spec["yawDeg"]))
    if not np.isfinite([x, z, px, py, pz, scale, angle]).all() or scale <= 0:
        raise ValueError("Expected a finite transform with positive scale")
    c, s = np.cos(angle), np.sin(angle)
    # Row-vector equivalent of THREE.Matrix4.makeRotationY.
    rot = np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])
    vertices, faces = [], []
    for mesh in load(path):
        xyz = ((mesh.vertices - [px, py, pz]) * scale) @ rot + [x, 0, z]
        offset = len(vertices)
        vertices.extend(xyz.round(3).tolist())
        faces.extend([*indices, colour] for indices, colour in
                     zip((mesh.faces + offset).tolist(), colours(mesh), strict=True))
    check_fit(np.asarray(vertices), np.asarray([f[:3] for f in faces], dtype=int), polygon(b), row["height"])
    return {"vertices": vertices, "faces": faces}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("config", type=Path, help="JSON map of game building keys to local model transforms")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    specs = json.loads(args.config.read_bytes())
    if not isinstance(specs, dict) or not specs:
        parser.error("Provide at least one building in the override map")
    survey = json.loads(ASSET.read_bytes())
    game = {key(b): b for b in json.loads((ROOT / "data/campus.json").read_bytes())["buildings"]}
    models = {}
    for k, spec in specs.items():
        if k not in game:
            parser.error(f"Unknown game key {k}")
        models[k] = convert(args.config.parent / spec["model"], spec, game[k], survey)
    data = json.dumps(models, separators=(",", ":"), allow_nan=False) + "\n"
    args.output.write_text(data, encoding="utf8", newline="\n")
    print(f"Validated {len(models)} overrides ({len(data)} bytes) -> {args.output}")


if __name__ == "__main__":
    main()
