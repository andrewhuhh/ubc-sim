import * as THREE from 'three';

const COMMON = `
uniform vec2 uTile;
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
mat2 rot( float a ) { float c = cos( a ), s = sin( a ); return mat2( c, s, -s, c ); }
`;

// Flemish bond in elevation. Course layout, clay and lime-mortar finish adapted from glsl-studies
// construction/08 Flemish brick bond (MIT). Credits: https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-construction-lib-08-flemish-brick-bond
// Hash adapted from David Hoskins, "Hash without Sine" (MIT); see THIRD_PARTY_NOTICES.md.
const BRICK = `
const float COURSE = .337, MODULE = 1.26;
float box( vec2 p, vec2 h, float r ) { vec2 q = abs( p ) - h + r; return length( max( q, 0. ) ) + min( max( q.x, q.y ), 0. ) - r; }
void main() {
  vec2 uv = vUv, p = uv * uTile;
  float row = floor( p.y / COURSE );
  float off = .63 * mod( row, 2. );
  float cell = floor( ( p.x - off ) / MODULE );
  float phase = p.x - off - cell * MODULE;
  bool header = phase >= .84;
  float x0 = off + cell * MODULE + ( header ? .84 : 0. ), x1 = off + cell * MODULE + ( header ? 1.26 : .84 );
  float seed = hash( vec2( mod( cell, 2. ) * 3. + ( header ? 1. : .17 ), row ) );
  vec2 q = p - vec2( .5 * ( x0 + x1 ), ( row + .5 ) * COURSE );
  q.y += .0048 * sin( q.x * 17. + seed * 37. );
  float d = box( q, vec2( .5 * ( x1 - x0 ) - .016, COURSE * .5 - .017 ), .018 + .011 * seed );
  float sand = nz( uv, 142. ), coarse = grain( uv, 23. );
  vec3 col;
  float h;
  if ( d > 0. ) {
    col = vec3( .72, .665, .535 ) * ( .80 + .20 * coarse ) + .09 * smoothstep( .74, .89, sand );
    h = .15 + .1 * sand;
  } else {
    float fire = grain( fract( uv + seed * .37 ), 4.3 );
    float drag = nz( uv, vec2( 13., 79. ), vec2( 0., 3.4 * nz( uv, 4. ) ) );
    vec3 clay = mix( vec3( .59, .236, .132 ), vec3( .80, .465, .273 ), .52 * seed + .48 * fire );
    if ( header ) clay = mix( clay, vec3( .30, .252, .236 ), .24 + .51 * fire );
    float inclusions = smoothstep( .76, .89, sand ) * smoothstep( .37, .66, coarse );
    float pits = smoothstep( .70, .87, coarse + .12 * sand );
    clay *= .78 + .19 * fire + .11 * drag + .08 * sand - .17 * pits;
    col = clay + .14 * inclusions;
    h = .55 + .45 * smoothstep( 0., .02, -d ) - .1 * pits + .05 * drag;
  }
  gl_FragColor = vec4( clamp( col, 0., 1. ), clamp( h, 0., 1. ) );
}
`;

// Running-bond porphyry setts. Sett profile, stone palette and joint bed adapted from glsl-studies
// construction/14 cobblestones (MIT). Credits: https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-construction-lib-14-cobblestones
const COBBLE = `
float box( vec2 p, vec2 b, float r ) { vec2 q = abs( p ) - b + r; return length( max( q, 0. ) ) + min( max( q.x, q.y ), 0. ) - r; }
float fb( vec2 uv, float f ) { return .55 * nz( uv, vec2( f ), vec2( 0. ) ) + .27 * nz( uv, vec2( f * 2. ), vec2( 11. ) ) + .13 * nz( uv, vec2( f * 4. ), vec2( 7. ) ) + .05 * nz( uv, vec2( f * 8. ), vec2( 29. ) ); }
void main() {
  vec2 uv = vUv, p = uv * uTile;
  vec2 size = uTile / vec2( 4., 6. );
  float lane = floor( p.y / size.y );
  float along = p.x / size.x + .5 * mod( lane, 2. );
  float id = mod( floor( along ), 4. );
  vec2 q = vec2( ( fract( along ) - .5 ) * size.x, p.y - ( lane + .5 ) * size.y );
  float s = hash( vec2( id, lane ) );
  float chip = .026 * ( fb( uv, 18. ) - .5 );
  float d = -box( rot( ( s - .5 ) * .073 ) * q, vec2( size.x * .5 - .021, size.y * .5 - .02 ), .075 + .048 * s ) + chip;
  float broad = fb( fract( uv + s * .13 ), 4.7 ), fine = nz( uv, 165. );
  float h = .111 * ( 1. - exp( -max( 0., d ) * 15. ) ) + .028 * broad + .006 * nz( uv, 34. );
  vec3 stone = mix( vec3( .28, .234, .242 ), vec3( .57, .465, .412 ), s );
  stone = mix( stone, vec3( .40, .45, .47 ), .78 * smoothstep( .51, .79, s ) );
  stone += .13 * ( broad - .5 ) + .10 * ( fine - .5 );
  stone += vec3( .17, .154, .143 ) * smoothstep( .82, 1.04, nz( uv, 77. ) + .26 * nz( uv, 153. ) );
  vec3 bed = vec3( .2, .19, .18 ) + .09 * nz( uv, 100. );
  gl_FragColor = vec4( clamp( mix( bed, stone, smoothstep( -.004, .004, d ) ), 0., 1. ), clamp( h * 7., 0., 1. ) );
}
`;

// Unitised curtain wall: tinted panes, spandrel band, sealant and mullion bars. Panel module and
// frame profile adapted from glsl-studies construction/15 glass curtain wall (MIT).
// Credits: https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-construction-lib-15-glass-curtain-wall
const CURTAIN = `
void main() {
  vec2 uv = vUv, p = uv * uTile;
  vec2 panel = uTile / vec2( 4., 2. );
  vec2 cell = floor( p / panel ), uvp = fract( p / panel );
  float seed = hash( cell + 3.1 );
  vec3 col = mix( vec3( .52, .60, .66 ), vec3( .27, .40, .52 ), uvp.y ) * ( .85 + .3 * seed );
  col = mix( col, vec3( .62, .65, .68 ), .35 * smoothstep( .5, .8, nz( uv, vec2( 3., 7. ), vec2( 0. ) ) ) );
  col = mix( col, vec3( .121, .191, .215 ) * ( .9 + .2 * seed ), step( uvp.y, .19 ) * .85 );
  vec2 edge = min( uvp, 1. - uvp ) * panel;
  vec2 seal = 1. - smoothstep( vec2( .048, .055 ) - .004, vec2( .048, .055 ) + .004, edge );
  col = mix( col, vec3( .061, .079, .085 ), max( seal.x, seal.y ) );
  vec2 bar = 1. - smoothstep( vec2( .033, .037 ) - .004, vec2( .033, .037 ) + .004, edge );
  col = mix( col, vec3( .42, .43, .42 ), max( bar.x, bar.y ) );
  gl_FragColor = vec4( clamp( col, 0., 1. ), max( bar.x, bar.y ) * .8 + ( 1. - max( seal.x, seal.y ) ) * .2 );
}
`;

// Cold-pressed paper tooth: pulp relief and laid fibres adapted from glsl-studies print/09 graphite
// catching on paper tooth (MIT). Credits: https://github.com/gokayfem/glsl-studies/blob/main/credit.md#shader-print-lib-09-graphite-catching-on-paper-tooth
const PAPER = `
void main() {
  vec2 uv = vUv;
  vec2 warp = vec2( nz( uv, 45. ), nz( uv, vec2( 43. ), vec2( 4. ) ) ) * .007;
  float hills = 0., w = .53, f = 6.;
  for ( int i = 0; i < 5; i++ ) { hills += w * nz( fract( uv + warp ), vec2( f ), vec2( float( i ) * 5.1 ) ); f *= 2.; w *= .48; }
  float tooth = .49 * hills + .31 * nz( fract( uv + warp ), vec2( 148., 213. ), vec2( 0. ) ) + .20 * nz( uv, vec2( 326., 558. ), vec2( 0. ) );
  vec2 q = uv * 112., cellId = floor( q );
  float fiber = 0.;
  for ( int y = -1; y <= 1; y++ ) for ( int x = -1; x <= 1; x++ ) {
    vec2 id = mod( cellId + vec2( x, y ), 112. );
    vec2 l = rot( 6.28 * hash( id + 53. ) ) * ( q - ( cellId + vec2( x, y ) ) - vec2( hash( id ), hash( id + 19. ) ) );
    l.y += .16 * l.x * l.x;
    float d = length( vec2( max( abs( l.x ) - .46, 0. ), l.y ) );
    fiber = max( fiber, ( 1. - smoothstep( .018, .083, d ) ) * ( .2 + .8 * hash( id + 73. ) ) );
  }
  gl_FragColor = vec4( vec3( tooth + .048 * fiber ), 1. );
}
`;

function bake(renderer, body, w, h, tile) {
  const rt = new THREE.WebGLRenderTarget(w, h, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false });
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTile: { value: tile } },
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: COMMON + body,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const prev = renderer.getRenderTarget(), tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setRenderTarget(rt);
  renderer.render(scene, new THREE.Camera());
  renderer.setRenderTarget(prev);
  renderer.toneMapping = tone;
  mat.dispose();
  quad.geometry.dispose();
  rt.texture.anisotropy = 8;
  return rt.texture;
}

export function bakeTextures(renderer) {
  const out = {};
  for (const [key, body, w, h, tile] of [['brick', BRICK, 512, 256, [2.52, 1.348]], ['cobble', COBBLE, 512, 512, [2.76, 3.24]], ['curtain', CURTAIN, 512, 512, [5.04, 4.2]], ['paper', PAPER, 256, 256, [1, 1]]]) {
    const size = new THREE.Vector2(...tile);
    out[key] = { tex: bake(renderer, body, w, h, size), tile: size };
  }
  return out;
}
