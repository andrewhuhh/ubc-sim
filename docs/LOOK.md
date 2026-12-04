# Look

One look across every system. New effects and materials read their numbers from `src/render/style.js` (`STYLE`), their noise from `src/render/noise.js`, and how much to draw from `QUALITY` (see ARCHITECTURE.md, Graphics quality). If an effect needs a new constant, add it to `STYLE` and to this page rather than to the builder.

## Principles

- **Consistency.** Every surface goes through `paintMaterial` (`render/paint.js`), so it shares the brush drift, sun banding, cloud shadows, snow, contact occlusion and variation. Don't light a builder's material by hand.
- **Depth.** Layers separate by light, not geometry: contact occlusion at every base, value falloff and slight saturation loss with distance, and haze that fades toward the horizon colour.
- **Organic variation.** Nothing reads as a flat tile: world-space noise at a broad and a fine scale nudges value, hue and roughness on every surface. Seed by world position, never by draw order or a counter.
- **Ambient life.** Motion is slow, wide and calm (seconds to minutes per cycle), driven by low-frequency noise or `drift`, on the GPU or in instanced buffers. It scales with `QUALITY` and is off on Low. Felt, not seen.

## Palette

Sky and light colours live in `STYLE.palette`; `sky.js` blends them every frame from the sun's elevation (`day` from -0.14 to 0.22 of elevation, `dusk` within ±0.2) and the eased weather.

| Time | Sky top | Horizon | Sun / moon | Hemisphere (sky / ground) |
| --- | --- | --- | --- | --- |
| Day | `#3a6a9c` | `#b4c3cd` | `#fff0dc` high, `#ff9d5c` low | `#c3d3e2` / `#59654a` |
| Dusk and dawn | blends | toward `#e8875a` (65%) | `#ff9d5c` | blends |
| Night | `#0b1430` | `#243352` | moon `#b4c6ec` | `#52668f` / `#2b3328` |
| Overcast | toward grey `#9aa3ab` (day) or `#1f2633` (night) | grey | dimmed | +25% sky |

The hemisphere is the sky and bounce light, tuned in one place, `STYLE.ambient`. Its sky colour takes half the live sky's hue at the palette's brightness. Its ground colour adds sunlight (or moonlight) bounced off the ground, and more of it under snow. At night the city's sky glow is added, and cloud strengthens it, so overcast and rainy nights read lighter. Its strength is scaled per time of day (`level`: day, dusk, night). Street lamps also bounce a share of their baked light (`lamp`) onto any face within `lampReach` metres of the ground. None of this adds a light.

Seasons tint plants and ground only (`render/foliage.js`); they don't change the sky palette. Materials stay mid-saturation: base albedo between about 0.15 and 0.75 in linear value, and no fully saturated primaries outside signage, flowers and paint splats.

## Contrast and post

The default look is Grounded (`looks.js`): ACES tone mapping, contrast 0.12, saturation 1.0, vignette 0.22, bloom 0.35 above a 0.85 threshold, so only lamps, lit windows and the sun's glints bloom. Ink and Clean stylized are alternate looks with stronger contrast and bloom; effects must look right in all three. Keep shadows lifted (hemisphere intensity stays around 0.85 or more in Grounded) so night reads blue, not black.

## Fog and haze

`STYLE.fog` gives linear fog start and end per weather (clear 220 to 1900 m, fog 15 to 240 m), blended in log space and coloured with the horizon. On top of it, every paint surface gets (`render/atmosphere.js`, `STYLE.atmosphere`):

- Aerial perspective: `1 - exp(-d / 900 m)` (shorter when overcast) pulls colour up to 45% toward the air and takes up to 30% of its saturation. The air is the horizon colour plus a warm sun-side glow (`pow(cos, 8)` around the sun), strongest at golden hour.
- Low mist: below 8 m (90 m in fog), thinning over 6 m above that, over a 180 m distance scale; 0.45 at dawn, 0.15 at night, 0.55 in fog, 0.12 in rain, capped at 0.6.
- At night the air only lifts colour, never darkens it, so lamps and windows keep their punch.

Shafts (`QUALITY.atmosphere` 2 and up) are a 16-tap screen-space march toward the sun through sky pixels, only at golden hour. Night bloom is the look's bloom times up to 1.5.

## Grading

`STYLE.grade` holds a gain and saturation per time of day (day, golden, night) and season, blended by the sun and the season clock and normalised to keep luminance, so grading shifts hue and never darkens. Golden is warm (+6% red, -10% blue, saturation 1.08), night cool (saturation 0.88), summer and fall warm, winter cool and a little desaturated, spring a touch greener.

## Contact occlusion

`STYLE.ao`: strength 0.85, 1 and 1.1 for `QUALITY.ao` 1 to 3 (0 is off). Ground contact weight 1.15, inner corners 0.4, undersides 0.45, darkest 0.8; it darkens sky light fully and direct light by 55%, so bases read in sun too. The screen-space pass in the post-process adds on top from `QUALITY.ao` 2. See `render/occlusion.js` and `world/contact.js`.

## Noise scales

`noise.js` has `lookHash`, `lookNoise`, `lookFbm` and `lookDrift` in GLSL (`NOISE_GLSL`) and `hash`, `noise`, `fbm` and `drift` in JS, the same functions on both sides.

| Use | Scale | Swing |
| --- | --- | --- |
| Surface variation, broad | 23 m per cycle | ±6% value, ±2.5% warm/cool |
| Surface variation, fine | 4.7 m per cycle | ±3% value, up to ±0.08 roughness at mid roughness, none at fully rough or glossy |
| Brush drift (`uBrushTex`) | about 8 m | painterly dabs |
| Cloud shadows | about 1 km, drifting with the wind | up to 62% of sun |

Variation is off on Low (`QUALITY.level` 0).

## Ambient life

Motion stays calm, wide and GPU-side, and scales with `QUALITY.ambient` (0 off on Low). `render/motes.js` is one Points draw of seeds wrapped into a box around the camera: dust that brightens toward the sun (strongest at golden hour, gone at night and in rain or snow) and, in autumn, falling leaves. The camera wanders by a fraction of a degree after a few seconds of standing still (`noise.js` drift), and lamp lights dip by up to 6% at random. Wind already moves trees, grass and cloud shadows, and water already ripples, so new motion should reuse `WIND` and `noise.js` rather than add clocks.

## Weathering

`render/weathering.js` sets `uWeather` from `QUALITY.decals` (Low 0, Medium 0.7, High and up 1). Facades darken toward their base and carry rain streaks under sills and from the roofline; paving gets sparse gum spots near the camera and asphalt soft oil blotches. All of it is procedural in the existing facade and ground shaders, fades out where a pixel covers more than about 15 cm, and costs no draws. Keep grime below about 25% darkening and wet puddles as they are.

## Known offenders

- Metals have no environment map, so metalness above about 0.4 reads near-black. The bronze statues and metal artworks were dropped to 0.35; keep new metals there or below.
- Glass used to read as flat white or black panes by day. `render/glass.js` now gives facade windows, curtain walls, storefronts, landmark glazing and the far building shell one reflection: a hazy horizon, clouds from the current cover, a dark ground band with a ragged skyline, and a slight per-pane tilt. By day the interior rooms dim toward grazing angles. New glass should use `withGlass` (or `glassEmission` in a custom shader), not metalness. Low keeps the old flat tint.
- Water, pools and fountain spray use their own materials outside `paintMaterial`, so they miss variation and occlusion.
