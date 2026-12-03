import * as THREE from 'three';
import { gameAt, SEASON_DAYS, SEASONS } from '../core/gametime.js';
import { weatherMix } from './weathermix.js';

// Seasonal colour for every plant, live through shader uniforms. uFoliageYear is a continuous position in the game
// year (0 spring, 1 summer, 2 fall, 3 winter, wrapping at 4) read from core/gametime.js every frame, so nothing snaps:
// each seasonal effect is a band of the year with soft edges a few game days wide, offset per plant so a street turns
// over several days. A shader opts in by adding FOLIAGE to its uniforms and FOLIAGE_GLSL to its source, then calls
//   foliageLeaves( colour, kind, tree, card )  leaf colour for a KIND (tree and card are 0 to 1 per-plant and
//                                              per-leaf-card hashes; card delays the turn so a crown turns patchily)
//   foliageDensity( kind, tree, card )         share of the canopy still on a deciduous plant (1 in summer)
//   foliageGrass( colour, jitter )             grass blades and lawn green: spring fresh, late-summer straw, winter brown
//   foliageSnow( colour, up )                  snow cover on faces pointing up (up = world normal y), from snowCover
//   foliageLitter( xz )                        leaf litter on the ground under deciduous trees (0 to 1)
// Only uniforms change, so no material is rebuilt and no shader recompiles. foliageAt(y) gives the same curves in JS.

/** Plant kinds for foliageLeaves and foliageDensity (pass as a float). */
export const KIND = { evergreen: 0, maple: 1, oak: 2, birch: 3, ornamental: 4, shrub: 5, hedge: 6, grass: 7 };

export const FOLIAGE = {
  uFoliageYear: { value: 0.5 },
  uFoliageSnow: { value: 0 },
  uLitterTex: { value: null },
  uLitterBox: { value: new THREE.Vector4() },
};

// Bands of the year as [start, end, edge width] in seasons (a season is 8 game days, so 0.125 is a day).
const BANDS = {
  fresh: [3.85, 0.7, 0.4],
  deep: [0.95, 1.95, 0.5],
  dry: [1.6, 2.3, 0.35],
  turn: [2.15, 3.85, 0.6],
  drop: [2.8, 0.05, 0.5],
  dormant: [2.85, 3.85, 0.5],
  bloom: [0.1, 0.55, 0.25],
  litter: [2.45, 3.4, 0.6],
};
const SPREAD = 0.3;

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mod4 = (v) => ((v % 4) + 4) % 4;
const band = (y, [a, b, w]) => {
  const L = mod4(b - a), d = mod4(y - a + w / 2);
  return smooth(0, w, d) * (1 - smooth(L, L + w, d));
};

/** The continuous season position (0 to 4) at server time ms. */
export function seasonYear(ms) {
  const g = gameAt(ms);
  return (g.dayOfYear + g.hour / 24) / SEASON_DAYS;
}

/** A dev override as a season position: a season name (its middle) or a number 0 to 4; null when unset or unknown. */
export function parseSeason(v) {
  if (v == null || v === '') return null;
  const i = SEASONS.indexOf(String(v).toLowerCase());
  if (i >= 0) return i + 0.5;
  const n = Number(v);
  return Number.isFinite(n) ? mod4(n) : null;
}

/** The seasonal curves at year position y (seasonYear), each 0 to 1, for JS consumers; matches the shader. */
export function foliageAt(y) {
  const out = { year: mod4(y) };
  for (const [k, b] of Object.entries(BANDS)) out[k] = band(y, b);
  out.leaf = 1 - 0.92 * out.drop;
  return out;
}

// Snow cover builds while it snows (full after SNOW_BUILD of steady snowfall) and melts once it stops (SNOW_MELT from
// full). It is a pure function of the shared weather schedule and the server clock: replay the eased weather over
// the last SNOW_HISTORY in SNOW_STEP steps, so every client agrees with nothing stored.
const SNOW_STEP = 15000, SNOW_BUILD = 240000, SNOW_MELT = 300000, SNOW_HISTORY = 30 * 60000;
function coverAt(end) {
  let c = 0;
  for (let t = end - SNOW_HISTORY; t <= end; t += SNOW_STEP) {
    const s = weatherMix(t).snow || 0;
    c = Math.max(0, Math.min(1, c + (s * SNOW_STEP) / SNOW_BUILD - ((1 - s) * SNOW_STEP) / SNOW_MELT));
  }
  return c;
}
const snowCache = { end: NaN, a: 0, b: 0 };
/** Snow on the ground at server time ms, 0 to 1, eased. */
export function snowCover(ms) {
  const end = Math.floor(ms / SNOW_STEP) * SNOW_STEP;
  if (end !== snowCache.end) Object.assign(snowCache, { end, a: coverAt(end), b: coverAt(end + SNOW_STEP) });
  const c = snowCache.a + (snowCache.b - snowCache.a) * ((ms - end) / SNOW_STEP);
  return c * c * (3 - 2 * c);
}

/** Once a frame: the season position and snow cover from the server clock, or dev overrides (null to follow the clock). */
export function updateFoliage(ms, season = null, snow = null) {
  FOLIAGE.uFoliageYear.value = season ?? seasonYear(ms);
  FOLIAGE.uFoliageSnow.value = snow ?? snowCover(ms);
}

/** The leaf-litter map trees draw: a world-space texture over box (minx, minz, 1 / width, 1 / depth). */
export function setLitter(texture, box) {
  FOLIAGE.uLitterTex.value = texture;
  FOLIAGE.uLitterBox.value.copy(box);
}

const v3 = (hex) => {
  const c = new THREE.Color(hex);
  return 'vec3( ' + [c.r, c.g, c.b].map((x) => x.toFixed(4)).join(', ') + ' )';
};
const f = (x) => x.toFixed(4);
const B = (k) => 'vec3( ' + BANDS[k].map(f).join(', ') + ' )';

export const FOLIAGE_GLSL = `
#ifndef UBC_FOLIAGE
#define UBC_FOLIAGE
uniform float uFoliageYear;
uniform float uFoliageSnow;
uniform sampler2D uLitterTex;
uniform vec4 uLitterBox;
float foliageBand( float y, vec3 b ) {
  float L = mod( b.y - b.x, 4.0 ), d = mod( y - b.x + 0.5 * b.z, 4.0 );
  return smoothstep( 0.0, b.z, d ) * ( 1.0 - smoothstep( L, L + b.z, d ) );
}
float foliageLum( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
vec3 foliageAs( vec3 target, vec3 c ) { return target * clamp( foliageLum( c ) / max( foliageLum( target ), 1e-3 ) * 0.9, 0.55, 1.35 ); }
vec3 foliageLeaves( vec3 c, float kind, float tree, float card ) {
  float y = uFoliageYear + ( tree - 0.5 ) * ${f(SPREAD)} + card * 0.12;
  float hue = fract( tree * 7.13 );
  c *= mix( vec3( 1.0 ), vec3( 1.1, 1.14, 0.78 ), foliageBand( y, ${B('fresh')} ) * 0.75 );
  c *= mix( vec3( 1.0 ), vec3( 0.82, 0.9, 0.78 ), foliageBand( y, ${B('deep')} ) * 0.7 );
  float dormant = foliageBand( y, ${B('dormant')} );
  if ( kind < 0.5 ) return c * mix( 1.0, 0.9, dormant );
  float turn = foliageBand( y, ${B('turn')} );
  if ( kind > 4.5 ) {
    float k = kind < 5.5 ? 1.0 : 0.35;
    c = mix( c, foliageAs( mix( ${v3('#8c7a34')}, ${v3('#9a5a2e')}, hue ), c ), turn * 0.5 * k );
    return mix( c, mix( vec3( foliageLum( c ) ), c, 0.55 ) * 0.88, dormant * k * 0.8 );
  }
  vec3 fall = kind < 1.5 ? mix( ${v3('#b8302a')}, ${v3('#dc6a26')}, hue )
    : kind < 2.5 ? mix( ${v3('#8e5a2e')}, ${v3('#704a2a')}, hue )
    : kind < 3.5 ? mix( ${v3('#e2bc34')}, ${v3('#d29a2a')}, hue )
    : mix( ${v3('#c4402c')}, ${v3('#dc8a34')}, hue );
  c = mix( c, foliageAs( fall, c ) * mix( 1.0, 0.6, dormant ), turn );
  if ( kind > 3.5 ) c = mix( c, mix( ${v3('#f2bfcd')}, ${v3('#f8e6ea')}, fract( tree * 3.7 ) ), foliageBand( y - card * 0.12, ${B('bloom')} ) * step( hue, 0.8 ) );
  return c;
}
float foliageDensity( float kind, float tree, float card ) {
  if ( kind < 0.5 || kind > 4.5 ) return 1.0;
  float y = uFoliageYear + ( tree - 0.5 ) * ${f(SPREAD)} + card * 0.12;
  return 1.0 - ( kind > 1.5 && kind < 2.5 ? 0.82 : 0.92 ) * foliageBand( y, ${B('drop')} );
}
vec3 foliageGrass( vec3 c, float jitter ) {
  float y = uFoliageYear + ( jitter - 0.5 ) * 0.2;
  c *= mix( vec3( 1.0 ), vec3( 1.06, 1.12, 0.8 ), foliageBand( y, ${B('fresh')} ) * 0.8 );
  c = mix( c, foliageAs( ${v3('#c4b066')}, c ), foliageBand( y, ${B('dry')} ) * ( 0.35 + 0.35 * jitter ) );
  return mix( c, foliageAs( ${v3('#8a7c50')}, c ), foliageBand( y, ${B('dormant')} ) * 0.7 );
}
vec3 foliageSnow( vec3 c, float up ) {
  return mix( c, ${v3('#e4e9ef')}, uFoliageSnow * smoothstep( 0.3, 0.85, up ) * 0.85 );
}
float foliageLitter( vec2 xz ) {
  if ( uLitterBox.z <= 0.0 ) return 0.0;
  return texture2D( uLitterTex, ( xz - uLitterBox.xy ) * uLitterBox.zw ).r * foliageBand( uFoliageYear, ${B('litter')} );
}
#endif
`;
