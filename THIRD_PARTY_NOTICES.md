# Third-party notices

## Vancouver campus survey

Contains information licensed under the [Open Government Licence – Vancouver](https://opendata.vancouver.ca/pages/licence/). The [City of Vancouver 2022 orthophotos](https://opendata.vancouver.ca/explore/assets/orthophoto-imagery-2022/) were reprojected, cropped, masked, colour adjusted and resampled for ground and roof surfaces.

Contains information licensed under the [Open Government Licence – Metro Vancouver](https://open-data-portal-metrovancouver.hub.arcgis.com/pages/Open%20Government%20Licence). [Metro Vancouver, Vancouver Area Classified LiDAR 2022](https://www.arcgis.com/home/item.html?id=ebadc167ec38483ab6407f55b90b3415) was clipped, filtered and gridded for relative grade, vegetation and surface confidence. Tree estimates use the 2021 segmented crowns from Wang (below), filtered and matched with the inventory and LiDAR.

Roof sections are adapted from [Wang, Nan (2025), *Historically Changed 3D University of British Columbia (UBC) Buildings and Landscapes*, Borealis V1](https://doi.org/10.5683/SP3/QBKO8S) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The 2021 geometry was reprojected, sampled, clipped to game footprints and simplified. Building heights and tree attributes use [UBCGeodata Vancouver Locations and Landscape](https://github.com/UBCGeodata/ubc-geospatial-opendata), [PDDL 1.0](https://opendatacommons.org/licenses/pddl/1-0/). Footprints include © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL. See [provenance and processing notes](docs/sources.md).

## Shader sources

The Look presets (Settings → Look), wind, water and beach shading adapt small pieces of [glsl-studies](https://github.com/gokayfem/glsl-studies) by Gökay Aydoğan. Nothing from it runs as a per-pixel ray-marcher here: the masonry and glazing patterns are baked once into tiling textures at load (`src/render/bake.js`, and the wall skins of the material library in `src/render/skins.js`), and the wind, water and sand terms live in `src/render/wind.js` and `src/render/water.js`. Each adapted file carries a comment naming its source.

## Adapted glsl-studies shaders

| Used for | Source study | Credits |
|---|---|---|
| Brick wall skins, clay and mortar finish (Grounded, `skins.js`) | construction/08 Flemish brick bond | [credit.md](https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-construction-lib-08-flemish-brick-bond) |
| Plaza cobblestone texture (Grounded) | construction/14 cobblestones | [credit.md](https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-construction-lib-14-cobblestones) |
| Glass curtain-wall texture (Grounded) | construction/15 glass curtain wall | [credit.md](https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-construction-lib-15-glass-curtain-wall) |
| Wind on trees, impostors, grass, shrubs and flags | common/wind.glsl | [credit.md](https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-common-wind) |
| Rain rings on ponds and fountains | liquids/14 rain rings on a pond | [credit.md](https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-liquids-lib-14-rain-rings-on-a-pond) |
| Ocean swell and chop | liquids/12 deep water swell | [credit.md](https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-liquids-lib-12-deep-water-swell) |
| Shoreline foam lace (baked) | foams/02 breaking sea foam lace web | [source](https://github.com/gokayfem/glsl-studies/blob/main/foams/lib/02_breaking_sea_foam_lace_web.glsl) |
| Wet-to-dry sand fringe and swash | granular/02 wet-to-dry sand capillary fringe | [source](https://github.com/gokayfem/glsl-studies/blob/main/granular/lib/02_wet_to_dry_sand_capillary_fringe.glsl) |

The references each study cites (Brick Industry Association, CED Stone, Kawneer, Curtis et al. "Computer-Generated Watercolor", DANIEL SMITH, Jackson's Art and others) are listed in the linked credit entries and keep their own terms.

## glsl-studies license

```text
MIT License

Copyright (c) 2026 Gökay Aydoğan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## David Hoskins — Hash without Sine

The baked look textures, the rain rings and the water bakes use a variant of this hash. [Original shader](https://www.shadertoy.com/view/4djSRW)

```text
Copyright (c)2014 David Hoskins.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Inigo Quilez — Voronoi edges

The shoreline foam-lace bake uses Quilez's nearest-cell and bisector Voronoi search. [Original shader](https://www.shadertoy.com/view/ldl3W8)

```text
MIT License
Copyright(c) 2013 Inigo Quilez

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files(the Software), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is furnished
to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS
OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR
IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## Caveat font

The notebook's handwriting uses [Caveat](https://github.com/googlefonts/caveat) (Latin subset, weights 500 to 700), self-hosted as `vendor/fonts/caveat-latin.woff2`. Copyright 2014 The Caveat Project Authors. It is licensed under the SIL Open Font License, Version 1.1; the full licence is in `vendor/fonts/OFL.txt`.

## Barlow fonts

The UI uses [Barlow and Barlow Condensed](https://github.com/jpt/barlow) (Latin and Latin Extended subsets; Barlow 500 to 700, Barlow Condensed 600 to 800), self-hosted as `vendor/fonts/barlow-*.woff2`. Copyright 2017 The Barlow Project Authors. It is licensed under the SIL Open Font License, Version 1.1; the full licence is in `vendor/fonts/OFL.txt`.

## Canopy height data

The real tree and shrub positions in `data/campus.json` (`veg`) are derived from Meta and the World Resources Institute's [High Resolution Canopy Height Maps](https://sustainability.atmeta.com/blog/2024/04/22/using-artificial-intelligence-to-map-the-earths-forests/) (Tolan et al. 2024, "Very high resolution canopy height maps from RGB imagery using self-supervised vision transformer and convolutional decoder trained on aerial lidar", Remote Sensing of Environment), distributed at `s3://dataforgood-fb-data/forests/v1/` under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Hedges and tree rows come from OpenStreetMap (© OpenStreetMap contributors, ODbL) like the rest of the map data.

## Lucide icons

The UI icon set in `src/ui/kit/icons.js` is taken from [Lucide](https://lucide.dev) (lucide-static 1.87.0).

```text
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## meshoptimizer

Baked world chunks (`src/world/chunkcodec.js`) are compressed with [meshoptimizer](https://github.com/zeux/meshoptimizer)'s lossless vertex and index codecs by Arseny Kapoulkine. `src/core/meshopt_decoder.js` is its decoder, unmodified, under the MIT License in `vendor/MESHOPT-LICENSE`; the deploy build encodes with the `meshoptimizer` npm package.
