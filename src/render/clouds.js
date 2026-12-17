import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';
import { blend } from './weathermix.js';
import { offThread } from '../core/offthread.js';
import { N3, N2 } from './cloudtex.js';

// Volumetric near layer: a raymarched cloud shell drawn into a sky-direction map (stereographic, zenith at the
// centre, horizon on the rim) that the sky dome samples. The map follows the sky, not the screen, so turning costs
// nothing; it is refreshed a band at a time so each frame marches only part of it. The low preset (QUALITY.level 0) keeps the flat sky.

const TIERS = [null, { size: 256, steps: 20, bands: 6 }, { size: 384, steps: 28, bands: 4 }, { size: 512, steps: 36, bands: 4 }];
const TILE3 = 2600, TILE2 = 18000, R = 6.36e6;

const COVER = { clear: 0.42, cloudy: 0.78, fog: 0.9, rain: 0.94, snow: 0.86 };
const BASE = { clear: 1500, cloudy: 1200, fog: 420, rain: 750, snow: 850 };
const THICK = { clear: 1300, cloudy: 1000, fog: 380, rain: 1900, snow: 1300 };
const PUFF = { clear: 1, cloudy: 0.65, fog: 0, rain: 0.35, snow: 0.25 };
const DENSE = { clear: 1, cloudy: 1.1, fog: 0.8, rain: 1.6, snow: 1.2 };
const DARK = { clear: 1, cloudy: 0.8, fog: 0.95, rain: 0.5, snow: 0.8 };
const HAZE = { clear: 20000, cloudy: 13000, fog: 4000, rain: 8000, snow: 7000 };
const STORM = { thick: 3800, dense: 0.4, dark: 0.35 };
const WIND = { clear: 9, cloudy: 12, fog: 3, rain: 18, snow: 10 };

function texture3(data) {
  const t = new THREE.Data3DTexture(data, N3, N3, N3);
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function texture2(data) {
  const t = new THREE.DataTexture(data, N2, N2);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const FRAG = [
  'precision highp float; precision highp sampler3D;',
  'uniform sampler3D uNoise; uniform sampler2D uCoverMap;',
  'uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uAmbTop; uniform vec3 uAmbLow; uniform vec3 uHorizon;',
  'uniform vec2 uWind; uniform float uCamY; uniform float uCover; uniform float uBase; uniform float uThick; uniform float uPuff; uniform float uDense; uniform float uDark; uniform float uTexelAngle; uniform float uHazeDist;',
  'varying vec2 vUv;',
  '#define STEPS ' + '__STEPS__',
  'const float RE = ' + R.toFixed(1) + ';',
  'float shell( vec3 o, vec3 d, float r ) { vec3 c = o + vec3( 0.0, RE, 0.0 ); float b = dot( c, d ), q = dot( c, c ) - r * r; return -b + sqrt( max( b * b - q, 0.0 ) ); }',
  'float lod;',
  'float density( vec3 p, float detail ) {',
  '  float alt = length( p + vec3( 0.0, RE, 0.0 ) ) - RE;',
  '  float hf = clamp( ( alt - uBase ) / uThick, 0.0, 1.0 );',
  '  vec2 w = p.xz + uWind;',
  '  float cov = texture2D( uCoverMap, w / ' + TILE2.toFixed(1) + ' ).r;',
  '  cov = clamp( ( cov - 1.0 + uCover * 1.15 ) / 0.35, 0.0, 1.0 );',
  '  float round = mix( smoothstep( 0.0, 0.12, hf ) * smoothstep( 1.0, 0.75, hf ), smoothstep( 0.0, 0.08, hf ) * smoothstep( 1.0, 0.1 + 0.5 * cov, hf ), uPuff );',
  '  vec3 q = vec3( w.x, alt * 1.6, w.y ) / ' + TILE3.toFixed(1) + ';',
  '  float base = textureLod( uNoise, q, max( lod, 0.0 ) ).r;',
  '  float d = clamp( ( base - ( 1.0 - cov * round ) ) / max( cov * round, 0.05 ), 0.0, 1.0 );',
  '  if ( detail > 0.0 && d > 0.0 ) d = clamp( d - ( 1.0 - textureLod( uNoise, q * 5.3, max( lod + 2.4, 0.0 ) ).g ) * 0.5 * detail * ( 1.0 - d ) * ( 0.5 + hf ), 0.0, 1.0 );',
  '  return d * uDense;',
  '}',
  'void main() {',
  '  vec2 p = vUv * 2.0 - 1.0; float r2 = dot( p, p );',
  '  if ( r2 > 1.03 ) { gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 ); return; }',
  '  vec3 dir = normalize( vec3( 2.0 * p.x, 1.0 - r2, 2.0 * p.y ) / ( 1.0 + r2 ) );',
  '  dir.y = max( dir.y, 0.012 ); dir = normalize( dir );',
  '  vec3 o = vec3( 0.0, min( uCamY, uBase - 30.0 ), 0.0 );',
  '  float t0 = shell( o, dir, RE + uBase ), t1 = min( shell( o, dir, RE + uBase + uThick ), t0 + 9000.0 );',
  '  float dt = min( ( t1 - t0 ) / float( STEPS ), 140.0 ); t1 = min( t1, t0 + dt * float( STEPS * 2 ) );',
  '  float mu = dot( dir, uSunDir );',
  '  float phase = 0.06 + 0.5 * pow( max( mu, 0.0 ), 8.0 ) + 0.75 * ( 1.0 - 0.36 ) / pow( 1.0 + 0.36 - 1.2 * mu, 1.5 ) * 0.0796;',
  '  float T = 1.0, wsum = 0.0; vec3 col = vec3( 0.0 );',
  '  for ( int i = 0; i < STEPS * 2; i++ ) {',
  '    float t = t0 + ( float( i ) + 0.5 ) * dt;',
  '    if ( t > t1 ) break;',
  '    lod = log2( max( 1e-3, max( t * uTexelAngle * inversesqrt( max( dir.y, 0.04 ) ), dt * 0.5 ) / ' + (TILE3 / N3 / 1.6).toFixed(2) + ' ) );',
  '    vec3 pos = o + dir * t;',
  '    float d = density( pos, 1.0 - smoothstep( 6000.0, 12000.0, t ) );',
  '    if ( d > 0.001 ) {',
  '      float ls = 0.0;',
  '      ls += density( pos + uSunDir * 70.0, 0.0 ) * 70.0;',
  '      ls += density( pos + uSunDir * 210.0, 0.0 ) * 140.0;',
  '      ls += density( pos + uSunDir * 480.0, 0.0 ) * 260.0;',
  '      float sig = 0.012;',
  '      float tl = exp( -ls * sig * 0.9 );',
  '      float powder = 1.0 - exp( -d * dt * sig * 2.0 );',
  '      float hf = clamp( ( length( pos + vec3( 0.0, RE, 0.0 ) ) - RE - uBase ) / uThick, 0.0, 1.0 );',
  '      vec3 amb = mix( uAmbLow * 0.75, uAmbTop, hf * hf );',
  '      vec3 lum = ( uSunCol * tl * phase * mix( 0.45, 1.0, powder ) * 4.5 + amb ) * uDark;',
  '      float a = 1.0 - exp( -d * sig * dt );',
  '      col += T * a * lum; wsum += T * a * t;',
  '      T *= 1.0 - a;',
  '      if ( T < 0.02 ) break;',
  '    }',
  '  }',
  '  float alpha = 1.0 - T;',
  '  float dist = alpha > 0.001 ? wsum / alpha : t0;',
  '  float haze = 1.0 - exp( -dist / uHazeDist );',
  '  haze = max( haze, smoothstep( 0.12, 0.0, dir.y ) );',
  '  col = mix( col, uHorizon * alpha, haze );',
  '  alpha *= 1.0 - smoothstep( 0.05, 0.012, dir.y );',
  '  col *= 1.0 - smoothstep( 0.05, 0.012, dir.y );',
  '  gl_FragColor = vec4( col, 1.0 - alpha );',
  '}',
].join('\n');

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

export class Clouds {
  constructor() {
    this.uniforms = {
      uNoise: { value: texture3(new Uint8Array(N3 ** 3 * 4)) }, uCoverMap: { value: texture2(new Uint8Array(N2 * N2 * 4)) },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
      uAmbTop: { value: new THREE.Color() }, uAmbLow: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
      uWind: { value: new THREE.Vector2() }, uCamY: { value: 0 }, uCover: { value: 0.4 }, uBase: { value: 1500 },
      uThick: { value: 1200 }, uPuff: { value: 1 }, uDense: { value: 1 }, uDark: { value: 1 }, uTexelAngle: { value: 0.01 }, uHazeDist: { value: 20000 },
    };
    this.ready = false;
    this.loaded = offThread('clouds', async () => {
      const { noiseVolumeData, coverMapData } = await import('./cloudtex.js');
      return { noise: noiseVolumeData(), cover: coverMapData() };
    }).then(({ noise, cover }) => {
      this.uniforms.uNoise.value.image.data.set(noise);
      this.uniforms.uNoise.value.needsUpdate = true;
      this.uniforms.uCoverMap.value.image.data.set(cover);
      this.uniforms.uCoverMap.value.needsUpdate = true;
      this.ready = true;
    });
    this.byTier = TIERS.map((t) => t && new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG.replace('__STEPS__', String(t.steps)),
      depthTest: false, depthWrite: false, toneMapped: false,
    }));
    for (const m of this.byTier) if (m) m.userData.plain = true;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.byTier[1]);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
    this.level = -1;
    this.band = 0;
    this.filled = 0;
    this.storm = 0;
    this.wind = new THREE.Vector2();
  }

  /** The program the boot preset marches with, for the warm-up; another preset's compiles when Settings switch to it. */
  get materials() {
    return [this.byTier[QUALITY.level || 0]].filter(Boolean);
  }

  get texture() {
    return this.target.texture;
  }

  /** Before Play: compiles the program and draws one band, so the first frames of play neither link nor first-draw it. */
  async prime(renderer) {
    await this.loaded;
    const tier = TIERS[QUALITY.level || 0];
    if (!tier) return;
    this.resize(tier);
    this.march(renderer, tier, 0);
  }

  resize(tier) {
    this.level = TIERS.indexOf(tier);
    this.target.setSize(tier.size, tier.size);
    this.quad.material = this.byTier[this.level];
    this.uniforms.uTexelAngle.value = 3.2 / tier.size;
    this.band = 0;
    this.filled = 0;
  }

  march(renderer, tier, band) {
    const rt = this.target, prev = renderer.getRenderTarget(), auto = renderer.autoClear, h = Math.ceil(tier.size / tier.bands);
    rt.scissorTest = true;
    rt.scissor.set(0, band * h, tier.size, h);
    renderer.autoClear = false;
    renderer.setRenderTarget(rt);
    renderer.render(this.scene, this.cam);
    renderer.setRenderTarget(prev);
    renderer.autoClear = auto;
  }

  /**
   * Blends the weather's cloud shape, then marches one band of the sky map. Returns 1 once every band has been drawn
   * at this tier (0 until then, and on the low preset), which the dome uses to switch the volumetric layer on.
   */
  update(dt, renderer, camera, { mix, sunDir, sunCol, sunVis, ambTop, ambLow, horizon, wobble, storm = false }) {
    const level = QUALITY.level || 0, tier = TIERS[level];
    if (!tier || !this.ready) return 0;
    if (level !== this.level) this.resize(tier);
    const U = this.uniforms;
    const speed = blend(mix, WIND, 10);
    this.wind.x = (this.wind.x + speed * dt * 0.8) % TILE2;
    this.wind.y = (this.wind.y + speed * dt * 0.35) % TILE2;
    U.uWind.value.set(camera.position.x + this.wind.x, camera.position.z + this.wind.y);
    U.uCamY.value = camera.position.y;
    this.storm += ((storm ? 1 : 0) - this.storm) * (1 - Math.exp(-dt / 20));
    const s = this.storm * blend(mix, { rain: 1 });
    U.uCover.value = Math.min(1, blend(mix, COVER, 0.36) + wobble);
    U.uBase.value = blend(mix, BASE, 1500) - 150 * s;
    U.uThick.value = blend(mix, THICK, 1300) + STORM.thick * s;
    U.uPuff.value = blend(mix, PUFF, 1) + (1 - blend(mix, PUFF, 1)) * s;
    U.uDense.value = blend(mix, DENSE, 1) + STORM.dense * s;
    U.uHazeDist.value = blend(mix, HAZE, 20000);
    U.uDark.value = blend(mix, DARK, 1) * (1 - STORM.dark * s);
    U.uSunDir.value.copy(sunDir);
    U.uSunCol.value.copy(sunCol).multiplyScalar(sunVis);
    U.uAmbTop.value.copy(ambTop);
    U.uAmbLow.value.copy(ambLow);
    U.uHorizon.value.copy(horizon);
    this.march(renderer, tier, this.band);
    this.band = (this.band + 1) % tier.bands;
    this.filled = Math.min(tier.bands, this.filled + 1);
    return this.filled === tier.bands ? 1 : 0;
  }
}
