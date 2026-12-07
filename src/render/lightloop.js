// Point lights are lit in a real loop instead of three's unrolled copies. three unrolls the point-light loop so a
// shadowed point light can index its shadow sampler; no point light here casts a shadow (render/lightpool.js), so each
// lit program carried one full copy of the lighting per pool light (11 at High, 15 at Ultra). On ANGLE D3D11 the HLSL
// compile of those copies was about a third of the boot's shader link time at High (tools/shader-bench.mjs). Same
// lighting, same program count. A point light that casts a shadow keeps three's unrolled path. Imported by main.js
// before any material compiles.
import * as THREE from 'three';

const UNROLLED = /\t#pragma unroll_loop_start\n\tfor \( int i = 0; i < NUM_POINT_LIGHTS; i \+\+ \) \{[\s\S]*?#pragma unroll_loop_end\n/;
const LOOP = [
  '\tfor ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {',
  '\t\tpointLight = pointLights[ i ];',
  '\t\tgetPointLightInfo( pointLight, geometryPosition, directLight );',
  '\t\tRE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );',
  '\t}',
].join('\n');

const chunk = THREE.ShaderChunk.lights_fragment_begin;
/** Whether the vendored three's chunk matched, so the loop is in (tools/lightloop-check.mjs). */
export const LOOPED = UNROLLED.test(chunk);
if (LOOPED) {
  THREE.ShaderChunk.lights_fragment_begin = chunk.replace(UNROLLED, (unrolled) =>
    '\t#if defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0\n' + unrolled + '\t#else\n' + LOOP + '\n\t#endif\n');
}
