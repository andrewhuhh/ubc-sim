import * as THREE from 'three';
import { fetchRelease } from '../core/loading.js';
import { QUALITY } from '../core/quality.js';
import { MALL } from '../world/mainmallgrade.js';

// City of Vancouver air photos and Metro Vancouver LiDAR, 2022.
// See docs/MAIN_MALL.md for licences and the signed confidence mask.
let surface;
export async function loadMallSurface(renderer) {
  if (!MALL || QUALITY.lean || surface || typeof createImageBitmap !== 'function') return;
  const limit = renderer.capabilities.maxTextureSize;
  const level = Math.min(QUALITY.level, limit >= 6144 ? 2 : limit >= 3072 ? 1 : 0);
  for (let i = level; i >= 0; i--) {
    const name = ['low', 'medium', 'high'][i];
    try {
      const res = await fetchRelease('data/mainmall/surface-' + name + '.webp', true);
      if (!res.ok) continue;
      const bitmap = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      if (bitmap.width !== 1024 * 2 ** i || bitmap.height !== 1536 * 2 ** i) {
        bitmap.close();
        continue;
      }
      surface = new THREE.Texture(bitmap);
      surface.colorSpace = THREE.SRGBColorSpace;
      surface.flipY = false;
      surface.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      surface.needsUpdate = true;
      return;
    } catch { /* Use a smaller image, then the original procedural material. */ }
  }
}

// Inject into the existing material before lighting. No additional surface,
// depth offset or draw pass. Alpha above neutral is ground and below is roof.
const PROJECT = `
{
  vec2 uvMall = (vPaintPos.xz + vec2(848.0,930.0)) / vec2(307.2,460.8);
  vec2 mx = dFdx(uvMall), my = dFdy(uvMall);
  if (all(greaterThan(uvMall,vec2(0.0))) && all(lessThan(uvMall,vec2(1.0)))) {
    vec4 aerial = textureGrad(uMall,uvMall,mx,my);
    float mask = (aerial.a*255.0-128.0)/127.0;
    float flatness = smoothstep(0.68,0.94,inverseTransformDirection(normal,viewMatrix).y);
    float daylight = 1.0 - smoothstep(0.02,0.65,uFoliageSnow);
    #ifdef MALL_ROOF
      float k = max(-mask,0.0)*0.91;
      vec3 colour = aerial.rgb * 0.91;
    #else
      float k = max(mask,0.0)*0.94;
      // Match the fallback palette under crowns to nearby pale paving and
      // dry summer turf. Otherwise the old red checkerboard shows through.
      vec2 edgeMall = min(uvMall,1.0-uvMall) * vec2(307.2,460.8);
      float localMall = smoothstep(0.0,14.0,min(edgeMall.x,edgeMall.y))*daylight;
      float lawnMall = smoothstep(0.01,0.085, diffuseColor.g - max(diffuseColor.r,diffuseColor.b));
      diffuseColor.rgb *= mix(vec3(1.0),vec3(1.03,0.78,0.83),lawnMall*localMall);
      vec3 sheltered = vec3(0.477,0.421,0.346) * (0.88 + 0.35*diffuseColor.g) * (1.0 - 0.28*uWet);
      diffuseColor.rgb = mix(diffuseColor.rgb,sheltered,localMall*paintPlaza*0.91);
      // Keep joint and aggregate relief when individual air pixels are visible.
      float nearMall = 1.0 - smoothstep(3.0,22.0,length(vViewPosition));
      vec3 colour = aerial.rgb * (1.0 + nearMall * paintSurfV * 0.70);
    #endif
    diffuseColor.rgb = mix(diffuseColor.rgb, colour * (1.0 - 0.26*uWet), k*flatness*daylight);
  }
}
`;

export function mallMaterial(mat, roof = false) {
  if (!surface) return mat;
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  if (roof) mat.defines = { ...mat.defines, MALL_ROOF: '' };
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.uMall = { value: surface };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uMall;')
      .replace('#include <lights_physical_fragment>', PROJECT + '\n#include <lights_physical_fragment>');
  };
  mat.customProgramCacheKey = () => key + (roof ? '-mall-roof' : '-mall-ground');
  return mat;
}
