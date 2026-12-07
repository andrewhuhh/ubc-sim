// Checks that render/lightloop.js still finds three's unrolled point-light loop in the vendored three (an upgrade that
// changes the chunk would silently bring the unrolled copies back) and leaves the shadowed path and the other lights
// as three wrote them. Run: node tools/lightloop-check.mjs
import './browserish.mjs';

const THREE = await import('three');
const before = THREE.ShaderChunk.lights_fragment_begin;
const { LOOPED } = await import('../src/render/lightloop.js');
const after = THREE.ShaderChunk.lights_fragment_begin;

const fails = [];
const count = (s, t) => s.split(t).length - 1;
if (!LOOPED) fails.push("three's lights_fragment_begin no longer has the unrolled point-light loop render/lightloop.js replaces");
else {
  if (count(after, '#pragma unroll_loop_start') !== count(before, '#pragma unroll_loop_start')) fails.push('the unrolled loops changed count');
  if (!/#else\n\tfor \( int i = 0; i < NUM_POINT_LIGHTS; i \+\+ \) \{\n\t\tpointLight = pointLights\[ i \];/.test(after)) fails.push('the plain point-light loop is missing');
  if (after.replace(/\t#if defined\( USE_SHADOWMAP \) && NUM_POINT_LIGHT_SHADOWS > 0\n(\t#pragma unroll_loop_start[\s\S]*?)\t#else\n[\s\S]*?\n\t#endif\n/, '$1') !== before) fails.push('lightloop changed more than the point-light loop');
}
for (const f of fails) console.error('FAIL ' + f);
console.log(fails.length ? fails.length + ' lightloop check(s) failed' : 'lightloop ok: point lights loop, shadowed point lights and other lights unchanged');
process.exit(fails.length ? 1 : 0);
