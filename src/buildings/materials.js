import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { SKIN as SKIN_U, SKIN_GLSL } from '../render/skins.js';
import { MATERIALS, SKIN, SKIN_STEP, FACADES, MATERIAL_TAGS, STYLE_DEFAULTS, WINDOWS, PATH_SURFACES, GROUND_KEYS } from './materialdata.js';

const BRICKS = { '9c624f': 'brick-red', cdbfa6: 'brick-buff' };

function weighted(list, x) {
  const total = list.reduce((s, [, w]) => s + w, 0);
  let t = x * total;
  for (const [id, w] of list) if ((t -= w) < 0) return id;
  return list[list.length - 1][0];
}

function hashId(id) {
  let h = (id * 2654435761) >>> 0;
  h ^= h >>> 15;
  return ((h * 2246822519) >>> 0) / 4294967296;
}

/**
 * The material a campus building wears: { id, style, skin, color } or null for houses and sheds.
 * style is the facade style to draw windows with, skin the SKIN layer (0 = none), color an sRGB hex when the
 * material fixes the wall colour (null keeps the building's own palette pick). base is the style the
 * builder would use without the library; wall its picked wall colour.
 */
export function materialFor(b, base, wall) {
  if (base === 'house') return null;
  const own = FACADES.find((f) => (f.id != null ? f.id === b.id : f.re.test(b.n || '')));
  if (own) {
    const m = MATERIALS[own.mat];
    return { id: own.mat, style: own.windows ? WINDOWS[own.windows] : m.style, skin: m.skin ? SKIN[m.skin] : 0, color: own.color || m.color };
  }
  const tag = b.mt && MATERIAL_TAGS[b.mt];
  if (tag) {
    const m = MATERIALS[tag];
    return { id: tag, style: base, skin: m.skin ? SKIN[m.skin] : 0, color: null };
  }
  const brick = base === 'standard' && BRICKS[wall.getHexString()];
  const id = brick || weighted(STYLE_DEFAULTS[base], hashId(b.id));
  const m = MATERIALS[id];
  return { id, style: base, skin: m.skin ? SKIN[m.skin] : 0, color: brick || id.startsWith('brick') ? m.color : null };
}

const GROUND = Object.fromEntries(Object.entries(GROUND_KEYS).map(([k, c]) => [k, new THREE.Color(c)]));

/** The ground colour key for a path or road from its OSM surface, or null to keep the default. */
export function pathColor(road) {
  const key = road.s && PATH_SURFACES[road.s];
  return key ? GROUND[key] : null;
}

export const skinFlag = (skin) => (skin || 0) * SKIN_STEP;

const LIB_DECL = [
  SKIN_GLSL,
  'uniform float uLibSkin;',
  'float libH = 0.0;',
].join('\n');

const LIB_COLOR = [
  '#include <color_fragment>',
  'if ( uTexOn > 0.5 && uLibSkin > 0.5 ) {',
  '  vec3 n = normalize( cross( dFdx( vPaintPos ), dFdy( vPaintPos ) ) );',
  '  vec3 a = abs( n );',
  '  vec2 p = a.y > 0.7 ? vPaintPos.xz : a.x > a.z ? vec2( vPaintPos.z * sign( n.x ), vPaintPos.y ) : vec2( -vPaintPos.x * sign( n.z ), vPaintPos.y );',
  '  vec4 st = skinSample( uLibSkin, p );',
  '  diffuseColor.rgb *= st.rgb;',
  '  libH = st.a * 0.03;',
  '}',
].join('\n');

const cache = new Map();

/**
 * A shared paint material wearing a library material, for builders outside the facade system (landmarks,
 * kiosks, walls, interiors). The skin is box-projected in world metres, so any geometry works without UVs.
 * One material per id and option set, so merged meshes of the same material share a draw.
 * vertexColors: tint per vertex instead (a vertex coloured with the material's color shows it as designed).
 */
export function libraryMaterial(id, { vertexColors = false, roughness } = {}) {
  const key = id + (vertexColors ? ':v' : '') + (roughness ?? '');
  if (cache.has(key)) return cache.get(key);
  const m = MATERIALS[id];
  if (!m) throw new Error('unknown library material ' + id);
  const glass = m.style === 'glass';
  const mat = paintMaterial(new THREE.MeshStandardMaterial({
    color: vertexColors ? 0xffffff : new THREE.Color(m.color),
    vertexColors,
    roughness: roughness ?? (glass ? 0.3 : id.startsWith('metal') ? 0.55 : 0.88),
    metalness: id.startsWith('metal') ? 0.25 : 0,
  }));
  const skin = { value: m.skin ? SKIN[m.skin] : 0 };
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    Object.assign(shader.uniforms, SKIN_U, { uLibSkin: skin });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + LIB_DECL)
      .replace('#include <color_fragment>', LIB_COLOR)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif ( libH > 0.0 ) normal = lookBump( -vViewPosition, normal, vec2( dFdx( libH ), dFdy( libH ) ) );');
  };
  mat.customProgramCacheKey = () => 'paint-library';
  cache.set(key, mat);
  return mat;
}
