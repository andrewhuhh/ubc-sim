# Third-party notices

The Look presets (Settings → Look), wind, water and beach shading adapt small pieces of [glsl-studies](https://github.com/gokayfem/glsl-studies) by Gökay Aydoğan. Nothing from it runs as a per-pixel ray-marcher here: the masonry and glazing patterns are baked once into tiling textures at load (`src/render/bake.js`), and the wind, water and sand terms live in `src/render/wind.js` and `src/render/water.js`. Each adapted file carries a comment naming its source.

## Adapted glsl-studies shaders

| Used for | Source study | Credits |
|---|---|---|
| Brick facade texture (Grounded) | construction/08 Flemish brick bond | [credit.md](https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-construction-lib-08-flemish-brick-bond) |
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
