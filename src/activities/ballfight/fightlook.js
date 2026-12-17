import * as THREE from 'three';
import { SKINS, skinWeights } from './fightdata.js';

// The seasonal look of the fight ball. One material blends the four skins (fightdata.js SKINS: petal puff, water
// balloon, leaf ball, snowball) by the weights skinWeights() gives for the season, so the ball turns over about a game
// day with the foliage. Each look is procedural from the ball's own surface: a glossy balloon with its tied knot, a
// bundle of maple leaves, packed snow, a puff of petals. FightFx bursts the season's spray where a ball lands.

/** Shared by every fight ball material; update() sets the weights each frame. */
export const LOOK = { uFightSkin: { value: new THREE.Vector4(0, 1, 0, 0) } };

const SKIN_GLSL = `
uniform vec4 uFightSkin;
varying vec3 vFightSkinP;
float fsHash( vec3 p ) { return fract( sin( dot( p, vec3( 12.9898, 78.233, 45.164 ) ) ) * 43758.5453 ); }
float fsNoise( vec3 p ) {
  vec3 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( fsHash( i ), fsHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( fsHash( i + vec3( 0, 1, 0 ) ), fsHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( fsHash( i + vec3( 0, 0, 1 ) ), fsHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( fsHash( i + vec3( 0, 1, 1 ) ), fsHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
vec4 fightSkinLook( vec3 p ) {
  vec3 n = normalize( p );
  float a = atan( n.z, n.x ), lat = n.y;
  vec3 petal = mix( vec3( 0.96, 0.62, 0.76 ), vec3( 1.0, 0.86, 0.92 ), smoothstep( 0.3, 0.9, abs( sin( a * 5.0 + lat * 4.0 ) ) ) );
  petal = mix( petal, vec3( 0.98, 0.84, 0.3 ), smoothstep( 0.8, 0.95, lat ) );
  vec3 balloon = mix( vec3( 0.13, 0.55, 0.95 ), vec3( 0.06, 0.32, 0.7 ), smoothstep( 0.75, 0.97, lat ) );
  float vein = smoothstep( 0.04, 0.0, abs( fract( a * 1.6 + lat * 2.0 ) - 0.5 ) );
  vec3 leaf = mix( vec3( 0.78, 0.36, 0.12 ), vec3( 0.86, 0.62, 0.16 ), fsNoise( p * 22.0 ) );
  leaf = mix( leaf, vec3( 0.5, 0.18, 0.08 ), smoothstep( 0.55, 0.75, fsNoise( p * 9.0 + 3.0 ) ) );
  leaf = mix( leaf, leaf * 0.7, vein );
  vec3 snow = vec3( 0.93, 0.96, 1.0 ) * ( 0.9 + 0.1 * fsNoise( p * 40.0 ) );
  vec3 col = petal * uFightSkin.x + balloon * uFightSkin.y + leaf * uFightSkin.z + snow * uFightSkin.w;
  float rough = 0.7 * uFightSkin.x + 0.12 * uFightSkin.y + 0.75 * uFightSkin.z + 0.95 * uFightSkin.w;
  return vec4( col, rough );
}
`;

/** Wraps a ball material so it draws the season's skin; instance colours stay white. */
export function skinMaterial(mat) {
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? mat.type : mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    base?.(shader, renderer);
    Object.assign(shader.uniforms, LOOK);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFightSkinP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFightSkinP = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SKIN_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec4 fightSkin = fightSkinLook( vFightSkinP );\ndiffuseColor.rgb *= fightSkin.rgb;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = fightSkin.a;');
  };
  mat.customProgramCacheKey = () => key + '-fightskin';
  return mat;
}

/** The ball a fighter holds (Avatar.holdBall), shared by every fighter. */
export const HELD_BALL = skinMaterial(new THREE.MeshStandardMaterial({ color: '#ffffff' }));
HELD_BALL.userData.plain = true;

/**
 * The spray where a ball lands, by skin: water drops that fall fast, leaves that flutter down, a puff of powder that
 * hangs, petals and pollen that drift. Each burst mixes the skins by the season's weights.
 */
const KINDS = [
  { colors: ['#f6b8cf', '#ffd9e6', '#f2d64b'], n: 12, speed: 2.2, up: 1.4, g: 1.2, drag: 2.5, size: 0.09, life: 1.4 },
  { colors: ['#7fd4ff', '#c9efff', '#3fb6ff'], n: 16, speed: 4.5, up: 2.4, g: 9.8, drag: 0.6, size: 0.06, life: 0.7 },
  { colors: ['#c8642a', '#e09a2c', '#8a3b1a'], n: 10, speed: 2.6, up: 1.8, g: 1.6, drag: 2.2, size: 0.11, life: 1.6 },
  { colors: ['#ffffff', '#eef4ff', '#dfe9f7'], n: 18, speed: 1.6, up: 0.9, g: 0.5, drag: 3.5, size: 0.14, life: 1.1 },
];
const CAP = 384;
/** The knockout puff: bursts up the body, each [height m, direction]. */
const PUFF = [[0.3, new THREE.Vector3(0, 1, 0)], [0.9, new THREE.Vector3(1, 0.4, 0).normalize()], [0.9, new THREE.Vector3(-1, 0.4, 0).normalize()], [1.5, new THREE.Vector3(0, 1, 0)]];

export class FightFx {
  constructor(scene) {
    this.pos = new Float32Array(CAP * 3);
    this.col = new Float32Array(CAP * 4);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.1, vertexColors: true, transparent: true, depthWrite: false }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    scene.add(this.points);
    this.parts = [];
    this.c = new THREE.Color();
  }

  /** A burst at `point` off a surface with `normal`, mixing the skins by `weights` (skinWeights). */
  burst(point, normal, weights) {
    for (let k = 0; k < 4; k++) {
      const K = KINDS[k], n = Math.round(K.n * weights[k]);
      for (let i = 0; i < n && this.parts.length < CAP; i++) {
        const d = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(K.speed * (0.4 + Math.random() * 0.6));
        d.addScaledVector(normal, K.up * Math.random());
        this.parts.push({ p: point.clone().addScaledVector(normal, 0.05), v: d, g: K.g, drag: K.drag, t: 0, life: K.life * (0.7 + Math.random() * 0.6), color: K.colors[i % K.colors.length], flutter: k === 0 || k === 2 ? Math.random() * 6 : 0 });
      }
    }
  }

  /** A seasonal puff up a body standing at `at`, where a knocked-out fighter leaves for their respawn point, so the jump never reads as a disconnect. */
  puff(at, weights) {
    for (const [y, n] of PUFF) this.burst(new THREE.Vector3(at.x, at.y + y, at.z), n, weights);
  }

  update(dt) {
    let n = 0;
    this.parts = this.parts.filter((q) => {
      q.t += dt;
      if (q.t > q.life) return false;
      q.v.y -= q.g * dt;
      q.v.multiplyScalar(Math.exp(-q.drag * dt));
      if (q.flutter) q.v.x += Math.sin(q.t * 7 + q.flutter) * 0.6 * dt;
      q.p.addScaledVector(q.v, dt);
      this.pos[n * 3] = q.p.x;
      this.pos[n * 3 + 1] = q.p.y;
      this.pos[n * 3 + 2] = q.p.z;
      const fade = Math.min(1, (q.life - q.t) / 0.3);
      this.c.set(q.color);
      this.col[n * 4] = this.c.r;
      this.col[n * 4 + 1] = this.c.g;
      this.col[n * 4 + 2] = this.c.b;
      this.col[n * 4 + 3] = fade;
      n++;
      return true;
    });
    const geo = this.points.geometry;
    geo.setDrawRange(0, n);
    this.points.visible = n > 0;
    if (n) geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
  }
}

/** Weights and the dominant skin at year position y, for the frame. */
export function lookAt(y) {
  const w = skinWeights(y);
  LOOK.uFightSkin.value.set(w[0], w[1], w[2], w[3]);
  return { weights: w, skin: SKINS[w.indexOf(Math.max(...w))] };
}
