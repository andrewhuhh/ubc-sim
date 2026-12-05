import * as THREE from 'three';

// The logarithmic depth buffer writes gl_FragDepth, which drops the GL polygon offset. This applies a material's
// polygonOffsetFactor and polygonOffsetUnits in the shader instead, in the same units: factor times the depth slope per
// pixel plus units times the smallest 24-bit depth step. One program per base program, whatever the offsets.
const CHUNK = [
  '#include <logdepthbuf_fragment>',
  '#ifdef USE_LOGDEPTHBUF',
  '{',
  '  float zd = log2( vFragDepth ) * logDepthBufFC * 0.5;',
  '  float zm = max( abs( dFdx( zd ) ), abs( dFdy( zd ) ) );',
  '  if ( vIsPerspective != 0.0 ) gl_FragDepth = max( 0.0, zd + uDepthOffset.x * zm + uDepthOffset.y * 5.96e-8 );',
  '}',
  '#endif',
].join('\n');

/** Makes `material`'s polygon offset work under the logarithmic depth buffer; wraps its onBeforeCompile and cache key. */
export function depthOffset(material) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey;
  const offset = new THREE.Vector2(material.polygonOffsetFactor, material.polygonOffsetUnits);
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.uDepthOffset = { value: offset };
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform vec2 uDepthOffset;\nvoid main() {')
      .replace('#include <logdepthbuf_fragment>', CHUNK);
  };
  material.customProgramCacheKey = () => key.call(material) + '-zoff';
  return material;
}
