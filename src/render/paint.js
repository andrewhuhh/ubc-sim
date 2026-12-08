import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';
import { WIND, WIND_GLSL, WIND_TREE, WIND_SHRUB } from './wind.js';
import { FOLIAGE, FOLIAGE_GLSL } from './foliage.js';
import { AO_TILE, AO_SPAN } from './occlusion.js';
import { STYLE } from './style.js';
import { NOISE_GLSL } from './noise.js';
import { ATMOS, ATMOS_FOG, POST_ATMOS } from './atmosphere.js';
import { WEATHERING, WEATHER_DECL } from './weathering.js';
import { SKIN as SKIN_U, SKIN_GLSL } from './skins.js';
import { GROUND_KEYS, GROUND_SKINS, SKIN as SKIN_ID } from '../buildings/materialdata.js';

const f = (v) => v.toFixed(4);
const ZONE_FADE = 0.5;
const { ao: AOS, vary: VARY } = STYLE;

function brushTexture() {
  const S = 256;
  const dab = new Float32Array(S * S);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let n = 0; n < 1100; n++) {
    const cx = rand() * S, cy = rand() * S;
    const ang = rand() * Math.PI;
    const len = 9 + rand() * 14, wid = len * (0.7 + rand() * 0.3);
    const v = rand() * 2 - 1;
    const ca = Math.cos(ang), sa = Math.sin(ang), R = Math.ceil(len);
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const u = (dx * ca + dy * sa) / len, w = (-dx * sa + dy * ca) / wid;
        const d = u * u + w * w;
        if (d >= 1) continue;
        const x = (((Math.floor(cx) + dx) % S) + S) % S, y = (((Math.floor(cy) + dy) % S) + S) % S;
        dab[y * S + x] += v * (1 - d) * (1 - d);
      }
    }
  }
  const grid = (cells) => {
    const g = Array.from({ length: cells * cells }, () => rand());
    return (x, y) => {
      const fx = (x / S) * cells, fy = (y / S) * cells;
      const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const at = (i, j) => g[((j % cells) + cells) % cells * cells + (((i % cells) + cells) % cells)];
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      return (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
    };
  };
  const o1 = grid(4), o2 = grid(8), o3 = grid(16);
  let lo = Infinity, hi = -Infinity;
  for (const v of dab) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const drift = o1(x, y) * 0.55 + o2(x, y) * 0.3 + o3(x, y) * 0.15;
      data[i * 4] = drift * 255;
      data[i * 4 + 1] = 128;
      data[i * 4 + 2] = ((dab[i] - lo) / (hi - lo)) * 255;
      data[i * 4 + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export const PAINT = {
  uBrushTex: { value: brushTexture() },
  uBrush: { value: 1 },
  uShadeTint: { value: new THREE.Color(0.93, 0.97, 1.08) },
  uFocus: { value: new THREE.Vector3() },
  uTime: { value: 0 },
  uCloud: { value: 0.4 },
  uWind: { value: new THREE.Vector2() },
  uWet: { value: 0 },
  uSkyTint: { value: new THREE.Color() },
  uBand: { value: new THREE.Vector4(-0.04, 0.14, 0.42, 1) },
  uRim: { value: 0 },
  uTexOn: { value: 0 },
  uCobbleTex: { value: null },
  uCobbleTile: { value: new THREE.Vector2(1, 1) },
  uGroundTex: { value: null },
  uWearTex: { value: null },
  uSurf: { value: 0.8 },
  uSurfCol: { value: ['#5c6065', '#a2a2a0', '#dbd3c5', '#c2b9a8', '#a99a80', '#ab987e', '#d4cec3', '#b6654e', ...Object.keys(GROUND_SKINS).map((k) => GROUND_KEYS[k])].map((c) => new THREE.Color(c)) },
  uLampTex: { value: null },
  uLampBox: { value: new THREE.Vector4() },
  uLampY: { value: new THREE.Vector2() },
  uLampColor: { value: new THREE.Color(0, 0, 0) },
  uLampBounce: { value: new THREE.Vector2() },
  uAOTex: { value: null },
  uHeightTex: { value: null },
  uAOSlots: { value: Array.from({ length: AO_SPAN * AO_SPAN }, () => new THREE.Vector2(1e6, 1e6)) },
  uAOAmt: { value: new THREE.Vector2() },
  uFarDraw: { value: new THREE.Vector2(QUALITY.farDraw * 0.8, QUALITY.farDraw) },
  uVary: { value: 1 },
};

const VERT_DECL = 'varying vec3 vPaintPos;\nuniform float uTime;\n';

const SWAY_DECL = WIND_GLSL + '\n#ifndef USE_INSTANCING\nattribute vec3 aWind;\n#endif\n';
const SWAY = '#include <begin_vertex>\n#ifdef USE_INSTANCING\n' + WIND_TREE + '\n#else\n' + WIND_SHRUB + '\n#endif\n';

export function windDepthMaterial(material) {
  material.defines = { ...material.defines, WIND_FLUTTER: '' };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, WIND);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + SWAY_DECL)
      .replace('#include <begin_vertex>', SWAY);
  };
  material.customProgramCacheKey = () => 'wind-depth';
  return material;
}
const VERT_BODY = [
  '#include <project_vertex>',
  'vec4 paintWorld = vec4( transformed, 1.0 );',
  '#ifdef USE_INSTANCING',
  '  paintWorld = instanceMatrix * paintWorld;',
  '#endif',
  '#ifdef USE_BATCHING',
  '  paintWorld = batchingMatrix * paintWorld;',
  '#endif',
  'vPaintPos = ( modelMatrix * paintWorld ).xyz;',
].join('\n');

const FRAG_DECL = [
  'uniform sampler2D uBrushTex;',
  'uniform float uBrush;',
  'uniform vec3 uShadeTint;',
  'uniform vec3 uFocus;',
  'uniform vec2 uFarDraw;',
  'uniform float uCloud;',
  'uniform vec2 uWind;',
  'uniform float uWet;',
  'uniform vec3 uSkyTint;',
  '#ifdef PAINT_GROUND',
  'uniform sampler2D uCobbleTex;',
  'uniform vec2 uCobbleTile;',
  'uniform sampler2D uGroundTex, uWearTex;',
  'uniform float uSurf;',
  'uniform vec3 uSurfCol[ ' + (8 + Object.keys(GROUND_SKINS).length) + ' ];',
  SKIN_GLSL,
  'float paintIs( vec3 c, int i ) { vec3 d = c - uSurfCol[ i ]; return step( dot( d, d ), 0.0016 ); }',
  '#endif',
  FOLIAGE_GLSL,
  'uniform vec4 uBand;',
  'uniform float uRim;',
  'uniform float uTexOn;',
  'uniform sampler2D uLampTex;',
  'uniform vec4 uLampBox;',
  'uniform vec2 uLampY;',
  'uniform vec3 uLampColor;',
  'uniform vec2 uLampBounce;',
  'varying vec3 vPaintPos;',
  '#ifdef PAINT_AO',
  'uniform sampler2DArray uAOTex, uHeightTex;',
  'uniform vec2 uAOSlots[ ' + AO_SPAN * AO_SPAN + ' ];',
  'uniform vec2 uAOAmt;',
  '#endif',
  NOISE_GLSL,
  WEATHER_DECL,
  'uniform float uVary;',
  'uniform vec4 uAtmos, uAtmosSun;',
  'uniform vec3 uAtmosTint;',
  'float paintAO = 1.0;',
  'float paintDab = 0.0;',
  'float paintCloud = 1.0;',
  'vec4 brushAt( vec3 wp ) {',
  '  vec2 q = wp.xz + wp.y * vec2( 0.37, 0.53 );',
  '  return texture2D( uBrushTex, vec2( q.x * 0.131 + q.y * 0.036, q.y * 0.087 - q.x * 0.024 ) );',
  '}',
  'float paintNL( float d ) {',
  '  float toon = smoothstep( uBand.x + paintDab * 0.6, uBand.y + paintDab * 0.6, d ) * mix( uBand.z, 0.96, smoothstep( 0.05, 0.85, d ) );',
  '  return mix( saturate( d ), toon, uBand.w );',
  '}',
  'float paintShadow( float s ) {',
  '  return mix( s, smoothstep( 0.32 + paintDab, 0.62 + paintDab, s ), uBand.w );',
  '}',
  'vec3 lookBump( vec3 pos, vec3 n, vec2 dh ) {',
  '  vec3 sx = dFdx( pos ), sy = dFdy( pos ), r1 = cross( sy, n ), r2 = cross( n, sx );',
  '  float det = dot( sx, r1 );',
  '  return normalize( abs( det ) * n - sign( det ) * ( dh.x * r1 + dh.y * r2 ) );',
  '}',
  'float bayer4( vec2 p ) {',
  '  vec2 q = floor( mod( p, 4.0 ) );',
  '  float a = mod( q.x + q.y * 2.0, 4.0 );',
  '  float b = mod( floor( q.x * 0.5 ) + floor( q.y * 0.5 ) * 2.0, 4.0 );',
  '  return ( a * 4.0 + b + 0.5 ) / 16.0;',
  '}',
].join('\n');

const FRAG_PREP = [
  '#ifdef PAINT_GROUND',
  'float paintPlaza = paintIs( diffuseColor.rgb, 6 ) * uTexOn;',
  'float paintSurfV = 0.0, paintH = 0.0, paintPuddle = 0.0, paintRoad = 0.0;',
  '{',
  '  vec3 dc = diffuseColor.rgb;',
  '  vec2 uvd = vPaintPos.xz * 0.33333, uvw = vPaintPos.xz * 0.041667, dx = dFdx( uvd ), dy = dFdy( uvd );',
  '  float asph = paintIs( dc, 0 ) + paintIs( dc, 1 ) * 0.8, conc = paintIs( dc, 2 ) + paintIs( dc, 3 ), grav = paintIs( dc, 4 ) + paintIs( dc, 5 ), pav = paintIs( dc, 6 ) * ( 1.0 - uTexOn ), trk = paintIs( dc, 7 );',
  '  paintRoad = asph;',
  '  float gsk = ' + Object.values(GROUND_SKINS).map((s, i) => 'paintIs( dc, ' + (8 + i) + ' ) * ' + SKIN_ID[s].toFixed(1)).join(' + ') + ';',
  '  if ( uTexOn > 0.5 && gsk > 0.5 ) {',
  '    vec4 st = skinSample( gsk, vPaintPos.xz );',
  '    diffuseColor.rgb *= st.rgb;',
  '    paintH += st.a * 0.02 * ( 1.0 - smoothstep( 12.0, 40.0, length( vViewPosition ) ) );',
  '  }',
  '  if ( asph + conc + grav + pav + trk > 0.0 ) {',
  '    vec4 gd = textureGrad( uGroundTex, uvd, dx, dy ), gw = textureGrad( uWearTex, uvw, dx * 0.125, dy * 0.125 );',
  '    paintSurfV = asph * ( gd.r - 0.5 + ( gw.r - 0.5 ) * 1.3 ) + conc * ( gd.g - 0.55 + ( gw.g - 0.5 ) * 0.9 ) + grav * ( gd.b - 0.45 + ( gw.b - 0.5 ) * 0.8 )',
  '      + pav * ( gd.a - 0.55 ) + trk * ( gd.r - 0.5 ) * 0.4 + ( asph + conc + grav ) * ( gw.a - 0.5 ) * 0.08;',
  '    paintSurfV *= uSurf;',
  '    if ( uWeather.x > 0.0 ) {',
  '      vec2 gc = floor( vPaintPos.xz / 0.6 );',
  '      vec2 go = vPaintPos.xz - ( gc + 0.2 + 0.6 * vec2( lookHash( gc + 1.3 ), lookHash( gc + 5.1 ) ) ) * 0.6;',
  '      float gum = ( conc + pav ) * step( 0.93, lookHash( gc + 3.7 ) ) * ( 1.0 - smoothstep( 0.022, 0.04, length( go ) ) ) * ( 1.0 - smoothstep( 8.0, 18.0, length( vViewPosition ) ) );',
  '      float oil = asph * smoothstep( 0.6, 0.78, lookFbm( vPaintPos.xz * 0.35 ) );',
  '      diffuseColor.rgb *= 1.0 - uWeather.x * ( 0.45 * gum + 0.2 * oil );',
  '    }',
  '    diffuseColor.rgb *= 1.0 + paintSurfV * 0.9;',
  '    paintH = paintSurfV * 0.006 * ( 1.0 - smoothstep( 12.0, 40.0, length( vViewPosition ) ) );',
  '  }',
  '}',
  '#endif',
  '{',
  '  vec4 bn = brushAt( vPaintPos );',
  '  float ground = smoothstep( 0.5, 0.9, abs( normal.y ) );',
  '  float amp = uBrush * mix( 0.45, 1.0, ground );',
  '  paintDab = ( bn.b - 0.45 ) * 0.32 * amp;',
  '  diffuseColor.rgb *= 1.0 + ( ( bn.r - 0.5 ) * 0.22 + ( bn.b - 0.45 ) * 0.12 ) * amp;',
  '  float cn = smoothstep( 0.3, 0.72, texture2D( uBrushTex, ( vPaintPos.xz + uWind ) * 0.0009 ).r );',
  '  paintCloud = 1.0 - 0.62 * smoothstep( 1.0 - uCloud, 1.18 - uCloud, cn );',
  '}',
  'if ( uVary > 0.0 ) {',
  '  vec2 vq = vPaintPos.xz + vPaintPos.y * vec2( 0.61, 0.37 );',
  '  float vb = lookNoise( vq * ' + f(1 / VARY.broad) + ' ) - 0.5, vf = lookNoise( vq * ' + f(1 / VARY.fine) + ' + 31.7 ) - 0.5;',
  '  diffuseColor.rgb *= ( 1.0 + uVary * ( vb * 1.4 + vf * 0.6 ) * ' + f(VARY.value * 2) + ' ) * ( 1.0 + uVary * vb * ' + f(VARY.hue * 2) + ' * vec3( 1.0, 0.0, -1.0 ) );',
  '  roughnessFactor += uVary * vf * ' + f(VARY.rough * 4) + ' * min( roughnessFactor, 1.0 - roughnessFactor );',
  '}',
  '#ifdef PAINT_SNOW',
  'if ( uFoliageSnow > 0.0 ) {',
  '  float up = inverseTransformDirection( normal, viewMatrix ).y;',
  '  float sn = smoothstep( 0.5, 0.85, up ) * smoothstep( 0.1, 0.45, uFoliageSnow * 1.2 - ( brushAt( vPaintPos * 1.7 ).r - 0.5 ) * 0.5 );',
  '  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.72, 0.75, 0.79 ), sn * 0.92 );',
  '  roughnessFactor = mix( roughnessFactor, 0.85, sn );',
  '  metalnessFactor = mix( metalnessFactor, 0.0, sn );',
  '}',
  '#endif',
  '#ifdef PAINT_GROUND',
  '{',
  '  float green = step( diffuseColor.r, diffuseColor.g ) * step( diffuseColor.b, diffuseColor.g ) * step( 0.02, diffuseColor.g - diffuseColor.b );',
  '  float n1 = texture2D( uBrushTex, vPaintPos.xz * 0.0105 ).r;',
  '  float n2 = texture2D( uBrushTex, vPaintPos.xz * 0.043 + 0.37 ).r;',
  '  float n3 = texture2D( uBrushTex, vPaintPos.xz * 0.31 ).b;',
  '  vec3 g = diffuseColor.rgb * ( 0.78 + 0.4 * smoothstep( 0.25, 0.75, n1 ) ) * ( 0.92 + 0.16 * n3 );',
  '  g = mix( g, g * vec3( 1.16, 1.05, 0.62 ), smoothstep( 0.5, 0.7, n2 ) * 0.75 );',
  '  g = mix( g, g * vec3( 0.8, 0.94, 0.88 ), smoothstep( 0.45, 0.28, n2 ) * 0.55 );',
  '  g = foliageGrass( g, n1 );',
  '  float litter = foliageLitter( vPaintPos.xz ) * smoothstep( 0.3, 0.75, n3 + ( n2 - 0.5 ) * 0.8 );',
  '  diffuseColor.rgb = mix( diffuseColor.rgb, g, green );',
  '  diffuseColor.rgb = mix( diffuseColor.rgb, foliageAs( mix( vec3( 0.32, 0.12, 0.04 ), vec3( 0.42, 0.24, 0.06 ), n1 ), diffuseColor.rgb ) * ( 1.0 - 0.25 * uWet ), litter * mix( 0.25, 0.6, green ) );',
  '  float drift = smoothstep( 0.12, 0.5, uFoliageSnow * 1.25 - ( 1.0 - n3 ) * 0.3 - ( n2 - 0.5 ) * 0.35 );',
  '  float snowed = drift * mix( mix( 0.6, 0.38, paintRoad ), mix( 0.8, 0.98, smoothstep( 0.3, 0.6, n3 ) ), green );',
  '  vec3 snowC = mix( vec3( 0.66, 0.7, 0.75 ), vec3( 0.74, 0.77, 0.81 ), n1 );',
  '  diffuseColor.rgb = mix( diffuseColor.rgb, mix( snowC * vec3( 0.8, 0.82, 0.85 ), snowC, green ), snowed );',
  '  roughnessFactor = mix( roughnessFactor, 0.9, snowed );',
  '  float paved = ( 1.0 - green ) * uWet * ( 1.0 - snowed );',
  '  float puddle = smoothstep( 0.58, 0.68, n2 + n3 * 0.15 - paintSurfV * 0.25 ) * paved;',
  '  paintPuddle = puddle;',
  '  diffuseColor.rgb *= 1.0 - 0.32 * paved - 0.25 * puddle;',
  '  roughnessFactor = mix( roughnessFactor, 0.35, paved );',
  '  roughnessFactor = mix( roughnessFactor, 0.06, puddle );',
  '  float fres = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 4.0 );',
  '  totalEmissiveRadiance += uSkyTint * ( 0.08 * paved + 0.55 * puddle ) * ( 0.25 + fres );',
  '}',
  'if ( uTexOn > 0.5 ) {',
  '  vec4 cb = texture2D( uCobbleTex, vPaintPos.xz / uCobbleTile );',
  '  paintH += cb.a * 0.05 * paintPlaza;',
  '  diffuseColor.rgb = mix( diffuseColor.rgb, pow( cb.rgb, vec3( 2.2 ) ) * 1.5 * ( 1.0 - 0.3 * uWet ), paintPlaza );',
  '  roughnessFactor = mix( roughnessFactor, mix( 0.8, 0.3, uWet ), paintPlaza );',
  '}',
  'paintH *= 1.0 - paintPuddle;',
  'normal = lookBump( -vViewPosition, normal, vec2( dFdx( paintH ), dFdy( paintH ) ) );',
  '#endif',
  '{',
  '  float rim = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 );',
  '  totalEmissiveRadiance += diffuseColor.rgb * uSkyTint * rim * uRim;',
  '}',
  '#ifdef PAINT_AO',
  'vec3 wn = inverseTransformDirection( normal, viewMatrix );',
  'vec2 aoQ = ( vPaintPos.xz + wn.xz * 0.6 ) / ' + AO_TILE.toFixed(1) + ', aoT = floor( aoQ ), aoS = mod( aoT, ' + AO_SPAN.toFixed(1) + ' );',
  'int aoSlot = int( aoS.x + ' + AO_SPAN.toFixed(1) + ' * aoS.y );',
  'if ( uAOAmt.x > 0.0 && uAOSlots[ aoSlot ] == aoT ) {',
  '  vec3 aoUv = vec3( aoQ - aoT, float( aoSlot ) );',
  '  float h = max( vPaintPos.y - uAOAmt.y - texture( uHeightTex, aoUv ).r, 0.0 );',
  '  float c = texture( uAOTex, aoUv ).r;',
  '  float occ = c * exp( -h * 0.9 ) * ' + f(AOS.contact) + ' + ( 1.0 - abs( wn.y ) ) * smoothstep( 0.4, 0.75, c ) * ' + f(AOS.corner) + ' * exp( -h * 0.08 ) + smoothstep( -0.35, -0.85, wn.y ) * ' + f(AOS.under) + ';',
  '  paintAO = 1.0 - uAOAmt.x * min( occ, ' + f(AOS.max) + ' );',
  '}',
  '#endif',
  '#include <lights_physical_fragment>',
].join('\n');

const FADE = [
  '#include <clipping_planes_fragment>',
  '#ifndef FADE_P',
  '#define FADE_P vPaintPos',
  '#define FADE_NEAR smoothstep( 4.5, 7.0, distance( vPaintPos, cameraPosition ) )',
  '#define FADE_R 1.0',
  '#define FADE_SHARP vec2( 0.3, 0.7 )',
  '#define FADE_KEEP vec2( 1.4, 0.6 )',
  '#endif',
  '{',
  '  float a = FADE_NEAR;',
  '  vec3 ab = uFocus - cameraPosition;',
  '  float t = dot( FADE_P - cameraPosition, ab ) / max( dot( ab, ab ), 1e-4 );',
  '  float tf = 1.0 - smoothstep( 1.0 - FADE_KEEP.x / length( ab ), 1.0 - FADE_KEEP.y / length( ab ), t );',
  '  if ( t > 0.0 && tf > 0.0 ) { float r = mix( 5.5, 1.8, t ) * FADE_R; a = min( a, mix( 1.0, smoothstep( r * 0.75, r, distance( FADE_P, cameraPosition + ab * t ) ), tf ) ); }',
  '  a = smoothstep( FADE_SHARP.x, FADE_SHARP.y, a );',
  '  if ( a < 0.999 && a < fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) ) discard;',
  '}',
].join('\n');

const FAR = [
  '#include <clipping_planes_fragment>',
  '{',
  '  float a = 1.0 - smoothstep( uFarDraw.x, uFarDraw.y, distance( vPaintPos, cameraPosition ) );',
  '  if ( a < 0.999 && a < bayer4( gl_FragCoord.xy ) ) discard;',
  '}',
].join('\n');

const LAMP_LIGHT = [
  '#include <lights_fragment_end>',
  'reflectedLight.indirectDiffuse *= uShadeTint;',
  'if ( uLampColor.r > 0.0 ) {',
  '  vec4 lt = texture2D( uLampTex, ( vPaintPos.xz - uLampBox.xy ) * uLampBox.zw );',
  '  vec3 wn = inverseTransformDirection( normal, viewMatrix );',
  '  vec3 lamp = uLampColor * lt.r * saturate( wn.y * 0.6 + dot( wn.xz, lt.gb * 2.0 - 1.0 ) * 0.7 + 0.35 ) * smoothstep( 4.0, -1.0, vPaintPos.y - uLampY.x - lt.a * uLampY.y );',
  '  reflectedLight.directDiffuse += lamp * BRDF_Lambert( material.diffuseColor );',
  '  reflectedLight.directSpecular += lamp * material.specularColor * pow2( 1.0 - material.roughness ) * 0.6;',
  '  reflectedLight.indirectDiffuse += uLampColor * lt.r * uLampBounce.x * smoothstep( uLampBounce.y, 0.0, vPaintPos.y - uLampY.x - lt.a * uLampY.y + 4.3 ) * BRDF_Lambert( material.diffuseColor );',
  '}',
  'reflectedLight.indirectDiffuse *= paintAO;',
  'reflectedLight.indirectSpecular *= paintAO;',
  'reflectedLight.directDiffuse *= mix( 1.0, paintAO, ' + f(AOS.direct) + ' );',
].join('\n');

const SHADOW_CALL = '? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';

export function paintMaterial(material, { fade = false, far = false, sway = false, ground = false, snow = true, ao = ground || snow } = {}) {
  if (ground) material.defines = { ...material.defines, PAINT_GROUND: '' };
  else if (snow) material.defines = { ...material.defines, PAINT_SNOW: '' };
  if (ao && QUALITY.ao) material.defines = { ...material.defines, PAINT_AO: '' };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, PAINT, FOLIAGE, ATMOS, WEATHERING);
    if (ground) Object.assign(shader.uniforms, SKIN_U);
    let vert = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_DECL)
      .replace('#include <project_vertex>', VERT_BODY);
    if (sway) {
      Object.assign(shader.uniforms, WIND);
      vert = vert.replace('#include <common>', '#include <common>\n' + SWAY_DECL).replace('#include <begin_vertex>', SWAY);
    }
    shader.vertexShader = vert;
    const lightsBegin = THREE.ShaderChunk.lights_fragment_begin.replace(SHADOW_CALL, SHADOW_CALL.replace('? getShadow(', '? paintShadow( getShadow(').replace(') : 1.0;', ') ) : 1.0;'));
    const physPars = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      'vec3 irradiance = dotNL * directLight.color;',
      'vec3 irradiance = paintNL( dot( geometryNormal, directLight.direction ) ) * paintCloud * directLight.color;',
    );
    let frag = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_DECL)
      .replace('#include <lights_physical_pars_fragment>', physPars)
      .replace('#include <lights_physical_fragment>', FRAG_PREP)
      .replace('#include <lights_fragment_begin>', lightsBegin)
      .replace('#include <lights_fragment_end>', LAMP_LIGHT)
      .replace('#include <fog_fragment>', ATMOS_FOG);
    if (fade) frag = frag.replace('#include <clipping_planes_fragment>', FADE);
    if (far) frag = frag.replace('#include <clipping_planes_fragment>', FAR);
    shader.fragmentShader = frag;
  };
  const key = 'paint' + (fade ? '-fade' : '') + (far ? '-far' : '') + (sway ? '-sway' : '') + (ground ? '-ground' : '') + (snow ? '' : '-nosnow') + (ao ? '-ao' : '');
  material.customProgramCacheKey = () => key;
  return material;
}

const READABLE = new Set();
let readGlow = 0;

/**
 * Lets a sign, board, label or price tag light itself at night so it stays readable without a light of its own:
 * its map (or colour) becomes its emissive, scaled by the night level from `setReadableGlow`. Zero by day.
 */
export function readable(material, k = 0.55) {
  if (material.map) {
    material.emissive = new THREE.Color('#ffffff');
    material.emissiveMap = material.map;
  } else material.emissive = material.color.clone();
  material.userData.readable = k;
  material.emissiveIntensity = readGlow * k;
  READABLE.add(material);
  material.addEventListener('dispose', () => READABLE.delete(material));
  return material;
}

/** Sets every readable surface's night level (0 by day, 1 at night) and returns the previous one. */
export function setReadableGlow(v) {
  const was = readGlow;
  if (v === readGlow) return was;
  readGlow = v;
  for (const m of READABLE) m.emissiveIntensity = v * m.userData.readable;
  return was;
}

const QUAD_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

/**
 * The scene and glow targets keep their full size and the resolution scale draws into a corner of them (a viewport),
 * so a scale step never reallocates a target. vs() and vq() map a screen uv to that corner of the scene and glow
 * targets, clamped half a texel inside it.
 */
const VIEW_GLSL = 'uniform vec2 uView, uViewQ, uTexel, uTexelQ;\n' +
  'vec2 vs( vec2 p ){ return min( clamp( p, 0.0, 1.0 ) * uView, uView - 0.5 * uTexel ); }\n' +
  'vec2 vq( vec2 p ){ return min( clamp( p, 0.0, 1.0 ) * uViewQ, uViewQ - 0.5 * uTexelQ ); }\n';

/** Wraps the uv of every texture2D( sampler, uv ) read of the named samplers in its view function. */
function viewed(src, map) {
  for (const [sampler, fn] of Object.entries(map)) {
    const head = 'texture2D( ' + sampler + ', ';
    for (let i = src.indexOf(head); i >= 0; i = src.indexOf(head, i + 1)) {
      let j = i + head.length, depth = 1;
      for (; j < src.length && depth; j++) depth += src[j] === '(' ? 1 : src[j] === ')' ? -1 : 0;
      const arg = src.slice(i + head.length, j - 1).trim();
      const rep = head + fn + '( ' + arg + ' ) )';
      src = src.slice(0, i) + rep + src.slice(j);
    }
  }
  return VIEW_GLSL + src;
}

export class PaintPost {
  constructor(renderer) {
    this.renderer = renderer;
    this.scale = 1;
    this.ssao = 0;
    this.bloom = 0.55;
    this.sun = new THREE.Vector3();
    this.zoneAt = null;
    this.zoneAmt = 0;
    const gl = renderer.extensions;
    const type = gl.has('EXT_color_buffer_float') || gl.has('EXT_color_buffer_half_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.scene = new THREE.WebGLRenderTarget(1, 1, { type, samples: QUALITY.msaa, depthTexture: new THREE.DepthTexture(1, 1) });
    this.a = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
    this.b = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
    this.view = { uView: { value: new THREE.Vector2(1, 1) }, uViewQ: { value: new THREE.Vector2(1, 1) }, uTexel: { value: new THREE.Vector2(1, 1) }, uTexelQ: { value: new THREE.Vector2(1, 1) } };
    this.full = new THREE.Vector2();
    const pass = (fragmentShader, uniforms, extra = {}, views = {}) => new THREE.ShaderMaterial({ uniforms: { ...uniforms, ...this.view }, vertexShader: QUAD_VERT, fragmentShader: viewed(fragmentShader, views), depthTest: false, depthWrite: false, ...extra });
    this.down = pass(
      'uniform sampler2D tSrc, tDepth; uniform vec2 uPx; varying vec2 vUv;\n' +
      'void main(){ vec3 s = vec3( 0.0 );\n' +
      '  for ( int i = -1; i <= 2; i++ ) for ( int j = -1; j <= 2; j++ ) s += min( texture2D( tSrc, vUv + ( vec2( i, j ) - 0.5 ) * uPx ).rgb, vec3( 4.0 ) );\n' +
      '  float z = texture2D( tDepth, vUv - uPx ).r + texture2D( tDepth, vUv + uPx ).r + texture2D( tDepth, vUv + vec2( uPx.x, -uPx.y ) ).r + texture2D( tDepth, vUv - vec2( uPx.x, -uPx.y ) ).r;\n' +
      '  gl_FragColor = vec4( s / 16.0, z * 0.25 ); }',
      { tSrc: { value: null }, tDepth: { value: null }, uPx: { value: new THREE.Vector2() } },
      {},
      { tSrc: 'vs', tDepth: 'vs' },
    );
    this.blur = pass(
      'uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;\n' +
      'void main(){ vec4 s = vec4( 0.0 ); float w = 0.0;\n' +
      '  for ( int i = -7; i <= 7; i++ ) { float k = exp( -float( i * i ) / 18.0 ); s += texture2D( tSrc, vUv + uDir * float( i ) * 2.0 ) * k; w += k; }\n' +
      '  gl_FragColor = s / w; }',
      { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } },
      {},
      { tSrc: 'vq' },
    );
    this.final = pass(
      'uniform sampler2D tScene, tGlow, tDepth; uniform float uDiffusion, uBloom, uThreshold, uSat, uVignette, uContrast, uLogFar, uInkAmt, uInkEdge, uInkPx, uAO, uScope, uAspect, uSpeed, uTime, uShaft, uGradeSat; uniform vec3 uLift, uGain, uInk, uSunCol, uGrade; uniform vec2 uSunUv; uniform vec2 uPx; uniform vec4 uZone, uZoneRay; uniform vec2 uZoneCam, uZoneFwd; varying vec2 vUv;\n' +
      'float hash1( float n ){ return fract( sin( n * 127.1 ) * 43758.5453 ); }\n' +
      'vec2 scopeUv( vec2 p0 ){ if ( uScope <= 0.0 ) return p0; vec2 p = ( p0 - 0.5 ) * vec2( uAspect, 1.0 ); float r = length( p ) / 0.46;\n' +
      '  float k = 0.86 + 0.14 * smoothstep( 0.6, 1.0, r );\n' +
      '  return 0.5 + p * mix( 1.0, k, uScope * step( r, 1.0 ) ) / vec2( uAspect, 1.0 ); }\n' +
      'float viewW( vec2 uv ){ return exp2( texture2D( tDepth, uv ).r * uLogFar ) - 1.0; }\n' +
      'void main(){\n' +
      '  vec2 uv = scopeUv( vUv );\n' +
      '  vec4 sc = texture2D( tScene, uv ), gb = texture2D( tGlow, uv );\n' +
      '  vec3 c = sc.rgb, g = gb.rgb;\n' +
      '  vec2 sp = ( vUv - 0.5 ) * vec2( uAspect, 1.0 ); float sr = length( sp );\n' +
      '  if ( uSpeed > 0.0 ) { vec2 dv = uv - 0.5; float e = smoothstep( 0.2, 0.85, sr ) * uSpeed;\n' +
      '    if ( e > 0.01 ) { vec3 acc = c; for ( int i = 1; i < 6; i++ ) acc += texture2D( tScene, uv - dv * ( 0.01 * e * float( i ) ) ).rgb; c = acc / 6.0;\n' +
      '      c.r += texture2D( tScene, uv + dv * 0.012 * e ).r - sc.r; c.b += texture2D( tScene, uv - dv * 0.012 * e ).b - sc.b; c = max( c, 0.0 ); } }\n' +
      '  if ( uAO > 0.0 ) {\n' +
      '    float dz = texture2D( tDepth, uv ).r, occ = 0.0;\n' +
      '    for ( int i = 0; i < 8; i++ ) {\n' +
      '      float an = float( i ) * 0.7854 + 0.3; vec2 o = vec2( cos( an ), sin( an ) ) * uPx * uInkPx * ( i < 4 ? 5.0 : 12.0 );\n' +
      '      float dd = ( dz - 0.5 * ( texture2D( tDepth, uv + o ).r + texture2D( tDepth, uv - o ).r ) ) * uLogFar;\n' +
      '      occ += smoothstep( 0.002, 0.02, dd ) * ( 1.0 - smoothstep( 0.05, 0.12, dd ) );\n' +
      '    }\n' +
      '    c *= max( 0.3, 1.0 - uAO * 0.5 * occ * 0.125 * step( dz, 0.9999 ) );\n' +
      '  }\n' +
      '  if ( uShaft > 0.0 ) {\n' +
      '    vec2 sd = ( uSunUv - uv ) / 16.0, sp = uv; float acc = 0.0;\n' +
      '    for ( int i = 0; i < 16; i++ ) { sp += sd; acc += step( 0.9999, texture2D( tDepth, clamp( sp, 0.0, 1.0 ) ).r ) * ( 1.0 - float( i ) / 16.0 ); }\n' +
      '    c += uSunCol * acc / 8.5 * ( 1.0 - smoothstep( 0.0, 0.8, length( ( uSunUv - uv ) * vec2( uAspect, 1.0 ) ) ) ) * uShaft;\n' +
      '  }\n' +
      '  c += max( g - uThreshold, 0.0 ) * uBloom;\n' +
      '  vec3 screen = 1.0 - ( 1.0 - clamp( c, 0.0, 1.0 ) ) * ( 1.0 - clamp( g, 0.0, 1.0 ) * 0.85 );\n' +
      '  c = mix( c, max( c, screen ), uDiffusion );\n' +
      '  gl_FragColor = vec4( c, 1.0 );\n' +
      '  #include <tonemapping_fragment>\n' +
      '  vec3 d = gl_FragColor.rgb;\n' +
      '  float l = dot( d, vec3( 0.2126, 0.7152, 0.0722 ) );\n' +
      '  d += uLift * ( 1.0 - l ) * ( 1.0 - l ) + uGain * l * l;\n' +
      '  d = mix( vec3( l ), d, mix( 1.0, uSat, 4.0 * l * ( 1.0 - l ) ) );\n' +
      '  d = mix( d, d * d * ( 3.0 - 2.0 * d ), uContrast );\n' +
      '  d *= uGrade;\n' +
      '  d = mix( vec3( dot( d, vec3( 0.2126, 0.7152, 0.0722 ) ) ), d, uGradeSat );\n' +
      '  if ( uInkAmt > 0.0 ) {\n' +
      '    float w = viewW( uv ), ic = 1.0 / w; vec2 o = uPx * uInkPx;\n' +
      '    float lap = abs( 1.0 / viewW( uv - vec2( o.x, 0.0 ) ) + 1.0 / viewW( uv + vec2( o.x, 0.0 ) ) - 2.0 * ic ) + abs( 1.0 / viewW( uv - vec2( 0.0, o.y ) ) + 1.0 / viewW( uv + vec2( 0.0, o.y ) ) - 2.0 * ic );\n' +
      '    float ink = smoothstep( uInkEdge, uInkEdge * 3.0, lap / ic ) * ( 1.0 - smoothstep( 80.0, 300.0, w ) );\n' +
      '    if ( ink > 0.0 ) ink *= min( sc.a, min( min( texture2D( tScene, uv - vec2( o.x, 0.0 ) ).a, texture2D( tScene, uv + vec2( o.x, 0.0 ) ).a ), min( texture2D( tScene, uv - vec2( 0.0, o.y ) ).a, texture2D( tScene, uv + vec2( 0.0, o.y ) ).a ) ) );\n' +
      '    d = mix( d, uInk, ink * uInkAmt );\n' +
      '  }\n' +
      '  if ( uZone.w > 0.0 ) { float zd = texture2D( tDepth, uv ).r; vec2 n = uv * 2.0 - 1.0;\n' +
      '    vec2 zp = uZoneCam + ( exp2( zd * uLogFar ) - 1.0 ) * ( uZoneFwd + n.x * uZoneRay.xy + n.y * uZoneRay.zw );\n' +
      '    float zo = zd > 0.9999 ? 1.0 : smoothstep( uZone.z - 4.0, uZone.z + 4.0, distance( zp, uZone.xy ) );\n' +
      '    float zl = dot( d, vec3( 0.2126, 0.7152, 0.0722 ) );\n' +
      '    d = mix( d, mix( vec3( zl ), d, 0.15 ) * 0.65, zo * uZone.w ); }\n' +
      '  d *= 1.0 - uVignette * smoothstep( 0.35, 0.95, length( vUv - 0.5 ) );\n' +
      '  float ln = uSpeed;\n' +
      '  if ( ln > 0.0 ) { float s = ( atan( sp.y, sp.x ) / 6.2831853 + 0.5 ) * 180.0, id = floor( s ), h = hash1( id ), h2 = hash1( id + 37.0 );\n' +
      '    float q = sr * 1.4 - uTime * ( 1.6 + 2.0 * h ) + h2, cy = mod( floor( q ), 61.0 ); q = fract( q );\n' +
      '    float on = step( hash1( id * 1.7 + cy * 13.0 ), 0.15 + 0.45 * ln ), w = 0.06 + 0.08 * h2;\n' +
      '    float line = on * ( 1.0 - smoothstep( w * 0.5, w, abs( fract( s ) - 0.5 ) ) ) * smoothstep( 0.0, 0.5, q ) * ( 1.0 - smoothstep( 0.55, 0.7, q ) );\n' +
      '    d = mix( d, vec3( 1.0 ), line * smoothstep( 0.58, 0.85, sr / ( 0.5 * sqrt( uAspect * uAspect + 1.0 ) ) ) * 0.4 * ln ); }\n' +
      '  if ( uScope > 0.0 ) { float r = length( ( vUv - 0.5 ) * vec2( uAspect, 1.0 ) ) / 0.46;\n' +
      '    d *= mix( 1.0, ( 1.0 - smoothstep( 0.97, 1.0, r ) ) * ( 1.0 - 0.4 * smoothstep( 0.7, 1.0, r ) ), uScope ); }\n' +
      '  gl_FragColor = vec4( d, 1.0 );\n' +
      '  #include <colorspace_fragment>\n' +
      '}',
      {
        tScene: { value: null }, tGlow: { value: null },
        uDiffusion: { value: 0.1 }, uBloom: { value: 0.55 }, uThreshold: { value: 0.75 },
        uSat: { value: 1.06 }, uVignette: { value: 0.42 }, uContrast: { value: 0.32 },
        tDepth: { value: null }, uPx: { value: new THREE.Vector2() }, uLogFar: { value: 1 }, uInk: { value: new THREE.Color(0.1, 0.11, 0.18) }, uInkAmt: { value: 0.7 }, uInkEdge: { value: 0.006 }, uInkPx: { value: 1.5 },
        uLift: { value: new THREE.Vector3(-0.01, 0.0, 0.03) }, uGain: { value: new THREE.Vector3(0.02, 0.008, -0.022) },
        uShaft: { value: 0 }, uSunUv: { value: new THREE.Vector2() }, uSunCol: { value: new THREE.Color() }, uGrade: { value: new THREE.Vector3(1, 1, 1) }, uGradeSat: { value: 1 },
        uAO: { value: 0 }, uScope: { value: 0 }, uAspect: { value: 1 }, uSpeed: { value: 0 }, uTime: { value: 0 },
        uZone: { value: new THREE.Vector4() }, uZoneRay: { value: new THREE.Vector4() }, uZoneCam: { value: new THREE.Vector2() }, uZoneFwd: { value: new THREE.Vector2() },
      },
      { toneMapped: true },
      { tScene: 'vs', tDepth: 'vs', tGlow: 'vq' },
    );
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.final);
    this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quad);
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  /** W by H: the full drawing buffer the targets keep; scale: the share of it the scene draws at (a viewport). */
  setSize(W, H, scale = 1) {
    this.scale = scale;
    const QW = Math.max(1, Math.ceil(W / 4)), QH = Math.max(1, Math.ceil(H / 4));
    if (this.full.x !== W || this.full.y !== H) {
      this.full.set(W, H);
      this.scene.setSize(W, H);
      this.a.setSize(QW, QH);
      this.b.setSize(QW, QH);
    }
    const w = Math.max(1, Math.min(W, Math.round(W * scale))), h = Math.max(1, Math.min(H, Math.round(H * scale)));
    const qw = Math.max(1, Math.min(QW, Math.round(w / 4))), qh = Math.max(1, Math.min(QH, Math.round(h / 4)));
    this.scene.viewport.set(0, 0, w, h);
    for (const t of [this.a, this.b]) t.viewport.set(0, 0, qw, qh);
    const V = this.view;
    V.uView.value.set(w / W, h / H);
    V.uViewQ.value.set(qw / QW, qh / QH);
    V.uTexel.value.set(1 / W, 1 / H);
    V.uTexelQ.value.set(1 / QW, 1 / QH);
    this.down.uniforms.uPx.value.set(1 / w, 1 / h);
    this.final.uniforms.uPx.value.set(1 / w, 1 / h);
    this.final.uniforms.uAspect.value = w / h;
    this.final.uniforms.uInkPx.value = Math.max(1, 1.5 * scale);
    this.blur.uniforms.uDir.value.set(1 / qw, 0);
  }

  run(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  render(scene, camera) {
    const r = this.renderer;
    this.final.uniforms.uAO.value = QUALITY.ao >= 2 ? this.ssao : 0;
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    const U = this.final.uniforms, A = POST_ATMOS;
    U.uBloom.value = this.bloom * A.bloom;
    U.uGrade.value.copy(A.grade);
    U.uGradeSat.value = A.sat;
    U.uShaft.value = 0;
    if (A.shaft > 0 && camera.getWorldDirection(this.sun).dot(A.sunDir) > 0.2) {
      const p = this.sun.copy(camera.position).addScaledVector(A.sunDir, 1000).project(camera), edge = Math.max(Math.abs(p.x), Math.abs(p.y));
      U.uShaft.value = A.shaft * (1 - Math.min(1, Math.max(0, (edge - 1) / 0.6)));
      U.uSunUv.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
      U.uSunCol.value.copy(A.sunCol);
    }
    const lite = !QUALITY.post && [U.uBloom.value, U.uDiffusion.value, U.uAO.value];
    if (lite) U.uBloom.value = U.uDiffusion.value = U.uAO.value = 0;
    else this.glow();
    U.tScene.value = this.scene.texture;
    U.tGlow.value = this.a.texture;
    U.tDepth.value = this.scene.depthTexture;
    U.uLogFar.value = Math.log2(camera.far + 1);
    if (this.zoneAmt > 0) this.aimZone(camera);
    this.run(this.final, null);
    if (lite) [U.uBloom.value, U.uDiffusion.value, U.uAO.value] = lite;
  }

  /** Greys the world outside the circle of zone ({ x, z, r }, or null for none), fading over ZONE_FADE s. */
  fightZone(zone, dt) {
    if (zone) this.zoneAt = zone;
    this.zoneAmt = Math.max(0, Math.min(1, this.zoneAmt + (zone ? dt : -dt) / ZONE_FADE));
    const z = this.zoneAt, U = this.final.uniforms.uZone.value;
    if (z) U.set(z.x, z.z, z.r, this.zoneAmt);
    else U.w = 0;
    if (!this.zoneAmt) this.zoneAt = null;
  }

  aimZone(camera) {
    const U = this.final.uniforms, m = camera.matrixWorld.elements;
    const ty = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom, tx = ty * camera.aspect;
    U.uZoneCam.value.set(m[12], m[14]);
    U.uZoneFwd.value.set(-m[8], -m[10]);
    U.uZoneRay.value.set(m[0] * tx, m[2] * tx, m[4] * ty, m[6] * ty);
  }

  glow() {
    this.down.uniforms.tSrc.value = this.scene.texture;
    this.down.uniforms.tDepth.value = this.scene.depthTexture;
    this.run(this.down, this.a);
    const qw = this.a.viewport.z, qh = this.a.viewport.w;
    this.blur.uniforms.tSrc.value = this.a.texture;
    this.blur.uniforms.uDir.value.set(this.scale / qw, 0);
    this.run(this.blur, this.b);
    this.blur.uniforms.tSrc.value = this.b.texture;
    this.blur.uniforms.uDir.value.set(0, this.scale / qh);
    this.run(this.blur, this.a);
  }
}
