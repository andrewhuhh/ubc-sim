import * as THREE from 'three';
import { SKINS } from '../buildings/materialdata.js';

// Wall skins for the material library, baked once into one texture array (one layer per skin in
// materialdata.js SKINS). Each layer stores albedo divided by the skin's ref colour times SCALE, so a wall
// tinted ref shows the design and other colours tint it; alpha is a height for bump.
const SCALE = 0.35;

// Hash adapted from David Hoskins, "Hash without Sine" (MIT); brick clay and mortar finish adapted from
// glsl-studies construction/08 Flemish brick bond (MIT). See THIRD_PARTY_NOTICES.md.

const COMMON = `
uniform vec2 uTile;
uniform vec3 uRef;
varying vec2 vUv;
float hash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * vec3( .1031, .11369, .13787 ) );
  q += dot( q, q.yzx + 19.19 );
  return fract( ( q.x + q.y ) * q.z );
}
float pnoise( vec2 q, vec2 per ) {
  vec2 i = floor( q ), f = fract( q );
  f = f * f * ( 3. - 2. * f );
  return mix( mix( hash( mod( i, per ) ), hash( mod( i + vec2( 1., 0. ), per ) ), f.x ),
              mix( hash( mod( i + vec2( 0., 1. ), per ) ), hash( mod( i + 1., per ) ), f.x ), f.y );
}
float nz( vec2 uv, vec2 freq, vec2 shift ) {
  vec2 per = max( vec2( 1. ), floor( uTile * freq + .5 ) );
  return pnoise( uv * per + shift, per );
}
float nz( vec2 uv, float freq ) { return nz( uv, vec2( freq ), vec2( 0. ) ); }
float grain( vec2 uv, float f ) { return .58 * nz( uv, vec2( f ), vec2( 0. ) ) + .29 * nz( uv, vec2( f * 2.13 ), vec2( 7. ) ) + .13 * nz( uv, vec2( f * 4.43 ), vec2( 3. ) ); }
float sbox( vec2 p, vec2 h, float r ) { vec2 q = abs( p ) - h + r; return length( max( q, 0. ) ) + min( max( q.x, q.y ), 0. ) - r; }
float joint( float x, float hw, float aa ) { return 1. - smoothstep( hw - aa, hw + aa, x ); }
void outSkin( vec3 col, float h ) {
  vec3 lin = pow( clamp( col, 0., 1. ), vec3( 2.2 ) ) / max( pow( uRef, vec3( 2.2 ) ), vec3( 1e-3 ) );
  gl_FragColor = vec4( clamp( lin * ${SCALE.toFixed(2)}, 0., 1. ), clamp( h, 0., 1. ) );
}
`;

// Running-bond clay brick, modular courses (36 per 2.4 m), with fired tone, flashed bricks and recessed joints.
const brick = (a, b, mortar) => `
void main() {
  vec2 uv = vUv, p = uv * uTile;
  float CO = uTile.y / 36., LEN = uTile.x / 12.;
  float row = floor( p.y / CO );
  float off = .5 * LEN * mod( row, 2. );
  float cell = floor( ( p.x - off ) / LEN );
  vec2 q = p - vec2( off + ( cell + .5 ) * LEN, ( row + .5 ) * CO );
  float seed = hash( vec2( mod( cell, 12. ), row ) );
  float d = sbox( q, vec2( LEN * .5 - .006, CO * .5 - .0055 ), .004 );
  float sand = nz( uv, 160. ), coarse = grain( uv, 26. );
  vec3 col;
  float h;
  if ( d > 0. ) {
    col = ${mortar} * ( .88 + .18 * coarse );
    h = .15 + .1 * sand;
  } else {
    float fire = grain( fract( uv + seed * .37 ), 5. );
    vec3 clay = mix( ${a}, ${b}, .6 * seed + .4 * fire );
    clay *= .86 + .2 * fire + .07 * sand - .12 * smoothstep( .7, .87, coarse );
    if ( seed > .92 ) clay *= .74;
    col = clay;
    h = .6 + .4 * smoothstep( 0., .008, -d ) - .08 * smoothstep( .7, .87, coarse );
  }
  outSkin( col, h );
}`;

const BODIES = {
  'brick-red': brick('vec3( .52, .27, .19 )', 'vec3( .72, .42, .30 )', 'vec3( .70, .67, .60 )'),
  'brick-buff': brick('vec3( .70, .60, .45 )', 'vec3( .86, .76, .58 )', 'vec3( .80, .77, .70 )'),

  // Board-formed concrete: 150 mm boards with grain and staggered butt joints, tie holes on a 600 mm grid,
  // a lift line every 1.2 m and bug holes.
  'concrete-board': `
void main() {
  vec2 uv = vUv, p = uv * uTile;
  float bh = .15, row = floor( p.y / bh ), f = fract( p.y / bh );
  float bx = p.x / 2.4 + hash( vec2( row, 1. ) );
  float board = hash( vec2( mod( floor( bx ), 2. ), row ) );
  float aa = .004;
  float seam = joint( min( f, 1. - f ) * bh, .004, aa );
  float butt = joint( min( fract( bx ), 1. - fract( bx ) ) * 2.4, .004, aa );
  vec2 th = ( fract( p / .6 ) - .5 ) * .6;
  float tie = 1. - smoothstep( .011, .016, length( th ) );
  float tieRing = ( 1. - smoothstep( .02, .03, length( th ) ) ) - tie;
  float lift = joint( abs( fract( p.y / 1.2 + .5 ) - .5 ) * 1.2, .006, aa );
  float grainLine = nz( uv, vec2( .8, 40. ), vec2( board * 9. ) );
  float bug = smoothstep( .86, .92, nz( uv, 150. ) ) * smoothstep( .5, .7, nz( uv, 9. ) );
  float v = .62 + .06 * ( board - .5 ) + .07 * ( grainLine - .5 ) + .05 * ( grain( uv, 3. ) - .5 ) + .03 * ( nz( uv, 70. ) - .5 );
  v -= .08 * seam + .06 * butt + .26 * tie + .03 * tieRing + .07 * lift + .12 * bug;
  outSkin( vec3( v ) * vec3( 1.0, .985, .955 ), .55 + .2 * grainLine - .4 * seam - .5 * tie - .3 * bug );
}`,

  // Precast panels 2.4 x 1.6 m with caulked joints, light exposed aggregate and per-panel tone.
  'concrete-precast': `
void main() {
  vec2 uv = vUv, p = uv * uTile;
  vec2 size = vec2( 2.4, 1.6 ), cell = floor( p / size ), f = fract( p / size );
  float tone = hash( mod( cell, uTile / size ) + 4.2 );
  vec2 e = min( f, 1. - f ) * size;
  float caulk = joint( min( e.x, e.y ), .012, .003 );
  float chamfer = joint( min( e.x, e.y ), .03, .006 ) - caulk;
  float agg = hash( floor( p * 160. ) );
  float speck = smoothstep( .82, .95, agg ) * .07 - smoothstep( .9, .99, hash( floor( p * 160. ) + 3. ) ) * .08;
  float v = .66 + .05 * ( tone - .5 ) + .05 * ( grain( uv, 2.5 ) - .5 ) + speck + .03 * ( nz( uv, 30. ) - .5 );
  float stain = smoothstep( .3, 1., 1. - f.y ) * .04 * nz( uv, vec2( 6., .5 ), vec2( 2. ) );
  v -= .3 * caulk + .05 * chamfer + stain;
  outSkin( vec3( v ) * vec3( 1.01, 1.0, .955 ), .6 - .5 * caulk - .2 * chamfer + .06 * agg );
}`,

  // Smooth render: broad trowel blotch, fine sand and faint hairline cracks.
  stucco: `
void main() {
  vec2 uv = vUv;
  float broad = grain( uv, 1.2 ), fine = nz( uv, 120. ), mid = grain( uv, 9. );
  float w = nz( uv, vec2( 2. ), vec2( 5. ) ) + .3 * nz( uv, vec2( 7. ), vec2( 1. ) );
  float crack = joint( abs( w - .7 ), .002, .002 ) * smoothstep( .55, .7, nz( uv, vec2( 1.5 ), vec2( 3. ) ) );
  float v = .86 + .05 * ( broad - .5 ) + .03 * ( mid - .5 ) + .025 * ( fine - .5 ) - .06 * crack;
  outSkin( vec3( v, v * .975, v * .925 ), .5 + .3 * fine + .1 * mid - .3 * crack );
}`,

  // Coursed ashlar: 450 mm courses, blocks 0.9 m staggered per course, granite speckle, pale joints.
  stone: `
void main() {
  vec2 uv = vUv, p = uv * uTile;
  float CH = uTile.y / 8., row = floor( p.y / CH );
  float L = uTile.x / 4., off = L * floor( hash( vec2( row, 2. ) ) * 4. ) * .25;
  float cell = floor( ( p.x - off ) / L );
  vec2 q = p - vec2( off + ( cell + .5 ) * L, ( row + .5 ) * CH );
  float seed = hash( vec2( mod( cell, 4. ), row ) );
  float d = sbox( q, vec2( L * .5 - .007, CH * .5 - .007 ), .012 );
  float sp = hash( floor( p * 140. ) ), sp2 = hash( floor( p * 140. ) + 7. );
  vec3 c = mix( vec3( .70, .67, .60 ), vec3( .80, .77, .69 ), seed ) * ( .92 + .1 * grain( fract( uv + seed ), 6. ) );
  c += .06 * smoothstep( .85, .97, sp ) - .1 * smoothstep( .9, .99, sp2 );
  c *= 1. - .06 * smoothstep( .2, .9, nz( uv, vec2( 3., .7 ), vec2( 1. ) ) ) * ( 1. - fract( p.y / CH ) );
  float edge = smoothstep( 0., .03, -d );
  vec3 col = d > 0. ? vec3( .78, .76, .71 ) : c * ( .9 + .1 * edge );
  outSkin( col, d > 0. ? .2 : .55 + .4 * edge );
}`,

  // Terracotta rainscreen: 1.2 m x 300 mm tiles, stacked, open dark joints and a lighter top lip.
  terracotta: `
void main() {
  vec2 uv = vUv, p = uv * uTile;
  vec2 size = vec2( 1.2, .3 ), cell = floor( p / size ), f = fract( p / size );
  float tone = hash( mod( cell, uTile / size ) + 1.7 );
  vec2 e = min( f, 1. - f ) * size;
  float gap = joint( min( e.x, e.y ), .006, .002 );
  float lip = smoothstep( .8, 1., f.y );
  float shade = smoothstep( .25, 0., f.y ) * .12;
  vec3 c = mix( vec3( .66, .34, .22 ), vec3( .80, .46, .32 ), tone ) * ( .92 + .1 * grain( uv, 12. ) ) * ( 1. + .1 * lip - shade );
  outSkin( mix( c, vec3( .12, .09, .08 ), gap ), .6 + .3 * lip - .6 * gap );
}`,

  // Flat metal cassettes 1.6 x 0.8 m with dark reveals and slight oil-canning.
  'metal-panel': `
void main() {
  vec2 uv = vUv, p = uv * uTile;
  vec2 size = vec2( 1.6, .8 ), cell = floor( p / size ), f = fract( p / size );
  float tone = hash( mod( cell, uTile / size ) + 8.1 );
  vec2 e = min( f, 1. - f ) * size;
  float rev = joint( min( e.x, e.y ), .01, .003 );
  float can = ( .5 - .5 * cos( f.x * 6.2832 ) ) * ( .5 - .5 * cos( f.y * 6.2832 ) );
  float v = .72 + .03 * ( tone - .5 ) + .03 * can + .015 * ( nz( uv, vec2( 1., 30. ), vec2( 3. ) ) - .5 );
  outSkin( mix( vec3( v, v * 1.01, v * 1.02 ), vec3( .14, .15, .16 ), rev ), .6 - .55 * rev + .1 * can );
}`,

  // Standing seam zinc: seams every 450 mm with a lit and a shaded edge, faint vertical streaking.
  'metal-seam': `
void main() {
  vec2 uv = vUv, p = uv * uTile;
  float W = uTile.x / 8., x = fract( p.x / W ) * W, pan = floor( p.x / W );
  float seam = joint( abs( x - W * .5 ), .012, .003 );
  float lit = joint( abs( x - W * .5 + .02 ), .008, .003 ), dark = joint( abs( x - W * .5 - .02 ), .01, .003 );
  float streak = nz( uv, vec2( 30., .6 ), vec2( 1. ) );
  float v = .58 + .03 * ( hash( vec2( mod( pan, 8. ), 3. ) ) - .5 ) + .04 * ( streak - .5 ) + .02 * ( grain( uv, 4. ) - .5 );
  v += .1 * lit - .12 * dark;
  outSkin( vec3( v * .97, v, v * 1.02 ), .4 + .5 * seam );
}`,

  // Vertical cedar boards 120 mm with grain, knots and one butt joint per board.
  wood: `
void main() {
  vec2 uv = vUv, p = uv * uTile;
  float W = uTile.x / 20., bi = floor( p.x / W ), x = fract( p.x / W ) * W;
  float s = hash( vec2( mod( bi, 20. ), 5. ) );
  float gap = joint( min( x, W - x ), .004, .0015 );
  float jy = hash( vec2( mod( bi, 20. ), 9. ) ) * uTile.y;
  float butt = joint( abs( p.y - jy ), .003, .0015 );
  float g = nz( uv, vec2( 60., 1.5 ), vec2( s * 13. ) ) + .5 * nz( uv, vec2( 160., 4. ), vec2( s * 7. ) );
  vec2 kc = vec2( W, .8 ), kq = p / kc + vec2( 0., s );
  float knot = ( 1. - smoothstep( .008, .016, length( ( fract( kq ) - .5 ) * kc ) ) ) * step( .8, hash( mod( floor( kq ), uTile / kc ) ) );
  vec3 c = mix( vec3( .55, .36, .22 ), vec3( .74, .53, .34 ), s ) * ( .86 + .14 * g );
  c = mix( c, vec3( .3, .2, .12 ), .7 * knot );
  outSkin( mix( c, vec3( .14, .1, .07 ), max( gap, butt ) ), .55 + .25 * g - .5 * max( gap, butt ) );
}`,

  // Fibre-cement panels 1.2 x 2.4 m with narrow reveals and exposed fasteners.
  'fibre-cement': `
void main() {
  vec2 uv = vUv, p = uv * uTile;
  vec2 size = vec2( 1.2, 2.4 ), cell = floor( p / size ), f = fract( p / size );
  float tone = hash( mod( cell, uTile / size ) + 2.3 );
  vec2 e = min( f, 1. - f ) * size;
  float rev = joint( min( e.x, e.y ), .008, .002 );
  float fast = max( 1. - smoothstep( .004, .007, length( vec2( e.x - .05, mod( p.y + .2, .4 ) - .2 ) ) ), 1. - smoothstep( .004, .007, length( vec2( mod( p.x + .2, .4 ) - .2, e.y - .05 ) ) ) );
  float v = .69 + .035 * ( tone - .5 ) + .025 * ( grain( uv, 3. ) - .5 ) + .01 * ( nz( uv, 90. ) - .5 );
  outSkin( mix( vec3( v, v * .995, v * .97 ) * ( 1. - .25 * fast ), vec3( .16 ), rev ), .6 - .55 * rev - .2 * fast );
}`,

  // Concrete unit pavers 300 x 150 mm in running bond, three grey tones, sanded joints and a soft chamfer (Main Mall).
  pavers: `
void main() {
  vec2 uv = vUv, p = uv * uTile;
  vec2 size = vec2( .3, .15 );
  float row = floor( p.y / size.y );
  float off = .5 * size.x * mod( row, 2. );
  float cell = floor( ( p.x - off ) / size.x );
  vec2 f = vec2( ( p.x - off ) / size.x - cell, fract( p.y / size.y ) );
  float tone = hash( vec2( mod( cell, uTile.x / size.x ), row ) + 5.5 );
  vec2 e = min( f, 1. - f ) * size;
  float j = joint( min( e.x, e.y ), .003, .0012 );
  float bevel = joint( min( e.x, e.y ), .009, .003 ) - j;
  float v = tone < .33 ? .68 : tone < .8 ? .73 : .63;
  v *= .94 + .1 * grain( fract( uv + tone * .31 ), 9. ) + .03 * ( nz( uv, 110. ) - .5 );
  v -= .05 * smoothstep( .6, .9, nz( uv, 3. ) );
  outSkin( mix( vec3( v, v * .99, v * .96 ) * ( 1. - .08 * bevel ), vec3( .42, .40, .37 ), j ), .6 - .55 * j - .15 * bevel );
}`,

  // Ballasted roof: rounded river gravel in greys, about 25 mm stones, with darker gaps.
  'roof-gravel': `
vec2 cellular( vec2 p, float per ) {
  vec2 i = floor( p ), f = fract( p );
  float d1 = 9., d2 = 9.; vec2 id = vec2( 0. );
  for ( int y = -1; y <= 1; y++ ) for ( int x = -1; x <= 1; x++ ) {
    vec2 o = vec2( x, y ), c = mod( i + o, per );
    vec2 r = o + vec2( hash( c ), hash( c + 17.3 ) ) * .8 + .1 - f;
    float d = dot( r, r );
    if ( d < d1 ) { d2 = d1; d1 = d; id = c; } else if ( d < d2 ) d2 = d;
  }
  return vec2( sqrt( d2 ) - sqrt( d1 ), hash( id + 3.3 ) );
}
void main() {
  vec2 uv = vUv;
  float per = floor( uTile.x / .04 );
  vec2 c = cellular( uv * per, per );
  float stone = smoothstep( .02, .22, c.x );
  float v = mix( .48, .78, c.y ) * ( .9 + .15 * grain( uv, 2. ) );
  vec3 col = mix( vec3( .2, .19, .18 ), vec3( v, v * .98, v * .95 ), stone );
  col *= 1. - .1 * smoothstep( .55, .8, nz( uv, 1.5 ) );
  outSkin( col, .3 + .6 * stone );
}`,

  // Single-ply membrane: 2 m sheets with welded lap seams, faint ponding stains and grime toward drains.
  'roof-membrane': `
void main() {
  vec2 uv = vUv, p = uv * uTile;
  float W = uTile.x / 3., x = fract( p.x / W ) * W;
  float seam = joint( abs( x - .04 ), .025, .006 );
  float edge = joint( abs( x - .07 ), .004, .002 );
  float v = .80 + .025 * ( grain( uv, 3. ) - .5 ) + .015 * ( nz( uv, 60. ) - .5 );
  v -= .06 * smoothstep( .58, .8, nz( uv, vec2( 1.2 ), vec2( 4. ) ) );
  v += .03 * seam - .05 * edge;
  outSkin( vec3( v, v * 1.005, v * .99 ), .5 + .3 * seam );
}`,

  // Sedum green roof: mixed green, olive and russet clumps with tray edges every 0.5 m.
  'roof-green': `
void main() {
  vec2 uv = vUv, p = uv * uTile;
  float clump = grain( uv, 6. ), fine = nz( uv, 90. ), mix2 = nz( uv, vec2( 2.5 ), vec2( 9. ) );
  vec3 g = mix( vec3( .36, .5, .24 ), vec3( .5, .58, .3 ), clump );
  g = mix( g, vec3( .55, .36, .26 ), .55 * smoothstep( .62, .8, mix2 ) );
  g = mix( g, vec3( .62, .6, .34 ), .4 * smoothstep( .7, .85, nz( uv, vec2( 4. ), vec2( 2. ) ) ) );
  g *= .82 + .3 * fine;
  vec2 t = abs( fract( p / .5 ) - .5 ) * .5;
  float tray = joint( min( t.x, t.y ), .006, .003 ) * ( 1. - smoothstep( .45, .6, clump ) );
  outSkin( mix( g, vec3( .3, .28, .26 ), .5 * tray ), .4 + .5 * fine * clump );
}`,
};

export const SKIN = {
  uSkinTex: { value: null },
  uSkinTile: { value: SKINS.map((s) => new THREE.Vector2(...s.tile)) },
  uSkinGain: { value: SKINS.map(() => 1 / SCALE) },
};

// skinSample( skin, metres ) returns the albedo multiplier (rgb, 1 = the ref colour's look) and height (a).
export const SKIN_GLSL = [
  'uniform highp sampler2DArray uSkinTex;',
  'uniform vec2 uSkinTile[ ' + SKINS.length + ' ];',
  'uniform float uSkinGain[ ' + SKINS.length + ' ];',
  'vec4 skinSample( float skin, vec2 p ) {',
  '  int i = int( skin + 0.5 ) - 1;',
  '  vec4 t = texture( uSkinTex, vec3( p / uSkinTile[ i ], float( i ) ) );',
  '  return vec4( t.rgb * uSkinGain[ i ], t.a );',
  '}',
].join('\n');

// Every skin's body in one program, picked by uSkin, so the bake links one program instead of one per skin.
const BAKE = COMMON + SKINS.map((s, i) => BODIES[s.id].replace('void main()', 'void skin' + i + '()')).join('\n') + `
uniform int uSkin;
void main() {
${SKINS.map((s, i) => '  ' + (i ? 'else ' : '') + 'if ( uSkin == ' + i + ' ) skin' + i + '();').join('\n')}
}`;

export function bakeSkins(renderer, size = 512) {
  const rt = new THREE.WebGLArrayRenderTarget(size, size, SKINS.length, {
    depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
  });
  rt.texture.anisotropy = 8;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uSkin: { value: 0 }, uTile: { value: new THREE.Vector2() }, uRef: { value: new THREE.Vector3() } },
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: BAKE,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.Camera();
  const prev = renderer.getRenderTarget(), tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  const c = new THREE.Color();
  SKINS.forEach((s, i) => {
    mat.uniforms.uSkin.value = i;
    mat.uniforms.uTile.value.set(...s.tile);
    c.setStyle(s.ref, THREE.SRGBColorSpace).getRGB(c, THREE.SRGBColorSpace);
    mat.uniforms.uRef.value.set(c.r, c.g, c.b);
    renderer.setRenderTarget(rt, i);
    renderer.render(scene, cam);
  });
  // Normalise each layer so its mean brightness is the ref colour's: read the smallest mip (the layer mean).
  const probe = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const mean = new THREE.ShaderMaterial({
    uniforms: { t: { value: rt.texture }, L: { value: 0 } },
    vertexShader: mat.vertexShader,
    fragmentShader: 'precision highp sampler2DArray;\nuniform sampler2DArray t;\nuniform float L;\nvarying vec2 vUv;\nvoid main() { gl_FragColor = textureLod( t, vec3( 0.5, 0.5, L ), 16.0 ); }',
    depthTest: false,
    depthWrite: false,
  });
  quad.material = mean;
  const px = new Uint8Array(4);
  SKINS.forEach((s, i) => {
    mean.uniforms.L.value = i;
    renderer.setRenderTarget(probe);
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(probe, 0, 0, 1, 1, px);
    const lum = (0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2]) / 255;
    SKIN.uSkinGain.value[i] = lum > 0.02 ? 1 / lum : 1 / SCALE;
  });
  probe.dispose();
  mean.dispose();
  renderer.setRenderTarget(prev);
  renderer.toneMapping = tone;
  mat.dispose();
  quad.geometry.dispose();
  SKIN.uSkinTex.value = rt.texture;
  return rt.texture;
}
