import * as THREE from 'three';
import { paintMaterial, PAINT } from '../render/paint.js';
import { GLASS, GLASS_GLSL } from '../render/glass.js';
import { WEATHERING, WEATHER_DECL } from '../render/weathering.js';
import { SKIN, SKIN_GLSL } from '../render/skins.js';
import { SKIN_STEP } from './materialdata.js';

export const FACADE_STYLES = { standard: 0, modern: 1, glass: 2, gothic: 3, timber: 4, house: 5 };
export const FLAG = { storefront: 1, alt: 2, shutters: 4, pairs: 8 };

const VERT_DECL = [
  'attribute vec2 aWall;',
  'attribute vec4 aFacade;',
  'attribute vec2 aSeed;',
  'varying vec2 vWall;',
  'flat varying vec4 vFac;',
  'flat varying vec2 vSeed;',
].join('\n');

const FRAG_DECL = [
  'varying vec2 vWall;',
  'flat varying vec4 vFac;',
  'flat varying vec2 vSeed;',
  'uniform float uGlow;',
  'uniform float uFacTex;',
  SKIN_GLSL,
  'uniform sampler2D uCurtainTex;',
  'uniform vec2 uCurtainTile;',
  'float facBrick = 0.0;',
  'float facBH = 0.0;',
  'vec2 facDh = vec2( 0.0 );',
  'float facGlass = 0.0;',
  'float facPane = 0.0;',
  'float facPaneH = 0.0;',
  'vec4 facWinR = vec4( 0.0 );',
  'float facLit = 0.0;',
  'vec3 facLitCol = vec3( 1.0 );',
  'vec3 facRay = vec3( 0.0, 0.0, 1.0 );',
  'vec3 facRoom = vec3( 0.0 );',
  'uniform vec3 uRoomDay;',
  'uniform vec3 uRoomNight;',
  'float fHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }',
  'float fBox( vec2 p, vec2 lo, vec2 hi, vec2 w ) {',
  '  vec2 a = smoothstep( lo - w, lo + w, p ) * ( 1.0 - smoothstep( hi - w, hi + w, p ) );',
  '  return a.x * a.y;',
  '}',
  'float fGrid( float x, float period, float hw, float w ) {',
  '  float f = fract( x / period );',
  '  return 1.0 - smoothstep( hw - w, hw + w, min( f, 1.0 - f ) * period );',
  '}',
  'float fBit( float flag, float b ) { return mod( floor( flag / b ), 2.0 ); }',
  WEATHER_DECL,
  'float fNoise( vec2 p ) {',
  '  vec2 i = floor( p ), f = fract( p );',
  '  f = f * f * ( 3.0 - 2.0 * f );',
  '  return mix( mix( fHash( i ), fHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( fHash( i + vec2( 0.0, 1.0 ) ), fHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );',
  '}',
  'float fLancet( vec2 q, float hw, float sill, float spring, float aa ) {',
  '  float dRect = max( abs( q.x ) - hw, sill - q.y );',
  '  float dArch = max( length( vec2( q.x + hw, q.y - spring ) ), length( vec2( q.x - hw, q.y - spring ) ) ) - 2.0 * hw;',
  '  float d = q.y < spring ? dRect : max( dArch, abs( q.x ) - hw );',
  '  return d;',
  '}',
  'vec3 fGlassCol( float t, float h ) {',
  '  return mix( vec3( 0.09, 0.12, 0.15 ), vec3( 0.2, 0.26, 0.31 ), t ) * ( 0.8 + 0.4 * h );',
  '}',
  'vec4 fRoom( vec2 q, float hw, float fh, float h ) {',
  '  vec3 r = facRay;',
  '  if ( r.z < 0.05 ) return vec4( 0.0 );',
  '  r.x = abs( r.x ) < 1e-4 ? 1e-4 : r.x;',
  '  r.y = abs( r.y ) < 1e-4 ? 1e-4 : r.y;',
  '  float D = 3.2 + 3.0 * h;',
  '  float tx = ( ( r.x > 0.0 ? hw : -hw ) - q.x ) / r.x;',
  '  float ty = ( ( r.y > 0.0 ? fh - 0.05 : 0.05 ) - q.y ) / r.y;',
  '  float tz = D / r.z;',
  '  float t = min( tx, min( ty, tz ) );',
  '  vec3 p = vec3( q, 0.0 ) + r * t;',
  '  vec3 wall = fract( h * 7.0 ) < 0.5 ? vec3( 0.78, 0.76, 0.7 ) : vec3( 0.62, 0.68, 0.72 );',
  '  vec3 c = wall * 0.75;',
  '  float e = 0.65;',
  '  if ( t == tz ) {',
  '    c = wall * 0.9;',
  '    e = 0.75;',
  '    float shelf = step( 0.55, h ) * step( abs( p.x ), hw * 0.7 ) * step( p.y, 1.9 ) * step( 0.2, p.y );',
  '    float board = step( h, 0.3 ) * step( abs( p.x ), hw * 0.55 ) * step( 1.0, p.y ) * step( p.y, 1.9 );',
  '    c = mix( c, vec3( 0.3, 0.23, 0.17 ) * ( 0.8 + 0.4 * step( 0.5, fract( p.y / 0.42 ) ) ), shelf );',
  '    c = mix( c, vec3( 0.9, 0.92, 0.9 ), board );',
  '  } else if ( t == ty && r.y > 0.0 ) {',
  '    c = vec3( 0.86 );',
  '    e = 1.0 + 1.6 * ( 1.0 - smoothstep( 0.15, 0.6, length( vec2( p.x / max( hw, 0.5 ), ( p.z - D * 0.5 ) / D ) ) ) );',
  '  } else if ( t == ty ) {',
  '    c = fract( h * 3.0 ) < 0.5 ? vec3( 0.36, 0.3, 0.24 ) : vec3( 0.3, 0.32, 0.34 );',
  '    e = 0.5;',
  '  }',
  '  float fade = mix( 1.0, 0.55, clamp( p.z / D, 0.0, 1.0 ) );',
  '  c *= fade;',
  '  e *= fade;',
  '  float tc = D * ( 0.35 + 0.3 * fract( h * 5.0 ) ) / r.z;',
  '  if ( tc < t ) {',
  '    vec3 s = vec3( q, 0.0 ) + r * tc;',
  '    float dx = s.x - ( fract( h * 11.0 ) - 0.5 ) * hw;',
  '    float desk = step( abs( dx ), 0.6 ) * step( 0.68, s.y ) * step( s.y, 0.76 );',
  '    float legs = step( abs( abs( dx ) - 0.55 ), 0.035 ) * step( s.y, 0.7 );',
  '    float chair = step( abs( dx - 0.2 ), 0.2 ) * step( 0.45, s.y ) * step( s.y, 1.0 ) * step( 0.4, fract( h * 17.0 ) );',
  '    float lamp = step( abs( dx + 0.3 ), 0.09 ) * step( 0.76, s.y ) * step( s.y, 1.15 ) * step( 0.6, fract( h * 23.0 ) );',
  '    float sil = max( max( desk, legs ), chair );',
  '    c = mix( c, vec3( 0.1, 0.09, 0.08 ), sil );',
  '    e = mix( e, 0.12, sil );',
  '    c = mix( c, vec3( 1.0, 0.86, 0.6 ), lamp );',
  '    e = mix( e, 2.5, lamp );',
  '  }',
  '  return vec4( c, e );',
  '}',
  'void facade( inout vec3 col ) {',
  '  vec2 p = vWall;',
  '  vec2 w = max( fwidth( p ), vec2( 1e-4 ) ) * 0.75;',
  '  float detail = 1.0 - smoothstep( 0.025, 0.09, max( w.x, w.y ) );',
  '  float bay = vFac.x, fh = vFac.y, gh = vFac.z, top = vFac.w;',
  '  float seed = vSeed.x, flag = vSeed.y;',
  '  float alt = fBit( flag, 2.0 );',
  '  #if FAC == 3',
  '  if ( facBrick < 0.5 ) {',
  '    float rh = 0.42, row = floor( p.y / rh );',
  '    float bw = 0.75 + 0.35 * fHash( vec2( row, seed ) );',
  '    float bu = p.x / bw + fHash( vec2( row * 1.7, seed + 2.0 ) );',
  '    float tint = fHash( vec2( floor( bu ), row ) + seed );',
  '    float joint = max( fGrid( p.y, rh, 0.018, w.y ), fGrid( bu, 1.0, 0.018 / bw, w.x / bw ) );',
  '    col *= mix( 1.0, mix( 0.84, 1.08, tint ), detail ) * mix( 1.0, 0.74, joint * detail );',
  '  }',
  '  #elif FAC == 0',
  '  if ( facBrick < 0.5 ) if ( alt > 0.5 ) {',
  '    float rh = 0.077, row = floor( p.y / rh );',
  '    float bu = p.x / 0.24 + mod( row, 2.0 ) * 0.5;',
  '    float tint = fHash( vec2( floor( bu ), row ) + seed );',
  '    float joint = max( fGrid( p.y, rh, 0.006, w.y ), fGrid( bu, 1.0, 0.025, w.x / 0.24 ) );',
  '    float d2 = 1.0 - smoothstep( 0.008, 0.03, max( w.x, w.y ) );',
  '    col *= mix( 1.0, mix( 0.86, 1.1, tint ), d2 ) * mix( 1.0, 1.25, joint * d2 );',
  '  } else {',
  '    col *= mix( 1.0, 0.95 + 0.07 * fHash( floor( p / vec2( 1.5, 1.2 ) ) + seed ), detail );',
  '    col *= 1.0 - 0.12 * fGrid( p.x, 1.5, 0.01, w.x ) * detail;',
  '  }',
  '  #elif FAC == 1',
  '  if ( facBrick < 0.5 ) col *= 1.0 - ( 0.05 * fGrid( p.y, 0.6, 0.012, w.y ) + 0.1 * fGrid( p.x, 2.4, 0.012, w.x ) ) * detail;',
  '  if ( facBrick < 0.5 ) col *= mix( 1.0, 0.96 + 0.05 * fHash( floor( p / vec2( 2.4, 1.2 ) ) + seed ), detail );',
  '  #elif FAC == 4',
  '  if ( facBrick < 0.5 ) {',
  '    float bi = floor( p.x / 0.16 );',
  '    col *= mix( 1.0, 0.88 + 0.2 * fHash( vec2( bi, floor( p.y / 2.8 ) ) + seed ), detail );',
  '    col *= 1.0 - 0.18 * fGrid( p.x, 0.16, 0.006, w.x ) * detail;',
  '  }',
  '  #elif FAC == 5',
  '  if ( facBrick < 0.5 ) {',
  '    float f = fract( p.y / 0.19 );',
  '    col *= mix( 1.0, mix( 0.74, 1.0, smoothstep( 0.0, 0.22, f ) ), detail );',
  '  }',
  '  #endif',
  '  float wk = uWeather.x * ( 1.0 - smoothstep( 0.15, 0.5, max( w.x, w.y ) ) );',
  '  if ( wk > 0.0 ) {',
  '    float base = 1.0 - smoothstep( 0.0, 0.4 + 0.3 * fNoise( vec2( p.x * 0.7, seed * 9.0 ) ), p.y );',
  '    float streak = fNoise( vec2( p.x * 9.0, p.y * 0.2 + seed * 3.0 ) ) * fNoise( vec2( p.x * 1.3 + 4.0, seed * 5.0 ) );',
  '    float drip = exp( -abs( top - p.y ) / 3.0 ) * smoothstep( 0.2, 0.6, streak );',
  '    col *= 1.0 - wk * ( 0.24 * base + 0.22 * drip );',
  '  }',
  '  if ( bay < 0.01 || p.y > top ) return;',
  '  float ground = step( p.y, gh );',
  '  float fi = ground > 0.5 ? 0.0 : floor( ( p.y - gh ) / fh ) + 1.0;',
  '  float fb = ground > 0.5 ? 0.0 : gh + ( fi - 1.0 ) * fh;',
  '  float fH = ground > 0.5 ? gh : fh;',
  '  if ( fb + fH > top + 0.7 ) return;',
  '  float py = p.y - fb;',
  '  float ci = floor( p.x / bay );',
  '  float px = p.x - ( ci + 0.5 ) * bay;',
  '  vec2 q = vec2( px, py );',
  '  float h1 = fHash( vec2( ci, fi ) + seed * 7.13 );',
  '  float h2 = fHash( vec2( fi, ci ) + seed * 3.71 + 11.0 );',
  '  float lit = step( h1, ground > 0.5 ? 0.45 : 0.3 ) * ( 0.65 + 0.35 * fract( h1 * 17.0 ) );',
  '  facPaneH = fract( h1 * 31.7 + h2 + step( 0.0, px ) * 0.37 );',
  '  facLitCol = h2 < 0.15 ? vec3( 0.8, 0.88, 1.0 ) : mix( vec3( 1.0, 0.78, 0.48 ), vec3( 1.0, 0.92, 0.76 ), h2 );',
  '  vec3 frame = vec3( 0.9, 0.9, 0.87 );',
  '  vec3 glass = fGlassCol( 0.5, h2 );',
  '  float store = fBit( flag, 1.0 ) * ground * step( 2.8, gh );',
  '  #if FAC == 2',
  '  {',
  '    float span = py / fH;',
  '    float spand = 1.0 - smoothstep( 0.9 - w.y, 0.9 + w.y, py );',
  '    spand *= 1.0 - store;',
  '    vec3 g = fGlassCol( span, h2 * 0.5 + 0.25 ) * vec3( 0.85, 1.05, 1.08 );',
  '    vec4 room = fRoom( q, bay * 0.5, fH, fract( h1 * 13.0 + h2 ) );',
  '    float rmv = ( 1.0 - smoothstep( 0.05, 0.2, max( w.x, w.y ) ) ) * step( 0.01, room.a );',
  '    facRoom = room.rgb * room.a * rmv * mix( uRoomDay, uRoomNight * ( step( h1, 0.85 ) * ( 0.8 + 0.4 * fract( h1 * 17.0 ) ) + 0.06 ), uGlow );',
  '    vec3 sp = mix( col * 0.42, vec3( 0.16, 0.24, 0.27 ), 0.6 );',
  '    float mull = max( fGrid( px, bay * 0.5, 0.035, w.x ), max( fGrid( py, fH, 0.05, w.y ), 1.0 - smoothstep( 0.86 - w.y, 0.86 + w.y, abs( py - 0.88 ) * 20.0 ) ) );',
  '    vec3 c = mix( g, sp, spand );',
  '    c = mix( c, col * 0.82, mull );',
  '    facGlass = ( 1.0 - spand * 0.6 ) * ( 1.0 - mull );',
  '    facPane = ( 1.0 - spand ) * ( 1.0 - mull );',
  '    facLit *= 1.0 - rmv;',
  '    facWinR = vec4( ( ci + ( px > 0.0 ? 0.75 : 0.25 ) ) * bay, bay * 0.25 - 0.05, fb + ( store > 0.5 ? 0.05 : 0.95 ), fb + fH - 0.08 );',
  '    facLit = lit * ( 1.0 - spand ) * ( 1.0 - mull );',
  '    col = c;',
  '    return;',
  '  }',
  '  #elif FAC == 3',
  '  {',
  '    float hw = min( 0.34, bay * 0.11 ), gap = 0.13;',
  '    float sill = ground > 0.5 ? 1.1 : 0.85;',
  '    float spring = max( sill + 0.8, min( fH - 1.15, sill + 2.1 ) );',
  '    float d = min( fLancet( q - vec2( -hw - gap, 0.0 ), hw, sill, spring, w.x ), fLancet( q - vec2( hw + gap, 0.0 ), hw, sill, spring, w.x ) );',
  '    float aa = max( w.x, w.y );',
  '    float win = 1.0 - smoothstep( -aa, aa, d );',
  '    float hood = ( 1.0 - smoothstep( -aa, aa, d - 0.09 ) ) * ( 1.0 - win );',
  '    float reveal = ( 1.0 - smoothstep( -aa, aa, d + 0.07 ) );',
  '    float tran = fBox( q, vec2( -1.0, sill + ( spring - sill ) * 0.55 ), vec2( 1.0, sill + ( spring - sill ) * 0.55 + 0.06 ), w );',
  '    float lead = max( fGrid( q.x + q.y, 0.32, 0.008, w.x ), fGrid( q.x - q.y, 0.32, 0.008, w.x ) ) * detail * 0.5;',
  '    float string = fBox( q, vec2( -bay, -0.02 ), vec2( bay, 0.16 ), w ) * step( 0.5, fi );',
  '    float sillBand = fBox( q, vec2( -hw * 2.0 - gap - 0.1, sill - 0.12 ), vec2( hw * 2.0 + gap + 0.1, sill ), w );',
  '    vec3 stone = col * 1.12;',
  '    vec3 g = mix( fGlassCol( ( q.y - sill ) / ( spring - sill + hw ), h2 ) * vec3( 1.0, 0.96, 0.9 ), col * 0.5, lead );',
  '    vec3 c = col;',
  '    c = mix( c, stone, max( hood, max( string, sillBand ) ) );',
  '    c = mix( c, col * 0.55, win * ( 1.0 - reveal ) );',
  '    c = mix( c, g, win * reveal );',
  '    c = mix( c, stone, tran * win );',
  '    facGlass = win * reveal * ( 1.0 - tran ) * 0.6;',
  '    facPane = win * reveal * ( 1.0 - tran );',
  '    facWinR = vec4( ( ci + 0.5 ) * bay, hw * 2.0 + gap, fb + sill, fb + spring + 1.732 * hw );',
  '    facLit = lit * win * reveal * ( 1.0 - tran ) * ( 1.0 - lead );',
  '    col = c;',
  '    return;',
  '  }',
  '  #else',
  '  {',
  '    vec2 lo, hi;',
  '    float rv = 0.1, mull = 0.0, trimW = 0.0;',
  '    vec3 rev = col * 0.6;',
  '    #if FAC == 1',
  '    if ( alt > 0.5 ) { float ww = bay * 0.62; lo = vec2( -ww * 0.5, 0.75 ); hi = vec2( ww * 0.5, min( fH - 0.55, 2.9 ) ); rv = 0.2; }',
  '    else { lo = vec2( -bay, 0.95 ); hi = vec2( bay, max( 1.9, fH - 0.5 ) ); rv = 0.16; }',
  '    frame = vec3( 0.32, 0.34, 0.36 );',
  '    #elif FAC == 4',
  '    float ww = min( 1.4, bay * 0.45 );',
  '    lo = vec2( -ww * 0.5, 0.6 ); hi = vec2( ww * 0.5, max( 1.9, fH - 0.45 ) );',
  '    frame = vec3( 0.22, 0.23, 0.24 );',
  '    #elif FAC == 5',
  '    float ww = 0.9 + 0.5 * fract( seed * 3.1 );',
  '    if ( h2 > 0.78 && ground < 0.5 ) return;',
  '    if ( fBit( flag, 8.0 ) > 0.5 && bay > ww * 2.3 ) { ww *= 0.8; q.x = abs( q.x ) - ww * 0.58; }',
  '    lo = vec2( -ww * 0.5, 0.9 ); hi = vec2( ww * 0.5, min( fH - 0.45, 2.45 ) );',
  '    rv = 0.06; trimW = 0.11;',
  '    frame = vec3( 0.95, 0.94, 0.9 );',
  '    #else',
  '    float ww = bay * ( 0.42 + 0.22 * fract( seed * 5.3 ) );',
  '    lo = vec2( -ww * 0.5, 0.9 ); hi = vec2( ww * 0.5, max( 1.9, min( fH - 0.6, 3.2 ) ) );',
  '    trimW = alt > 0.5 ? 0.0 : 0.06;',
  '    #endif',
  '    if ( store > 0.5 ) { lo = vec2( -bay * 0.5 + 0.14, 0.4 ); hi = vec2( bay * 0.5 - 0.14, gh - 0.5 ); rv = 0.12; }',
  '    float open = fBox( q, lo, hi, w );',
  '    if ( wk > 0.0 && store < 0.5 ) {',
  '      float under = step( q.y, lo.y - 0.08 ) * ( 1.0 - smoothstep( ( hi.x - lo.x ) * 0.4, ( hi.x - lo.x ) * 0.5, abs( q.x ) ) );',
  '      float run = exp( -( lo.y - q.y ) / 1.2 ) * smoothstep( 0.25, 0.65, fNoise( vec2( q.x * 9.0 + ci * 3.1, q.y * 0.4 + fi ) ) );',
  '      col *= 1.0 - 0.26 * wk * under * run;',
  '    }',
  '    vec2 glo = lo + vec2( rv * 0.7, 0.04 ), ghi = hi - vec2( 0.0, rv );',
  '    float pane = fBox( q, glo, ghi, w );',
  '    float t = ( q.y - glo.y ) / max( ghi.y - glo.y, 0.1 );',
  '    #if FAC == 1',
  '    mull = alt > 0.5 ? fGrid( q.x, ( ghi.x - glo.x ) * 0.5, 0.025, w.x ) : fGrid( p.x, bay * 0.5, 0.03, w.x );',
  '    #elif FAC == 5',
  '    mull = max( fBox( q, vec2( glo.x, mix( glo.y, ghi.y, 0.5 ) - 0.03 ), vec2( ghi.x, mix( glo.y, ghi.y, 0.5 ) + 0.03 ), w ), fBit( flag, 2.0 ) * fGrid( q.x, ( ghi.x - glo.x ) * 0.5, 0.015, w.x ) );',
  '    #else',
  '    mull = max( fGrid( q.x, max( ( ghi.x - glo.x ) * 0.5, 0.01 ), 0.03, w.x ) * step( 1.0, ghi.x - glo.x ), fBox( q, vec2( glo.x, mix( glo.y, ghi.y, 0.68 ) - 0.03 ), vec2( ghi.x, mix( glo.y, ghi.y, 0.68 ) + 0.03 ), w ) );',
  '    #endif',
  '    if ( store > 0.5 ) mull = max( fGrid( q.x, ( ghi.x - glo.x ) * 0.5, 0.035, w.x ), fBox( q, vec2( glo.x, 2.55 ), vec2( ghi.x, 2.62 ), w ) );',
  '    mull *= pane;',
  '    float edge = pane * ( 1.0 - fBox( q, glo + 0.045, ghi - 0.045, w ) );',
  '    float trim = trimW > 0.0 ? fBox( q, lo - trimW, hi + vec2( trimW, trimW * 1.4 ), w ) * ( 1.0 - open ) : 0.0;',
  '    float sill = fBox( q, vec2( lo.x - 0.09, lo.y - 0.08 ), vec2( hi.x + 0.09, lo.y + 0.01 ), w ) * ( 1.0 - store );',
  '    float drop = fBox( q, vec2( lo.x - 0.09, lo.y - 0.2 ), vec2( hi.x + 0.09, lo.y - 0.08 ), w ) * ( 1.0 - store ) * detail;',
  '    float blind = step( h2, 0.28 ) * step( 1.0 - 0.25 - h1 * 0.3, t );',
  '    vec3 g = fGlassCol( t, h2 );',
  '    vec4 room = fRoom( q, bay * 0.5, fH, fract( h1 * 13.0 + h2 ) );',
  '    float rmv = ( 1.0 - smoothstep( 0.05, 0.2, max( w.x, w.y ) ) ) * step( 0.01, room.a );',
  '    facRoom = room.rgb * room.a * rmv * mix( uRoomDay, uRoomNight * ( step( h1, 0.85 ) * ( 0.8 + 0.4 * fract( h1 * 17.0 ) ) + 0.06 ), uGlow );',
  '    if ( store > 0.5 ) g = mix( g, vec3( 0.36, 0.33, 0.3 ), 0.25 );',
  '    g = mix( g, vec3( 0.78, 0.74, 0.66 ), blind * 0.85 );',
  '    vec3 c = col;',
  '    #if FAC == 5',
  '    if ( fBit( flag, 4.0 ) > 0.5 ) {',
  '      float sw = ( hi.x - lo.x ) * 0.42;',
  '      float sh = max( fBox( q, vec2( lo.x - trimW - sw, lo.y ), vec2( lo.x - trimW - 0.02, hi.y ), w ), fBox( q, vec2( hi.x + trimW + 0.02, lo.y ), vec2( hi.x + trimW + sw, hi.y ), w ) );',
  '      vec3 shc = fract( seed * 7.7 ) < 0.5 ? vec3( 0.16, 0.24, 0.2 ) : vec3( 0.13, 0.14, 0.16 );',
  '      c = mix( c, shc * ( 1.0 - 0.25 * fGrid( q.y, 0.09, 0.012, w.y ) * detail ), sh );',
  '    }',
  '    #endif',
  '    c = mix( c, c * 0.75, drop );',
  '    c = mix( c, frame, max( trim, sill ) );',
  '    c = mix( c, rev, open );',
  '    c = mix( c, g, pane );',
  '    c = mix( c, frame, max( mull, edge ) );',
  '    facGlass = pane * ( 1.0 - max( mull, edge ) ) * ( 1.0 - blind );',
  '    facPane = pane * ( 1.0 - max( mull, edge ) );',
  '    facLit *= 1.0 - rmv;',
  '    facWinR = vec4( ( ci + 0.5 ) * bay, min( hi.x, bay * 0.5 - 0.12 ), fb + lo.y, fb + hi.y );',
  '    facLit = lit * pane * ( 1.0 - max( mull, edge ) );',
  '    col = c;',
  '  }',
  '  #endif',
  '}',
].join('\n');

const EMIT = [
  '#include <emissivemap_fragment>',
  '{',
  '  vec3 nw = normalize( inverseTransformDirection( normal, viewMatrix ) );',
  '  vec3 vw = normalize( vPaintPos - cameraPosition );',
  '  vec3 rw = reflect( vw, nw );',
  '  float fres = 0.25 + 0.75 * pow( 1.0 - saturate( dot( -vw, nw ) ), 3.0 );',
  '  vec3 refl = uGlass.x > 0.5 ? glassEnv( rw, facPaneH ) : mix( vec3( 0.06, 0.07, 0.08 ), uSkyTint, smoothstep( -0.05, 0.3, rw.y ) );',
  '  totalEmissiveRadiance += refl * fres * facGlass * ( 0.45 + 0.3 * uGlass.x ) * ( 1.0 - uGlow * 0.7 );',
  '  totalEmissiveRadiance += facLitCol * facLit * uGlow;',
  '  totalEmissiveRadiance += facRoom * facPane * ( 1.0 - ( 0.55 + 0.4 * fres ) * ( 1.0 - uGlow ) * uGlass.x );',
  '}',
].join('\n');

export function facadeWindows(fac, len) {
  const n = Math.floor(len / fac.bay);
  if (fac.plain || n < 1) return [];
  const bay = len / n, { gh, fh, top, seed, flag, style } = fac;
  const store = (flag & FLAG.storefront) && gh >= 2.8, alt = flag & FLAG.alt;
  const floors = gh <= top + 0.7 ? [[0, gh, true]] : [];
  for (let fi = 1; fh > 0; fi++) {
    const fb = gh + (fi - 1) * fh;
    if (fb > top || fb + fh > top + 0.7) break;
    floors.push([fb, fh, false]);
  }
  const out = [];
  for (const [fb, fH, ground] of floors) {
    const st = ground && store;
    for (let ci = 0; ci < n; ci++) {
      const cx = (ci + 0.5) * bay;
      if (style === 'glass') {
        for (const h of [0.25, 0.75]) out.push({ cx: (ci + h) * bay, hw: bay * 0.25 - 0.05, ya: fb + (st ? 0.05 : 0.95), yb: fb + fH - 0.08 });
        continue;
      }
      if (style === 'gothic') {
        const hw = Math.min(0.34, bay * 0.11), sill = ground ? 1.1 : 0.85, spring = Math.max(sill + 0.8, Math.min(fH - 1.15, sill + 2.1));
        out.push({ cx, hw: hw * 2 + 0.13, ya: fb + sill, yb: fb + spring + 1.732 * hw });
        continue;
      }
      let hx, lo, hi;
      if (style === 'modern' && alt) [hx, lo, hi] = [bay * 0.31, 0.75, Math.min(fH - 0.55, 2.9)];
      else if (style === 'modern') [hx, lo, hi] = [bay, 0.95, Math.max(1.9, fH - 0.5)];
      else if (style === 'timber') [hx, lo, hi] = [Math.min(1.4, bay * 0.45) / 2, 0.6, Math.max(1.9, fH - 0.45)];
      else [hx, lo, hi] = [bay * (0.42 + 0.22 * (seed * 5.3 - Math.floor(seed * 5.3))) / 2, 0.9, Math.max(1.9, Math.min(fH - 0.6, 3.2))];
      if (st) [hx, lo, hi] = [bay * 0.5 - 0.14, 0.4, gh - 0.5];
      out.push({ cx, hw: Math.min(hx, bay * 0.5 - 0.12), ya: fb + lo, yb: fb + hi });
    }
  }
  return fac.pod ? out.filter((w) => w.yb <= fac.pod + 0.01) : out;
}

export const GLOW = { value: 0 };
export const ROOM = { uRoomDay: { value: new THREE.Vector3(0.54, 0.6, 0.66) }, uRoomNight: { value: new THREE.Vector3(1.36, 1.12, 0.82) } };

export const GROUNDED = {
  uFacTex: PAINT.uTexOn,
  uCurtainTex: { value: null },
  uCurtainTile: { value: new THREE.Vector2(1, 1) },
};

const COLOR = [
  '#include <color_fragment>',
  '{',
  '  vec3 nw = normalize( ( vec4( vNormal, 0.0 ) * viewMatrix ).xyz );',
  '  vec3 vw = normalize( vPaintPos - cameraPosition );',
  '  vec2 tc = vec2( -nw.z, nw.x );',
  '  vec3 ex = dFdx( vPaintPos ), ey = dFdy( vPaintPos );',
  '  float sg = dot( ex.xz, tc ) * dFdx( vWall.x ) + dot( ey.xz, tc ) * dFdy( vWall.x ) < 0.0 ? -1.0 : 1.0;',
  '  facRay = vec3( dot( vw.xz, tc ) * sg, vw.y, -dot( vw, nw ) );',
  '}',
  '{',
  '  float skin = floor( vSeed.y / ' + SKIN_STEP.toFixed(1) + ' + 0.01 );',
  '  if ( uFacTex > 0.5 && skin > 0.5 ) {',
  '    vec4 st = skinSample( skin, vWall );',
  '    diffuseColor.rgb *= st.rgb;',
  '    facBrick = 1.0;',
  '    facBH = st.a * 0.03;',
  '  }',
  '}',
  'facade( diffuseColor.rgb );',
  '#if FAC == 2',
  'if ( uFacTex > 0.5 ) {',
  '  vec4 ct = texture2D( uCurtainTex, vWall / uCurtainTile );',
  '  float pane = step( 0.05, facGlass );',
  '  diffuseColor.rgb = mix( diffuseColor.rgb, pow( ct.rgb, vec3( 2.2 ) ), 0.7 * pane );',
  '  facBH = ct.a * 0.02 * pane;',
  '}',
  '#endif',
  'facDh = vec2( dFdx( facBH ), dFdy( facBH ) );',
].join('\n');

export function facadeMaterial(style) {
  const id = FACADE_STYLES[style];
  const glassy = style === 'glass';
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: glassy ? 0.5 : 0.85, metalness: 0 }));
  mat.defines = { ...mat.defines, FAC: id };
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.uGlow = GLOW;
    Object.assign(shader.uniforms, ROOM);
    Object.assign(shader.uniforms, GROUNDED, GLASS, WEATHERING, SKIN);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_DECL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = aWall;\nvFac = aFacade;\nvSeed = aSeed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_DECL)
      .replace('void main() {', GLASS_GLSL + '\nvoid main() {')
      .replace('#include <color_fragment>', COLOR)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif ( uFacTex > 0.5 ) normal = lookBump( -vViewPosition, normal, facDh );')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.12, facGlass );')
      .replace('#include <emissivemap_fragment>', EMIT);
  };
  mat.customProgramCacheKey = () => 'paint-facade-' + id;
  return mat;
}

const SHINGLE_DECL = [
  'varying vec2 vWall;',
  'float sHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }',
].join('\n');

const SHINGLE_FRAG = [
  '#include <color_fragment>',
  '{',
  '  vec2 p = vWall;',
  '  vec2 w = max( fwidth( p ), vec2( 1e-4 ) );',
  '  float detail = 1.0 - smoothstep( 0.02, 0.08, max( w.x, w.y ) );',
  '  float row = floor( p.y / 0.26 );',
  '  float f = fract( p.y / 0.26 );',
  '  float tu = p.x / 0.4 + sHash( vec2( row, 1.3 ) );',
  '  float tint = sHash( vec2( floor( tu ), row ) );',
  '  float gap = 1.0 - smoothstep( 0.02, 0.05 + w.x * 2.5, min( fract( tu ), 1.0 - fract( tu ) ) * 0.4 );',
  '  float lip = mix( 0.62, 1.0, smoothstep( 0.0, 0.18, f ) );',
  '  diffuseColor.rgb *= mix( 1.0, mix( 0.82, 1.12, tint ) * lip * ( 1.0 - 0.35 * gap ), detail );',
  '}',
].join('\n');

export function shingleMaterial() {
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }));
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aWall;\nvarying vec2 vWall;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = aWall;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SHINGLE_DECL)
      .replace('#include <color_fragment>', SHINGLE_FRAG);
  };
  mat.customProgramCacheKey = () => 'paint-shingle';
  return mat;
}

const CUT_DECL = 'attribute vec2 aCell;\nuniform vec4 uCut;';
const CUT_BODY = '#include <begin_vertex>\nif ( aCell.x >= uCut.x && aCell.x <= uCut.z && aCell.y >= uCut.y && aCell.y <= uCut.w ) transformed = vec3( 0.0 );';

export function withCut(mat, cut, key) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (base) base(shader, renderer);
    shader.uniforms.uCut = cut;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + CUT_DECL).replace('#include <begin_vertex>', CUT_BODY);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}
