# Custom landmark models

The optional offline converter takes local, static GLB or self-contained glTF 2 files and generates a near-view mesh for each explicitly matched building. The original game polygon and surveyed height provide the collision envelope and distant shell. No third-party model is included. Only use models you can adapt and distribute, and record credit and terms alongside your source files.

## Prepare a model

1. Choose a row with `applyHeight: true` in [the survey lookup](../data/building-survey.json). Exclude parking, custom interiors and protected landmarks. The model key is `gameId@firstX,firstZ`, using the first two values of the row's `anchor`. A single game ID can refer to unrelated buildings.
2. Export a Y-up triangle mesh with outward-facing normals and flat opaque colours. Apply node transforms as needed in your modelling software. The converter bakes the scene hierarchy and instances. It accepts a material base colour or vertex colours per primitive, and averages vertex colours per face. It discards lighting and surface parameters. Use an uncompressed embedded export without textures, skins, morphs, animations, required extensions or external buffers. Limits are 8 MB per input and 12,000 triangles per model after instancing.
3. Create a local JSON file such as `models.json`. Include every desired model in this file. Each run replaces the generated lookup after validating the entire selection. Resolve model paths relative to the JSON file.

For example, a hypothetical Shrum model with the first footprint vertex at its local origin, expressed in metres and already aligned to game axes, would use this entry.

```json
{
  "9822@-246.9,-559.1": {
    "model": "shrum.glb",
    "pivot": [0, 0, 0],
    "anchor": [-246.9, -559.1],
    "scale": 1,
    "yawDeg": 0
  }
}
```

The key selects the building. The transform's `anchor` independently locates the model's pivot on the ground. The converter subtracts `pivot` in model XYZ after node transforms, multiplies by `scale` in metres per model unit, rotates about +Y with Three.js conventions, then adds `[anchorX, 0, anchorZ]`. A positive 90° yaw maps +X to −Z. Game axes are east, up and south. Vertices retain local Y relative to the terrain base supplied by the runtime. Avoid adding absolute geodetic elevation.

## Convert and test

```sh
python -m pip install -r pipeline/requirements.txt
python -B pipeline/overrides_test.py
python -B pipeline/overrides.py /path/to/models.json
node tools/bake-world.mjs
node tools/world-check.mjs
```

Use `--output /path/to/test.json` for a dry run outside the game's data directory. The default output is `data/landmark-overrides.json`. Each keyed value stores `vertices` as [world X, relative Y, world Z] and `faces` as [i, j, k, sRGB hex]. The ordinary tile bake embeds the near mesh for accepted records, superseding the roof tiers for that building. To disable all overrides, move the generated file outside `data/` and rebake. Rebuild any cached geometry chunks with `node tools/bake-chunks.mjs` before publishing.

## Alignment checks and limitations

The converter requires a base within 0.2 m of zero and a maximum roof height within 0.5 m of the survey. After rounding to millimetres, it rejects degenerate faces and non-finite vertices. The union of projected triangle areas must overlap the original footprint with IoU ≥ 0.90 and fit within a 1.5 m buffer. At least 90% of the collision boundary must be within 1 m of a model edge at ground level (±0.3 m). These tests help catch reversed axes, incorrect units, offsets and floating geometry. They cannot guarantee exact doorway, overhang or roof collision. Use closed external shells without accessible recesses, and inspect the result in game before release.

The offline tests build a temporary synthetic prism matching the non-convex Shrum outline. They exercise embedded GLB and glTF inputs, a rotated and scaled transform, invalid offsets and heights, stale identity, protected records and an external buffer rejection. No synthetic model is installed in the simulator.
