"""No network, no real model and no writes to the game's data directory."""

import json
from pathlib import Path
import tempfile
import unittest

import numpy as np
import shapely as shp
import trimesh

from overrides import ASSET, ROOT, convert, key, load, polygon


class ModelTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "sample.glb"
        self.rows = json.loads(ASSET.read_bytes())
        buildings = json.loads((ROOT / "data/campus.json").read_bytes())["buildings"]
        self.b = next(b for b in buildings if key(b) == "9822@-246.9,-559.1")
        self.config = dict(pivot=[0, 0, 0], anchor=[-200, -560], yawDeg=90, scale=2)
        # Synthetic prism on the game's non-convex Shrum footprint. Invert the specified
        # yaw and scale so a wrong axis, sign, or origin breaks the footprint check.
        ring = list(polygon(self.b).exterior.coords)[:-1]
        n = len(ring)
        vs = [[-(z+560)/2, y, (x+200)/2] for y in [0, 16] for x, z in ring]
        fs = []
        for i in range(n):
            j = (i + 1) % n
            fs.extend([[i, j, j+n], [i, j+n, i+n]])
        for tri in shp.constrained_delaunay_triangles(polygon(self.b)).geoms:
            fs.append([n + ring.index(pt) for pt in list(tri.exterior.coords)[:3]])
        mesh = trimesh.Trimesh(vs, fs, process=False)
        mesh.visual.vertex_colors = np.array([255, 0, 0, 255], dtype=np.uint8)
        self.scene = trimesh.Scene(mesh)
        self.path.write_bytes(self.scene.export(file_type="glb"))

    def test_glb_and_gltf(self):
        result = convert(self.path, self.config, self.b, self.rows)
        self.assertEqual(len(result["faces"]), 37)
        self.assertEqual({f[3] for f in result["faces"]}, {"#ff0000"})
        other = self.path.with_suffix(".gltf")
        other.write_bytes(trimesh.exchange.gltf.export_gltf(self.scene, embed_buffers=True)["model.gltf"])
        self.assertEqual(convert(other, self.config, self.b, self.rows), result)

    def test_reject_errors(self):
        for change in [dict(anchor=[-180, -560]), dict(pivot=[0, 1, 0]), dict(scale=2.5),
                       dict(yawDeg=-90), dict(scale=-1)]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                convert(self.path, self.config | change, self.b, self.rows)
        for change in [dict(applyHeight=False), dict(gameName="Cecil Green Park House")]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                convert(self.path, self.config, self.b, {"9822": self.rows["9822"] | change})

    def test_reject_sidecar(self):
        other = self.path.with_suffix(".gltf")
        other.write_bytes(trimesh.exchange.gltf.export_gltf(self.scene)["model.gltf"])
        with self.assertRaisesRegex(ValueError, "Embed"):
            load(other)


if __name__ == "__main__":
    unittest.main()
