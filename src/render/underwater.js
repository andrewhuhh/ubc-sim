import * as THREE from 'three';
import { PAINT } from './paint.js';
import { WATER, shoreOf } from './water.js';
import { Seabed } from './seabed.js';
import { Sealife } from './sealife.js';
import { heightAt, WATER_LEVEL } from '../world/terrain.js';

// The underwater look (behind DIVE_OPEN), from the render camera alone, wherever the player is. Once a frame it places
// the camera's near plane against the sea surface (WATER_LEVEL, and only where the terrain under the lens is below it, so
// pools and ponds never count, nor a lens in a dry cockpit or cabin): `over`, `under`, or `split` when the near plane
// crosses the surface. The scene's fog stays the air's throughout: the paint post-process (render/paint.js PaintPost)
// does the water itself on every pixel below the waterline, by the depth of what it shows, the same way whether the lens
// is split or wholly under, so a lens passing through the surface changes nothing but where the line falls. Below the
// line it absorbs light with depth (red first, then blue, leaving the coast's teal-green: `absorb`, `tint`), fogs to the
// water's colour over `fog` m, lays caustic light on everything but the sea floor (render/seabed.js lights its own) and
// wobbles the image, still under reduced motion; across the line it draws the meniscus. The seabed's ceiling shares the
// lens line, so the air half of a split lens shows the sky. The sea floor (Seabed) and the kelp and fish
// (render/sealife.js) are built here and show within SEABED.show of the waterline. Night comes from the sky's light
// (PAINT.uSkyTint), as the seabed's does, kept at least `night` so a diver can still read the water. Far above the water
// (UNDER.reach) update returns before any of this, and the post-process branch is skipped on a uniform.
export const UNDER = {
  reach: 0.6,
  fog: { near: 0, far: 42 },
  deep: '#0a4650',
  shallow: '#2e9488',
  mix: 0.45,
  fade: 0.04,
  absorb: [0.12, 0.03, 0.05],
  tint: [0.8, 0.96, 0.92],
  night: 0.2,
  wobble: 0.0022,
  meniscus: 0.0035,
};

const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
/** The game's reduced motion: the system setting or `.ui-reduce-motion` on <html> (render/introcam.js, ui/kit/strip.js). */
export const stillMotion = () => !!reduced?.matches || (typeof document !== 'undefined' && document.documentElement.classList.contains('ui-reduce-motion'));

/** The lens states uUw.w carries: wholly over the water, wholly under it, or the near plane across the waterline. */
const OVER = 0, UNDER_ALL = 1, SPLIT = 2;

const DECL = [
  'uniform vec4 uUw, uUwCol;',
  'uniform vec3 uUwCam, uUwFwd, uUwRx, uUwRy, uUwAbs, uUwTint;',
  'uniform vec2 uUwFog;',
  'uniform float uUwWob, uUwSurf, uUwDay, uUwWave, uUwWTime;',
  'uniform sampler2D uUwRipple, uUwShore;',
  'uniform vec4 uUwShoreBox;',
  'vec2 uwRip( vec2 p ){ return texture2D( uUwRipple, p ).rg * 2.0 - 1.0; }',
].join('\n');

const LENS = [
  '  vec2 uwN = vUv * 2.0 - 1.0; float uwSide = 0.0, uwH = 1.0, uwAA = 1.0;',
  '  if ( uUw.w > 0.0 ) {',
  '    uwH = uUw.x + uUw.y * uwN.x + uUw.z * uwN.y + uUwWave * sin( uwN.x * 9.0 + uTime * 1.7 );',
  '    uwAA = ( abs( uUw.y ) * uPx.x + abs( uUw.z ) * uPx.y ) * 2.0 + 1e-6;',
  '    uwSide = 1.0 - smoothstep( -uwAA, uwAA, uwH );',
  '    if ( uwSide > 0.0 ) uv += uUwWob * uwSide * vec2( sin( vUv.y * 37.0 + uTime * 1.9 ) + 0.5 * sin( vUv.x * 21.0 - uTime * 1.3 ), cos( vUv.x * 29.0 + uTime * 1.6 ) + 0.5 * cos( vUv.y * 17.0 + uTime * 1.1 ) );',
  '  }',
].join('\n');

const BODY = [
  '  if ( uwSide > 0.0 ) {',
  '    float uwW = viewW( uv );',
  '    vec3 uwP = uUwCam + uwW * ( uUwFwd + uwN.x * uUwRx + uwN.y * uUwRy );',
  '    float uwDown = clamp( uUwSurf - uwP.y, 0.0, 40.0 );',
  '    vec2 suv = ( uwP.xz - uUwShoreBox.xy ) * uUwShoreBox.zw;',
  '    float inBox = step( 0.0, suv.x ) * step( suv.x, 1.0 ) * step( 0.0, suv.y ) * step( suv.y, 1.0 );',
  '    float bed = uUwSurf - mix( 9.0, texture2D( uUwShore, suv ).r * 10.0 - 2.0, inBox );',
  '    vec2 ca = uwRip( uwP.xz * 0.061 + uUwWTime * vec2( 0.013, 0.007 ) ), cb = uwRip( uwP.xz * 0.097 - uUwWTime * vec2( 0.006, 0.015 ) );',
  '    float caus = pow( clamp( 1.0 - length( ca + cb ) * 1.15, 0.0, 1.0 ), 5.0 ) * exp( -uwDown * 0.18 ) * smoothstep( 0.15, 0.4, uwP.y - bed ) * ( 1.0 - smoothstep( 12.0, 30.0, uwW ) );',
  '    float uwFar = smoothstep( uUwFog.x, uUwFog.y, uwW );',
  '    vec3 lit = exp( -( uwDown + uwW * 0.35 ) * uUwAbs ) * uUwTint;',
  '    vec3 uwC = c * lit + c * caus * uUwDay * 1.2;',
  '    c = mix( c, mix( uwC, uUwCol.rgb, uwFar ), uwSide );',
  '  }',
  '  if ( uUw.w > 1.5 ) {',
  '    float uwM = uwH / uwAA;',
  '    c = mix( c, uUwCol.rgb * 0.45, exp( -uwM * uwM * 0.35 ) * 0.7 ) + vec3( 0.85, 0.95, 1.0 ) * uUwDay * exp( -( uwM - 3.0 ) * ( uwM - 3.0 ) * 0.12 ) * 0.22;',
  '  }',
].join('\n');

const ANCHOR_LENS = '  vec2 uv = scopeUv( vUv );\n', ANCHOR_BODY = '  if ( uAO > 0.0 ) {\n';

/**
 * Splices the underwater pass into the paint post-process's final shader (before its first compile) and returns its
 * uniforms. The water goes on after the speed blur, which samples the scene afresh, so a fast lens keeps its water.
 */
function lensPost(post, shore) {
  const m = post.final, src = m.fragmentShader;
  if (!src.includes(ANCHOR_LENS) || !src.includes(ANCHOR_BODY)) throw new Error('underwater: the paint post-process changed; update the anchors');
  const U = {
    uUw: { value: new THREE.Vector4(0, 0, 0, OVER) }, uUwCol: { value: new THREE.Vector4() },
    uUwAbs: { value: new THREE.Vector3(...UNDER.absorb) }, uUwTint: { value: new THREE.Vector3(...UNDER.tint) },
    uUwCam: { value: new THREE.Vector3() }, uUwFwd: { value: new THREE.Vector3() }, uUwRx: { value: new THREE.Vector3() }, uUwRy: { value: new THREE.Vector3() },
    uUwFog: { value: new THREE.Vector2(UNDER.fog.near, UNDER.fog.far) },
    uUwWob: { value: 0 }, uUwSurf: { value: WATER_LEVEL }, uUwDay: { value: 1 }, uUwWave: { value: 0 },
    uUwWTime: WATER.uWTime, uUwRipple: WATER.uRippleTex, uUwShore: { value: shore.tex }, uUwShoreBox: { value: shore.box },
  };
  const at = src.indexOf('void main(){');
  m.fragmentShader = src.slice(0, at) + DECL + '\n' + src.slice(at).replace(ANCHOR_LENS, ANCHOR_LENS + LENS + '\n').replace(ANCHOR_BODY, BODY + '\n' + ANCHOR_BODY);
  Object.assign(m.uniforms, U);
  m.needsUpdate = true;
  return U;
}

/** The ocean's shore depth texture ({ tex, box }), found on the scene's ocean mesh (render/water.js oceanMaterial). */
function seaShore(scene) {
  let shore = null;
  scene.traverse((o) => { shore ||= o.isMesh && !Array.isArray(o.material) ? shoreOf(o.material) ?? null : null; });
  if (!shore) throw new Error('underwater: no ocean in the scene');
  return shore;
}

/** The meniscus is drawn this far past the lens edge (a share of the near plane's half height), so it slides off screen instead of blinking off. */
const MARGIN = 1.15;

export class Underwater {
  /**
   * scene: holds the ocean (render/water.js); post: the PaintPost; dry: whether the lens is inside a dry cockpit or cabin
   * (a vehicle's or craft's first-person seat), where the sea never counts however low the eye sits. Adds the seabed and
   * the sea life to the scene, hidden.
   */
  constructor({ scene, post, dry = null, shore = seaShore(scene) }) {
    this.scene = scene;
    this.dry = dry;
    this.seabed = new Seabed(shore);
    this.seabed.uniforms.uLift.value = 0;
    this.life = new Sealife(shore);
    this.objects = [this.seabed.mesh, ...this.life.meshes];
    scene.add(...this.objects);
    this.post = lensPost(post, shore);
    const S = this.seabed.uniforms;
    S.uLens.value = this.post.uUw.value;
    S.uLensFwd.value = this.post.uUwFwd.value;
    S.uLensRx.value = this.post.uUwRx.value;
    S.uLensRy.value = this.post.uUwRy.value;
    S.uLensPx.value = post.final.uniforms.uPx.value;
    S.uLensOn.value = 1;
    S.uNight.value = UNDER.night;
    S.uDeep.value.set(UNDER.deep);
    S.uShallow.value.set(UNDER.shallow);
    this.state = 'over';
    this.depth = 0;
    this.near = false;
    this.deep = new THREE.Color(UNDER.deep);
    this.shallow = new THREE.Color(UNDER.shallow);
    this.water = new THREE.Color();
    this.pos = new THREE.Vector3();
    this.reduced = null;
  }

  /**
   * Per frame after sky.update (which owns the fog) and before the render, from the camera that draws the frame. Returns
   * the state: 'over', 'under' or 'split'.
   */
  update(dt, camera) {
    if (!this.near && camera.position.y > WATER_LEVEL + UNDER.reach) return this.state;
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements, p = this.pos.set(e[12], e[13], e[14]);
    const nearSea = p.y < WATER_LEVEL + UNDER.reach && heightAt(p.x, p.z) < WATER_LEVEL && !this.dry?.();
    if (!nearSea && !this.near) return this.state;
    this.near = nearSea;
    this.seabed.update({ position: p });
    this.life.update(p, this.reduced ?? stillMotion());
    if (!nearSea) for (const o of this.objects) o.visible = false;
    let mode = OVER;
    if (nearSea) {
      const ty = (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom) * camera.near, tx = ty * camera.aspect;
      const h = p.y - WATER_LEVEL - camera.near * e[9], spread = Math.abs(tx * e[1]) + Math.abs(ty * e[5]);
      mode = h + spread * MARGIN < 0 ? UNDER_ALL : h - spread * MARGIN > 0 ? OVER : SPLIT;
      this.post.uUw.value.set(h, tx * e[1], ty * e[5], mode);
    }
    this.post.uUw.value.w = mode;
    this.state = mode === UNDER_ALL ? 'under' : mode === SPLIT ? 'split' : 'over';
    this.depth = Math.max(0, WATER_LEVEL - p.y);
    if (mode !== OVER) this.lens(camera, e, p);
    return this.state;
  }

  lens(camera, e, p) {
    const U = this.post, sky = PAINT.uSkyTint.value;
    const day = Math.min(1, Math.max(UNDER.night, (sky.r * 0.3 + sky.g * 0.55 + sky.b * 0.15) * 1.5));
    this.water.copy(this.deep).lerp(this.shallow, UNDER.mix).multiplyScalar(day * Math.exp(-this.depth * UNDER.fade));
    U.uUwCol.value.set(this.water.r, this.water.g, this.water.b, 1);
    U.uUwDay.value = day;
    const ty = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom, tx = ty * camera.aspect;
    U.uUwCam.value.copy(p);
    U.uUwFwd.value.set(-e[8], -e[9], -e[10]);
    U.uUwRx.value.set(e[0] * tx, e[1] * tx, e[2] * tx);
    U.uUwRy.value.set(e[4] * ty, e[5] * ty, e[6] * ty);
    const still = this.reduced ?? stillMotion();
    U.uUwWob.value = still ? 0 : UNDER.wobble;
    U.uUwWave.value = still ? 0 : UNDER.meniscus * camera.near;
  }
}
