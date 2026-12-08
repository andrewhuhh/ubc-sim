# Main Mall library façades

## Photograph credits

Both reference photographs are available under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).

- IKB, [Xicotencatl, 14 September 2013](https://commons.wikimedia.org/wiki/File:Irving_K_Barber_Learning_Centre_UBC.jpg)
- Koerner Library, [Leoboudv, 7 May 2009](https://commons.wikimedia.org/wiki/File:Koerner_library_%28UBC-2009%29.jpg)

The photos serve as architectural references and comparison views. No photographic pixels are part of the in-game materials. The sky, vegetation, viewpoint, lighting and campus furnishings can differ substantially between the photos and the simulator.

## Irving K. Barber Learning Centre

The [UBC Library history](https://ikblc.ubc.ca/spaces/building-history-and-highlights/) identifies the surviving stone core and subsequent expansion. In addition to Xicotencatl's entrance view, two wider 2008 photographs help distinguish the reading rooms from the newer glass bays and establish the relationship to Ladner Clock Tower. See [Skyezx's December view](https://commons.wikimedia.org/wiki/File:Ikblearningcentre.jpg) and [Leoboudv's September view](https://commons.wikimedia.org/wiki/File:Irving_K._Barber_Bldg_at_UBC.jpg), both CC BY-SA 3.0. The wider photographs are linked for reference only.

[The IKB model](../src/landmarks/ikb.js) adds the projecting reading-room bays with six vertical lights, a divided pointed window and two narrower window groups above the entrance, rough stone and pale surrounds, the shallow arcade, lamps and a timber-coloured door. The gable coping now follows the slope of its stone backing. The crest and leadwork are simplified geometric details. The exact glazing artwork, sculpted figures, stone bond, interior window views and fine metalwork remain unresolved. The stair run and door trigger retain their existing dimensions. Each projecting bay has a matching solid up to its coping. The central entrance remains open for the existing door interaction.

A straight-on inspection position in the game's x,z metre grid is approximately (−657.64, −741.40), looking towards (−624.55, −760.07). Aim above the doorway to include the gable. A wider view from the mall can be obscured by foliage.

## Walter C. Koerner Library

The [library's architectural history](https://koerner.library.ubc.ca/koerner-library/about-walter-c-koerner-library/) identifies Architectura and Arthur Erickson. [Visa110nick's 29 November 2011 entrance photograph](https://commons.wikimedia.org/wiki/File:Koerner_library_facade.jpg), CC BY-SA 3.0, resolves the projecting steel connections, the ribbed glass canopy, the folded metal beside the central glazing and the narrow sign over the doors. This detail photograph is linked for reference only.

[The Koerner module](../src/landmarks/koerner.js) fits those elements to the existing stepped volumes. The lower part is built up from horizontal masonry courses and a narrow band of windows. The glass remains shader-based, with a generated name band. The roof profile, transparent central shell and existing entrance are retained. The real front screens form a taller continuous plane than the game's setbacks allow. The support spacing, joint placement and sign typography are inferred. There is no surveyed interior or verified glazing reflectance.

A straight-on inspection position is approximately (−734.42, −698.61), looking towards (−765.51, −682.55). Moving farther back includes the whole building at a narrow field of view.

## Cost and checks

Use `?relief=0` to compare the previous façade treatment with these additions at the same camera position. The survey and Main Mall options must also be on for the new geometry. Low and Medium omit the fine lead strips, stone joint marks, fittings, vents and selected canopy ribs. The additions use the landmark material batches and one small quality-scaled canvas for the Koerner name. No photograph is fetched while playing.

Isolated Chromium renders with the campus footprint and a simplified light rig gave these pre-culling geometry counts. They include the original wings and roof for IKB. The Koerner row counts just the new module, including the two-triangle sign. Treat the numbers as builder output, independent of in-game frame rate and tile visibility.

| Builder | Earlier geometry | Low | High |
| --- | ---: | ---: | ---: |
| IKB landmark geometry | 6,392 triangles | 7,044 | 7,320 |
| New Koerner details | 0 triangles | 1,956 | 3,380 |

Run `node pipeline/library_geometry.mjs` and `node pipeline/library_geometry.mjs --previous` after installing the repository dependencies to check the four graphics presets. The offline fixture checks triangle limits and finite normals and positions on the isolated meshes. It uses the current campus footprint with a fixed Koerner podium height of 7.6 m. The added detail creates no gameplay entities and does not change the network protocol. The shell, stair and entrance geometry still belong to the existing landmark and interior systems. The reference photos are too old to verify current signs or planting, and no metric façade error can be inferred from this comparison.
