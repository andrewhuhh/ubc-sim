/**
 * Shared cheap noise for organic variation and ambient motion. The GLSL and the JS twins compute the same functions,
 * so a CPU-side system (an instanced buffer, a camera drift) and a shader agree at the same world position.
 * Values are 0 to 1. `fbm` sums three octaves; `drift` is a slow Brownian-like wander for a seed over time.
 */
export const NOISE_GLSL = `
float lookHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
float lookNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( lookHash( i ), lookHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( lookHash( i + vec2( 0.0, 1.0 ) ), lookHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
float lookFbm( vec2 p ) {
  return 0.5 * lookNoise( p ) + 0.3 * lookNoise( p * 2.03 + 17.1 ) + 0.2 * lookNoise( p * 4.11 + 5.3 );
}
float lookDrift( float seed, float t ) {
  return lookFbm( vec2( t, seed * 7.31 ) );
}
`;

const fract = (v) => v - Math.floor(v);

export function hash(x, y) {
  let a = fract(x * 0.1031), b = fract(y * 0.1031), c = fract(x * 0.1031);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  return fract((a + b) * c);
}

export function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

export function fbm(x, y) {
  return 0.5 * noise(x, y) + 0.3 * noise(x * 2.03 + 17.1, y * 2.03 + 17.1) + 0.2 * noise(x * 4.11 + 5.3, y * 4.11 + 5.3);
}

/** A slow wander for `seed` at time `t` (in noise units): smooth, never repeating, centred on 0.5. */
export const drift = (seed, t) => fbm(t, seed * 7.31);
