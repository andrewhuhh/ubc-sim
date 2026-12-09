import { SKIN as SKIN_U, SKIN_GLSL } from '../render/skins.js';
import { SKIN } from '../buildings/materialdata.js';

// Surface detail for an interior's flat vertex-coloured paint (a hub realm's, activities/hubs/): the campus skins
// (render/skins.js, baked at boot) sampled in world metres, as light and shade only, so each surface keeps its layout
// colour. The skin follows the surface: warm wood tones get wood grain whichever way they face, floors get precast
// concrete panels, walls a fine stucco; ceilings and small faces stay plain. Room geometry has no uvs, so the sample is
// planar on the surface's own axis.

/** How strongly each skin's light and shade shows over the layout colour (0 none, 1 the skin's full contrast). */
const K = { wood: 0.55, floor: 0.75, wall: 0.45 };

const VERT = [
  'vec4 skinW = vec4( transformed, 1.0 );',
  '#ifdef USE_INSTANCING',
  'skinW = instanceMatrix * skinW;',
  '#endif',
  'vSkinPos = ( modelMatrix * skinW ).xyz;',
].join('\n');

const FRAG = [
  '{',
  '  vec3 sn = normalize( cross( dFdx( vSkinPos ), dFdy( vSkinPos ) ) ), c = diffuseColor.rgb;',
  '  bool flat_ = abs( sn.y ) > 0.7, wood = c.r > c.b * 1.35 && c.r > c.g * 1.04 && c.r > 0.2;',
  '  vec2 sp = flat_ ? vSkinPos.xz : ( abs( sn.x ) > abs( sn.z ) ? vSkinPos.zy : vSkinPos.xy );',
  '  float sk = wood ? ' + SKIN.wood.toFixed(1) + ' : flat_ ? ( vSkinPos.y < cameraPosition.y ? ' + SKIN['concrete-precast'].toFixed(1) + ' : 0.0 ) : ' + SKIN.stucco.toFixed(1) + ';',
  '  float k = wood ? ' + K.wood.toFixed(2) + ' : flat_ ? ' + K.floor.toFixed(2) + ' : ' + K.wall.toFixed(2) + ';',
  '  if ( sk > 0.5 ) diffuseColor.rgb *= mix( 1.0, dot( skinSample( sk, sp ).rgb, vec3( 0.2126, 0.7152, 0.0722 ) ), k );',
  '}',
].join('\n');

/** Adds the surface detail to material m (onBeforeCompile kept, a program of its own). */
export function skinDetail(m) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey?.() ?? m.type;
  m.onBeforeCompile = (shader, renderer) => {
    prev?.call(m, shader, renderer);
    Object.assign(shader.uniforms, SKIN_U);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSkinPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSkinPos;\n' + SKIN_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG);
  };
  m.customProgramCacheKey = () => key + '-skin';
  return m;
}
