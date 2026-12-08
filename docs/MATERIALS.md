# Materials

The campus material library: shared wall skins (tiling textures), materials that pair a skin with a window rhythm and a colour, and per-building picks from photos. Everything here costs no extra draw calls: buildings carry their skin in the facade flag, and other builders share one cached material per library id and option set.

## Pieces

- `buildings/materialdata.js` (pure registry):
  - `SKINS`: the texture-array layers in order, each with the metres one repeat covers (`tile`) and the sRGB colour the layer is normalised to (`ref`).
  - `MATERIALS`: id to `{ skin, style, color }`. `style` is the facade style that draws the windows: punched `standard`, ribbon `modern`, curtain `glass`, `gothic`, `timber`.
  - `FACADES`: per-building picks, first match wins, by OSM name (`re`) or id (`id`), with optional `color` and `windows` (a `WINDOWS` key).
  - `MATERIAL_TAGS`: OSM `building:material` values to materials.
  - `STYLE_DEFAULTS`: the weighted draw for buildings nothing names, seeded by the building id.
- `render/skins.js`: the skin shaders, baked once at boot (from `bakeTextures`) into one `WebGLArrayRenderTarget` of 512 px layers with mipmaps, about 21 MB of GPU memory for 15 layers. `SKIN` holds the shared uniforms and `SKIN_GLSL` declares `skinSample( skin, metres )`, which returns the albedo multiplier (1 = the ref colour's look) and a height for bump. After baking, each layer's mean brightness is read back from its smallest mip and normalised (`uSkinGain`), so a skin never darkens or lightens the wall colour it's given.
- `buildings/materials.js`: `materialFor(b, base, wall)` picks a building's material; `skinFlag(skin)` packs a skin into a facade flag; `libraryMaterial(id, { vertexColors, roughness, color, far })` is a shared paint material wearing a library material for any other geometry; `skinnedMaterial()` takes the skin per vertex from an `aSkin` attribute, for merged meshes that mix skins in one draw.

## Skins

| id | Pattern | Tile |
| --- | --- | --- |
| brick-red, brick-buff | running bond, modular courses, fired tone, flashed bricks, recessed joints | 2.4 m |
| concrete-board | board-formed: 150 mm boards with grain, butt joints, 600 mm tie holes, lift lines, bug holes | 4.8 m |
| concrete-precast | 2.4 x 1.6 m panels, caulked joints, exposed aggregate, per-panel tone | 4.8 m |
| stucco | smooth render, trowel blotch, hairline cracks | 4 m |
| stone | coursed ashlar, 450 mm courses, granite speckle | 3.6 m |
| terracotta | 1.2 m x 300 mm rainscreen tiles, open joints | 3.6 m |
| metal-panel | 1.6 x 0.8 m cassettes, dark reveals, oil-canning | 4.8 m |
| metal-seam | standing seam zinc, 450 mm seams | 3.6 m |
| wood | 120 mm vertical cedar boards, knots, butt joints | 2.4 m |
| fibre-cement | 1.2 x 2.4 m panels, reveals, exposed fasteners | 4.8 m |
| pavers | 300 x 150 mm concrete unit pavers, running bond, three greys | 3.6 m |
| roof-gravel | ballast of rounded 40 mm river stones | 3.6 m |
| roof-membrane | single-ply sheets 2 m wide, welded lap seams, ponding stains | 6 m |
| roof-green | sedum mats in greens, olive and russet, tray edges | 4 m |

Glass curtain walls stay on the `glass` facade style and its curtain texture (`render/bake.js`).

## Using it

**A campus building from OSM.** Nothing to do: `addBuildings` calls `materialFor`, which looks in `FACADES`, then the OSM `building:material` tag, then the style default. To fix a building's look, add a `FACADES` row with the photo source in the comment above its group:

```js
{ re: /^Henry Angus Building$/, mat: 'concrete-precast', color: '#b6b3ab' },
{ id: 4703, mat: 'fibre-cement', windows: 'punched' },
```

`color` is the sunlit wall colour from photos; the skin is tinted by `color / ref`, so stay near the material's own colour family. `windows` changes the window rhythm without changing the skin. OSM `building:colour` still wins over both.

**A builder with its own facade geometry** (walls written with `facadeWalls` and `WALL_ATTRS`): add `skinFlag(SKIN['brick-red'])` to the `flag` of its facade spec `F`. The windows, glow and weathering keep working on top.

**Any other mesh** (landmarks, kiosks, low walls, plinths, interiors):

```js
import { libraryMaterial } from '../buildings/materials.js';
const mat = libraryMaterial('concrete-board');
```

The landmark builders in `src/landmarks/` use it for their concrete, stone, pavers, wood and cladding. `color` tints the skin away from the material's own colour, and `far: true` fades the mesh with the far render distance like other landmarks. The skin is box-projected in world metres, so geometry needs no UVs. Calls with the same id and options return the same material, so merged or instanced meshes share a draw. With `{ vertexColors: true }` the colour comes from the vertices: a vertex coloured with the material's `color` shows the skin as designed, other colours tint it. Don't dispose a library material.

**A new skin.** Add a `SKINS` row and a `MATERIALS` row in `materialdata.js` and a shader body under the same id in `render/skins.js` (`BODIES`). Bodies get `vUv`, `uTile` (metres) and the periodic noise helpers, and end with `outSkin( srgbColour, height )`. Keep every pattern periodic over `tile` so the layer tiles. Each layer adds about 1.4 MB of GPU memory.

## Generated textures

A texture that replaces modelled detail is a committed image file, never something the game asks an API for.

- `tools/texgen/manifest.json` holds the shared style prompt and each texture's prompt and seed. `GEMINI_API_KEY=… node tools/gen-textures.mjs [id]` calls Google's image model and writes `tools/texgen/raw/<id>` and `tools/texgen/lock.json` (model, request hash, the image's sha256). The model does not repeat an image for the same seed, so the raw file is the source of truth: an entry whose lock matches is skipped, and `--force` re-rolls it.
- `node tools/bake-gen-textures.mjs` turns the raw images into the shipped files under `assets/gen/`, offline; `--check` compares them with a fresh bake. It fails if a raw image doesn't match the lock.
- Look at every new raw image before committing it: no lettering, logos, crests, brand lookalikes or people (the style prompt forbids them, but that is a prompt, not a check).
- Interior props: a prop part made with `books` (`interiors/interior-props.js`) keeps uvs, and a prop kind with uvs draws with the textured prop material (`Interiors.mats.propTex`) over the one prop texture, `assets/gen/spines-1024.webp` (`spines-512.webp` on Low): book spines over a white band that the prop's plain faces sample, so the prop stays one instanced draw. `Interiors.loadTextures` fetches, decodes and uploads it in the boot chain, and the material is in `interiors.materials`, so its one program compiles in the warm-up. A new textured part needs room in that texture, not a second one: each new map on another material kind is another program.

## Roofs

Flat campus roofs wear a roof skin: ballast gravel, single-ply membrane with lap seams, sedum green roof, or standing-seam metal (`ROOFS` in `materialdata.js`). A `FACADES` row picks one with `roof`; otherwise `ROOF_DEFAULTS` draws one per facade style from the building id. The roof fill goes into the building trim mesh, a `skinnedMaterial()`: its `aSkin` vertex attribute names a skin per vertex (0 = plain), so trim, plinths and roofs share one draw. Set `acc.ex = [SKIN[id]]` on a trim `Acc` around the faces that should wear a skin, then reset it to `undefined`. Pitched roofs keep the shingle material, and OSM `roof:colour` still wins.

## Ground

Paths and roads draw their OSM `surface` tag (`PATH_SURFACES` in `materialdata.js`): `paving_stones` gets the `pavers` skin (Main Mall's 300 x 150 mm grey concrete pavers), `wood` gets boardwalk boards (the `wood` skin), `stone` and `stepping_stones` get granite (the `stone` skin), setts get the plaza setts, and gravel, compacted and dirt surfaces get the paving texture's gravel and dirt channels. Each ground surface is a keyed vertex colour in `GROUND_KEYS`, which the ground shader in `render/paint.js` (`uSurfCol`) recognises; the skin-backed keys are listed in `GROUND_SKINS` and sample the same skin array as the walls, world-projected. To give a new path surface a look, map it in `PATH_SURFACES`; to add a skin-backed ground, add a key to both `GROUND_KEYS` and `GROUND_SKINS`.

## Looks

Skins draw in the Grounded look (`PAINT.uTexOn`); Ink and Clean stylized keep flat colours and the facade's procedural patterns.
