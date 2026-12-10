import * as THREE from 'three';

/**
 * A shut building's glass while its hub opens as a realm (activities/hubs/): on (uFaux) the panes show an under-modelled
 * interior behind them instead of their flat tint, by interior mapping per pixel (no geometry, no texture): the storey
 * the pane looks into from its floor plates (uFauxF: four floor heights in world y; uFauxT: the next floor and the roof),
 * a slab band between storeys, a back wall (the core) 8 to 11 m in, a row of columns 2.2 m in, a counter here and there,
 * lit ceiling strips, and a far doorway, coloured by daylight or lit warm at night (uFauxGlow, 0 day to 1 night). Off,
 * the glass draws as before. Shared by every material it wraps; the hubs set it.
 */
export const FAUX = { uFaux: { value: 0 }, uFauxGlow: { value: 0 } };

const FRAG = [
  'if ( uFaux > 0.5 ) {',
  '  vec3 nw = normalize( inverseTransformDirection( normal, viewMatrix ) );',
  '  vec3 P = vFauxPos;',
  '  float k = ( 1.0 - smoothstep( 0.25, 0.45, abs( nw.y ) ) ) * step( P.y, uFauxT.y );',
  '  if ( k > 0.0 ) {',
  '    vec3 v = normalize( P - cameraPosition );',
  '    vec3 n = -normalize( vec3( nw.x, 0.0, nw.z ) ), tg = vec3( -n.z, 0.0, n.x );',
  '    float dn = max( dot( v, n ), 0.06 ), dt = dot( v, tg ), s = dot( P, tg );',
  '    float lo = uFauxF.x - 4.0, hi = uFauxF.x;',
  '    if ( P.y >= uFauxF.x ) { lo = uFauxF.x; hi = uFauxF.y; }',
  '    if ( P.y >= uFauxF.y ) { lo = uFauxF.y; hi = uFauxF.z; }',
  '    if ( P.y >= uFauxF.z ) { lo = uFauxF.z; hi = uFauxF.w; }',
  '    if ( P.y >= uFauxF.w ) { lo = uFauxF.w; hi = uFauxT.x; }',
  '    if ( P.y >= uFauxT.x ) { lo = uFauxT.x; hi = uFauxT.y; }',
  '    float cl = hi - 0.5, hs = fract( sin( lo * 12.9898 + 4.1 ) * 43758.5453 );',
  '    float D = 8.0 + 3.0 * hs;',
  '    float tb = D / dn;',
  '    float ty = v.y < 0.0 ? ( lo - P.y ) / min( v.y, -1e-4 ) : ( cl - P.y ) / max( v.y, 1e-4 );',
  '    float t = min( tb, ty );',
  '    vec3 h = P + v * t;',
  '    float z = t * dn, hy = h.y - lo, hx = s + dt * t;',
  '    float cell = floor( hx / 7.5 ), lx = hx - cell * 7.5, hc = fract( sin( cell * 78.233 + lo * 3.7 ) * 43758.5453 );',
  '    vec3 c; float e = 0.0;',
  '    if ( t == tb ) {',
  '      c = hc < 0.35 ? vec3( 0.3, 0.3, 0.31 ) : hc < 0.7 ? vec3( 0.74, 0.71, 0.66 ) : vec3( 0.56, 0.41, 0.28 );',
  '      float door = step( abs( lx - 3.75 ), 0.8 ) * step( hy, 2.3 ) * step( 0.5, fract( hc * 7.0 ) );',
  '      c = mix( c, vec3( 0.08, 0.08, 0.09 ), door );',
  '      e = door * 0.3;',
  '    } else if ( v.y > 0.0 ) {',
  '      c = vec3( 0.8, 0.8, 0.78 );',
  '      e = ( 1.0 - smoothstep( 0.1, 0.18, abs( fract( z / 2.6 + 0.5 ) - 0.5 ) * 2.6 ) ) * step( 0.6, fract( hx / 3.2 ) );',
  '    } else {',
  '      c = vec3( 0.46, 0.41, 0.35 ) * ( 0.9 + 0.1 * step( 0.5, fract( z / 1.2 ) ) );',
  '    }',
  '    float tc = 2.2 / dn;',
  '    if ( tc < t ) {',
  '      float cs = s + dt * tc, cy = P.y + v.y * tc - lo;',
  '      if ( abs( fract( cs / 7.5 ) - 0.5 ) * 7.5 < 0.28 && cy > 0.0 && cy < cl - lo ) { c = vec3( 0.84, 0.82, 0.78 ) * ( 0.85 + 0.15 * sign( dt ) * sign( fract( cs / 7.5 ) - 0.5 ) ); e = 0.0; t = tc; }',
  '    }',
  '    float tk = 4.6 / dn;',
  '    if ( tk < t ) {',
  '      float ks = s + dt * tk, ky = P.y + v.y * tk - lo, kc = floor( ks / 7.5 ), kh = fract( sin( kc * 39.346 + lo * 1.3 ) * 43758.5453 );',
  '      if ( kh > 0.55 && abs( ks - kc * 7.5 - 3.75 ) < 1.7 && ky > 0.0 && ky < 1.05 ) { c = ky > 0.95 ? vec3( 0.86, 0.84, 0.8 ) : vec3( 0.5, 0.36, 0.24 ); e = 0.0; t = tk; }',
  '    }',
  '    c *= mix( 1.0, 0.55, clamp( t * dn / D, 0.0, 1.0 ) );',
  '    if ( P.y > cl ) { c = vec3( 0.17, 0.18, 0.19 ); e = 0.0; }',
  '    vec3 room = c * mix( vec3( 0.5, 0.54, 0.58 ), vec3( 1.25, 1.02, 0.74 ), uFauxGlow ) + e * mix( vec3( 0.55, 0.57, 0.58 ), vec3( 2.2, 1.85, 1.35 ), uFauxGlow );',
  '    float fres = 0.2 + 0.8 * pow( 1.0 - clamp( dot( -v, nw ), 0.0, 1.0 ), 3.0 );',
  '    diffuseColor.rgb *= 1.0 - 0.75 * k * ( 1.0 - fres );',
  '    totalEmissiveRadiance = mix( totalEmissiveRadiance, room * ( 1.0 - 0.5 * fres ), k );',
  '  }',
  '}',
].join('\n');

/**
 * Wraps a glass material (vertical panes in world space) so it shows the faux interior while FAUX is on: floors, the
 * building's floor plates in world y (lowest first, up to five; the last is the top storey's), and top, its roof.
 */
export function fauxRoom(mat, floors, top) {
  const f = [...floors, ...Array(5).fill(floors[floors.length - 1])].slice(0, 5);
  const F = { value: new THREE.Vector4(f[0], f[1], f[2], f[3]) }, T = { value: new THREE.Vector2(f[4], top) };
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey() + '-faux';
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    Object.assign(shader.uniforms, FAUX, { uFauxF: F, uFauxT: T });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFauxPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFauxPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFauxPos;\nuniform float uFaux;\nuniform float uFauxGlow;\nuniform vec4 uFauxF;\nuniform vec2 uFauxT;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FRAG);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}
