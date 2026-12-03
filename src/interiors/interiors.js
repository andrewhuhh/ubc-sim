import * as THREE from 'three';
import { paintMaterial, PAINT } from '../render/paint.js';
import { STEP, pointInRing } from '../world/physics.js';
import { heightAt, baseOf, GROUND } from '../world/terrain.js';
import { Plan, DOOR_W, DOOR_H, levelYs } from './interior-layout.js';
import { obb } from '../landmarks/landmarks.js';
import { toRing } from '../buildings/buildkit.js';
import { facadeWindows } from '../buildings/facade.js';
import { SPECS } from './interior-data.js';
import { propGeometry } from './interior-props.js';
import { bindings as K } from '../core/bindings.js';

export const INTERIORS = false;

const OPEN_R = 26;
const PREP_R = 40;
const CLOSE_R = 42;
const DOOR_R = 150;
const MAX_OPEN = 2;
const CELL = 3;
const CUT_N = 12;
const RANGE = { stack: 18, chair: 24, block: 34, light: 36, window: 60, sky: 400 };
const MARGIN = 6;
const SKIP_KINDS = new Set(['roof', 'bridge', 'shed', 'garage', 'hut', 'greenhouse', 'parking', 'grandstand', 'corridor', 'service', 'transportation']);
const RES_KINDS = new Set(['apartments', 'dormitory', 'residential', 'house', 'detached', 'terrace', 'semidetached_house']);
const NAMED = [{ name: 'AMS Student Nest', x: -396, z: -672, r: 26 }];
const INDOOR = { value: new THREE.Vector3(0.5, 0.5, 0.5) };
const INDOOR_DAY = new THREE.Vector3(0.42, 0.42, 0.42);
const INDOOR_NIGHT = new THREE.Vector3(0.66, 0.56, 0.42);
const WIN_OUT = { uWinOut: { value: new THREE.Vector4() }, uWinIn: { value: [0, 0] } };
const WIN_OUT_NIGHT = new THREE.Vector4(0.015, 0.018, 0.022, 0.2);
const FADE_T = 0.5;
const FADE = { uFadeB: { value: [0, 0] } };
const IGN = 'float iIGN( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }';
const CUT = {
  uCutA: { value: Array.from({ length: CUT_N }, () => new THREE.Vector4()) },
  uCutB: { value: Array.from({ length: CUT_N }, () => new THREE.Vector4()) },
  uCutN: { value: 0 },
  uCutF: { value: new Array(CUT_N).fill(1) },
};
const CUT_DECL = 'uniform vec4 uCutA[ ' + CUT_N + ' ];\nuniform vec4 uCutB[ ' + CUT_N + ' ];\nuniform int uCutN;\nuniform float uCutF[ ' + CUT_N + ' ];\n' + IGN;
const CUT_FRAG = [
  'for ( int i = 0; i < ' + CUT_N + '; i++ ) {',
  '  if ( i >= uCutN ) break;',
  '  vec3 d = vPaintPos - uCutA[ i ].xyz;',
  '  vec2 q = vec2( d.x * uCutA[ i ].w + d.z * uCutB[ i ].w, d.z * uCutA[ i ].w - d.x * uCutB[ i ].w );',
  '  if ( abs( q.x ) < uCutB[ i ].x && abs( d.y ) < uCutB[ i ].y && abs( q.y ) < uCutB[ i ].z && iIGN( gl_FragCoord.xy ) < uCutF[ i ] ) discard;',
  '}',
].join('\n');
const MASK = 256;
const HIDE = {
  uHideA: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  uHideB: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  uHide: { value: null },
  uFadeB: FADE.uFadeB,
};
const HIDE_DECL = 'uniform vec4 uHideA[ 2 ];\nuniform vec4 uHideB[ 2 ];\nuniform sampler2D uHide;\nuniform float uFadeB[ 2 ];\n' + IGN;
const HIDE_FRAG = [
  'for ( int i = 0; i < 2; i++ ) {',
  '  vec3 d = vPaintPos - uHideA[ i ].xyz;',
  '  vec2 q = vec2( d.x * uHideA[ i ].w + d.z * uHideB[ i ].w, d.z * uHideA[ i ].w - d.x * uHideB[ i ].w ) / uHideB[ i ].xy;',
  '  if ( d.y > -0.05 && abs( q.x ) < 1.0 && abs( q.y ) < 1.0 && texture2D( uHide, vec2( ( q.x * 0.5 + 0.5 + float( i ) ) * 0.5, q.y * 0.5 + 0.5 ) ).r > 0.5 && iIGN( gl_FragCoord.xy ) < uFadeB[ i ] ) discard;',
  '}',
].join('\n');
const WIN_W = 1024;
const WIN = {
  uWinM: { value: null },
  uWinE: { value: null },
  uWinF: { value: Array.from({ length: 32 }, () => new THREE.Vector4()) },
};
const WIN_DECL = 'uniform vec4 uHideA[ 2 ];\nuniform vec4 uHideB[ 2 ];\nuniform sampler2D uWinM;\nuniform highp sampler2D uWinE;\nuniform vec4 uWinF[ 32 ];\nint winSlot = -1;\nvec4 winE1 = vec4( 0.0 ), winE2 = vec4( 0.0 ), winE3 = vec4( 0.0 );';
const WIN_FRAG = [
  'for ( int i = 0; i < 2; i++ ) {',
  '  vec3 d = vPaintPos - uHideA[ i ].xyz;',
  '  vec2 st = vec2( d.x * uHideA[ i ].w + d.z * uHideB[ i ].w, d.z * uHideA[ i ].w - d.x * uHideB[ i ].w );',
  '  vec2 q = st / max( uHideB[ i ].xy, vec2( 1e-3 ) );',
  '  if ( abs( q.x ) >= 1.0 || abs( q.y ) >= 1.0 ) continue;',
  '  vec4 m = texture2D( uWinM, vec2( ( q.x * 0.5 + 0.5 + float( i ) ) * 0.5, q.y * 0.5 + 0.5 ) );',
  '  int id = int( m.r * 255.0 + 0.5 ) + int( m.g * 255.0 + 0.5 ) * 256 - 1;',
  '  if ( id < 0 || id >= ' + WIN_W + ' ) continue;',
  '  vec4 e0 = texelFetch( uWinE, ivec2( id, i * 4 ), 0 );',
  '  vec4 e1 = texelFetch( uWinE, ivec2( id, i * 4 + 1 ), 0 );',
  '  vec2 r = st - e0.xy;',
  '  float u = dot( r, e0.zw );',
  '  if ( e1.z < 0.5 || abs( r.y * e0.z - r.x * e0.w ) > 0.6 || u < -0.2 || u > e1.y + 0.2 ) continue;',
  '  winSlot = i;',
  '  winE1 = e1;',
  '  winE2 = texelFetch( uWinE, ivec2( id, i * 4 + 2 ), 0 );',
  '  winE3 = texelFetch( uWinE, ivec2( id, i * 4 + 3 ), 0 );',
  '  break;',
  '}',
].join('\n');
const WIN_POST = [
  'if ( winSlot >= 0 && facPane > 0.5 && abs( vWall.x - facWinR.x ) < facWinR.y && ( winE3.x <= 0.0 || facWinR.w <= winE3.x + 0.01 ) ) {',
  '  float sy = winSlot == 0 ? uHideB[ 0 ].z : uHideB[ 1 ].z;',
  '  float base = vPaintPos.y - vWall.y - sy, yf = vPaintPos.y - sy;',
  '  float yc = base + 0.5 * ( facWinR.z + facWinR.w );',
  '  float cu = winE1.x > 0.5 ? winE1.y - facWinR.x : facWinR.x;',
  '  bool door = abs( cu - 0.5 * ( winE2.x + winE2.y ) ) < facWinR.y + 0.5 * ( winE2.y - winE2.x ) + 0.3 || abs( cu - 0.5 * ( winE2.z + winE2.w ) ) < facWinR.y + 0.5 * ( winE2.w - winE2.z ) + 0.3;',
  '  for ( int f = 0; f < 16; f++ ) {',
  '    vec4 w = uWinF[ winSlot * 16 + f ];',
  '    if ( w.z <= 0.0 || yc < w.x || yc >= w.y ) continue;',
  '    float ya = max( base + facWinR.z, w.x + 0.15 ), yb = min( base + facWinR.w, w.y - 0.25 );',
  '    if ( yb - ya >= 0.4 && yf > ya && yf < yb && !( w.w > 0.5 && door ) && iIGN( gl_FragCoord.xy ) < w.z ) discard;',
  '  }',
  '}',
].join('\n');
const WIN_DAY = new THREE.Color('#cfe2ec');
const WIN_NIGHT = new THREE.Color('#1c2638');
const GLASS_DAY = new THREE.Color().setRGB(0.2, 0.23, 0.27);
const GLASS_NIGHT = new THREE.Color().setRGB(0.42, 0.35, 0.25);
const SKY_DAY = new THREE.Color('#eef6fb');
const SKY_NIGHT = new THREE.Color('#2a3448');

function typeOf(name, kind) {
  if (/librar|irving k\. barber|learning centre/i.test(name)) return 'library';
  if (/\bnest\b|student union|life building|commonsblock|dining|marketplace|cafeteria|student centre|save-on-foods/i.test(name)) return 'food';
  if (RES_KINDS.has(kind) || /residence|totem park|vanier|gage|orchard|ponderosa commons|brock commons|tallwood|exchange|thunderbird|fairview|\bhouse$/i.test(name)) return 'residence';
  return 'academic';
}

function area(p) {
  let a = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1];
  return Math.abs(a) / 2;
}

const INT_V = 'varying vec3 vIntW;';
const INT_F = 'varying vec3 vIntW;\nint intSlot = -1;\nuniform vec4 uHideA[ 2 ];\nuniform vec4 uHideB[ 2 ];\nuniform vec4 uWinF[ 32 ];\nuniform float uFadeB[ 2 ];\n' + IGN;
const INT_POS = '#include <project_vertex>\n{\n  vec4 iw = vec4( transformed, 1.0 );\n  #ifdef USE_INSTANCING\n  iw = instanceMatrix * iw;\n  #endif\n  vIntW = ( modelMatrix * iw ).xyz;\n}';
const intFade = (out) => [
  '{',
  '  float fz = 1.0;',
  '  for ( int i = 0; i < 2; i++ ) {',
  '    vec3 d = vIntW - uHideA[ i ].xyz;',
  '    vec2 q = vec2( d.x * uHideA[ i ].w + d.z * uHideB[ i ].w, d.z * uHideA[ i ].w - d.x * uHideB[ i ].w ) / max( uHideB[ i ].xy, vec2( 1e-3 ) );',
  '    if ( abs( q.x ) >= 1.0 || abs( q.y ) >= 1.0 ) continue;',
  '    intSlot = i;',
  '    fz = uFadeB[ i ];',
  ...(out ? [] : [
    '    float y = vIntW.y - uHideB[ i ].z;',
    '    for ( int f = 0; f < 16; f++ ) {',
    '      vec4 w = uWinF[ i * 16 + f ];',
    '      if ( w.y > w.x && y >= w.x - 0.4 && y < w.y - 0.4 ) { fz = min( fz, w.z ); break; }',
    '    }',
  ]),
  '    break;',
  '  }',
  out ? '  if ( intSlot >= 0 && iIGN( gl_FragCoord.xy ) < fz ) discard;' : '  if ( iIGN( gl_FragCoord.xy ) >= fz ) discard;',
  '}',
].join('\n');

function fading(m, out = false) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    Object.assign(shader.uniforms, { uHideA: HIDE.uHideA, uHideB: HIDE.uHideB, uWinF: WIN.uWinF, uFadeB: FADE.uFadeB });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + INT_V).replace('#include <project_vertex>', INT_POS);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + INT_F)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + intFade(out));
  };
  m.customProgramCacheKey = () => key + (out ? '-fadeout' : '-fadein');
  return m;
}

function indoorMaterial() {
  const m = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), { snow: false });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.uIndoor = INDOOR;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uIndoor;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uIndoor;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 0.35;\nreflectedLight.directSpecular *= 0.2;\nreflectedLight.indirectDiffuse *= 0.6;');
  };
  m.customProgramCacheKey = () => 'paint-indoor';
  return m;
}

function cutShell(root) {
  const seen = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (seen.has(m)) continue;
      const key = m.customProgramCacheKey();
      if (!key.startsWith('paint') || key.includes('fade')) continue;
      seen.add(m);
      const ground = m.defines?.PAINT_GROUND !== undefined;
      const prev = m.onBeforeCompile;
      m.onBeforeCompile = (shader, renderer) => {
        prev.call(m, shader, renderer);
        const fac = shader.fragmentShader.includes('facade( diffuseColor.rgb );');
        Object.assign(shader.uniforms, ground ? HIDE : fac ? { ...CUT, ...WIN, uHideA: HIDE.uHideA, uHideB: HIDE.uHideB } : CUT);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\n' + (ground ? HIDE_DECL : fac ? CUT_DECL + '\n' + WIN_DECL : CUT_DECL))
          .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + (ground ? HIDE_FRAG : fac ? CUT_FRAG + '\n' + WIN_FRAG : CUT_FRAG))
          .replace('facade( diffuseColor.rgb );', 'facade( diffuseColor.rgb );\n' + (fac ? WIN_POST : ''));
      };
      m.customProgramCacheKey = () => key + '-cut';
    }
  });
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const LABELS = { academic: 'Hallway', library: 'Library', food: 'Food court', residence: 'Hallway' };

export class Interiors {
  constructor(data, world, physics, scene) {
    this.physics = physics;
    this.open = new Map();
    this.inside = null;
    this.prompt = '';
    this.action = null;
    this.items = [];
    if (!INTERIORS) return;
    this.land = data.land.p;
    this.byRec = new Map(physics.list.map((rec, i) => [rec, i]));
    this.items = data.buildings.map((b, i) => {
      const rec = physics.list[i], kind = b.k || 'yes';
      let name = b.n || null;
      if (!name) {
        const cx = (rec.minx + rec.maxx) / 2, cz = (rec.minz + rec.maxz) / 2;
        name = NAMED.find((n) => Math.hypot(cx - n.x, cz - n.z) < n.r)?.name || null;
      }
      const spec = SPECS.find((sp) => (sp.name && sp.name === b.n) || (sp.at && physics.contains(rec, sp.at[0], sp.at[1]))) || null;
      if (spec?.title) name = spec.title;
      const ok = !b.skip && (b.m || 0) < 0.5 && b.H >= 2.8 && !SKIP_KINDS.has(kind) && !(b.id >= 9990 && !b.n) && area(b.p) >= 35;
      return { b, rec, ok, spec, name: name || (RES_KINDS.has(kind) ? 'Residence' : 'Building'), type: spec?.type || typeOf(name || '', kind), seed: (b.id * 7919 + i * 131 + 17) >>> 0, doors: null };
    });
    for (const it of this.items) {
      if (!it.spec) continue;
      it.frame = obb(it.spec.ring || it.b.p);
      it.absorb = [];
      for (const [x, z] of it.spec.absorb || []) physics.query(x, z, x, z, (r) => { if (r !== it.rec && physics.contains(r, x, z) && !it.absorb.includes(r)) it.absorb.push(r); });
      for (const r of it.absorb) { const o = this.items[this.byRec.get(r)]; if (o) o.ok = false; }
    }
    this.group = new THREE.Group();
    scene.add(this.group);
    this.mat = fading(indoorMaterial());
    this.lightMat = fading(new THREE.MeshBasicMaterial({ color: '#fff3d8' }));
    this.lampMat = new THREE.MeshBasicMaterial({ color: '#fff3d8' });
    this.skyMat = fading(new THREE.MeshBasicMaterial({ color: SKY_DAY.clone() }));
    this.winMat = fading(new THREE.MeshBasicMaterial({ color: WIN_DAY.clone(), transparent: true, opacity: 0.22, depthWrite: false }));
    const winPrev = this.winMat.onBeforeCompile;
    this.winMat.onBeforeCompile = (shader, renderer) => {
      winPrev(shader, renderer);
      Object.assign(shader.uniforms, WIN_OUT);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uWinOut;\nuniform float uWinIn[ 2 ];')
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor = intSlot >= 0 ? mix( uWinOut, gl_FragColor, uWinIn[ intSlot ] ) : uWinOut;');
    };
    this.winMat.customProgramCacheKey = () => 'int-window-glass';
    this.glassMat = fading(new THREE.MeshBasicMaterial({ color: GLASS_DAY.clone() }), true);
    const block = propGeometry('block');
    const doorMesh = (mat, n) => {
      const m = new THREE.InstancedMesh(block, mat, n);
      m.count = 0;
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    };
    this.frames = doorMesh(paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), { snow: false }), 6000);
    this.frames.receiveShadow = true;
    this.glass = doorMesh(this.glassMat, 800);
    this.lamps = doorMesh(this.lampMat, 800);
    this.cutSt = new Array(CUT_N).fill(null);
    this.prepped = [];
    this.job = null;
    this.shops = world.storefronts || null;
    this.tick = 0;
    this.doorFocus = null;
    this.stamp = 0;
    const canvas = document.createElement('canvas');
    canvas.width = MASK * 2;
    canvas.height = MASK;
    this.hide = canvas.getContext('2d');
    HIDE.uHide.value = new THREE.CanvasTexture(canvas);
    HIDE.uHide.value.flipY = false;
    HIDE.uHide.value.generateMipmaps = false;
    HIDE.uHide.value.minFilter = THREE.LinearFilter;
    const wc = document.createElement('canvas');
    wc.width = MASK * 4;
    wc.height = MASK * 2;
    this.winMask = wc.getContext('2d');
    WIN.uWinM.value = new THREE.CanvasTexture(wc);
    WIN.uWinM.value.flipY = false;
    WIN.uWinM.value.generateMipmaps = false;
    WIN.uWinM.value.minFilter = WIN.uWinM.value.magFilter = THREE.NearestFilter;
    WIN.uWinE.value = new THREE.DataTexture(new Float32Array(WIN_W * 8 * 4), WIN_W, 8, THREE.RGBAFormat, THREE.FloatType);
    WIN.uWinE.value.minFilter = WIN.uWinE.value.magFilter = THREE.NearestFilter;
    this.updateHide();
    physics.extra.push(this);
    physics.interiors = this;
    cutShell(world.group);
  }

  doorsFor(it) {
    if (it.doors) return it.doors;
    if (it.spec?.doors) return this.specDoors(it);
    const { b, rec } = it, p = b.p, n = p.length / 2, ph = this.physics, base = baseOf(b);
    const cands = [];
    let k = it.seed;
    const rand = () => ((k = (k * 1664525 + 1013904223) >>> 0) / 4294967296);
    const solidAt = (x, z) => {
      const top = ph.buildingAt(x, z);
      return top && top !== rec && !this.isMember(top, rec) ? top : null;
    };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = p[i * 2], az = p[i * 2 + 1], dx = p[j * 2] - ax, dz = p[j * 2 + 1] - az, len = Math.hypot(dx, dz);
      const r = rand();
      if (len < DOOR_W + 1.4) continue;
      const ex = dx / len, ez = dz / len;
      let nx = ez, nz = -ex;
      if (ph.contains(rec, ax + dx / 2 + nx * 0.5, az + dz / 2 + nz * 0.5)) { nx = -nx; nz = -nz; }
      const u = len < 7 ? len / 2 : len * (0.3 + r * 0.4);
      const x = ax + ex * u, z = az + ez * u;
      if (!ph.contains(rec, x - nx * 1.3, z - nz * 1.3) || solidAt(x - nx * 1.3, z - nz * 1.3)) continue;
      const clear = [-1.7, 0, 1.7].every((o) => {
        const qx = x + nx * 1.6 + ex * o, qz = z + nz * 1.6 + ez * o;
        return !ph.buildingAt(qx, qz) && pointInRing(this.land, qx, qz);
      });
      const g = heightAt(x + nx * 1.6, z + nz * 1.6);
      if (clear) cands.push({ x, z, nx, nz, ex, ez, edge: i, u, g, score: len * (0.6 + r) - Math.max(0, g - base - 0.3) * 20 });
    }
    cands.sort((a2, b2) => b2.score - a2.score);
    const want = area(p) < 250 ? 1 : area(p) < 1500 ? 2 : 3;
    const doors = [];
    it.floor = base;
    for (const c of cands) {
      if (doors.length >= want) break;
      if (doors.some((d) => Math.hypot(d.x - c.x, d.z - c.z) < 10)) continue;
      if (!doors.length) it.floor = Math.min(Math.max(base, c.g), rec.top - 2.8);
      else if (c.g > it.floor + 0.3 || c.g < it.floor - 0.8) continue;
      doors.push(c);
    }
    for (const d of doors) Object.assign(d, { f: 0, y: it.floor + GROUND, rise: Math.max(0, it.floor - d.g) });
    it.doors = doors;
    return doors;
  }

  specDoors(it) {
    const { spec, rec } = it, ring = spec.ring || it.b.p, n = ring.length / 2, fr = it.frame;
    const c = Math.cos(fr.a), sn = Math.sin(fr.a);
    const cands = spec.doors.map((d) => {
      const x0 = d.x ?? fr.x + c * d.s - sn * d.t, z0 = d.z ?? fr.z + sn * d.s + c * d.t;
      let best = null;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, ax = ring[i * 2], az = ring[i * 2 + 1], dx = ring[j * 2] - ax, dz = ring[j * 2 + 1] - az, len = Math.hypot(dx, dz);
        if (len < DOOR_W + 0.6) continue;
        const u = Math.max(DOOR_W / 2 + 0.25, Math.min(len - DOOR_W / 2 - 0.25, ((x0 - ax) * dx + (z0 - az) * dz) / len));
        const ex = dx / len, ez = dz / len, x = ax + ex * u, z = az + ez * u, dist = Math.hypot(x - x0, z - z0);
        if (!best || dist < best.dist) best = { x, z, ex, ez, edge: i, u, dist };
      }
      let nx = best.ez, nz = -best.ex;
      if (pointInRing(ring, best.x + nx * 0.5, best.z + nz * 0.5)) { nx = -nx; nz = -nz; }
      const g = heightAt(best.x + nx * 1.6, best.z + nz * 1.6);
      const blocked = [1, 2.5, 4].some((o) => {
        const qx = best.x + nx * o, qz = best.z + nz * o;
        let hit = false;
        this.physics.query(qx, qz, qx, qz, (r) => { if (r !== rec && !it.absorb.includes(r) && r.m < g + 2 && r.H > g + 0.4 && this.physics.contains(r, qx, qz)) hit = true; });
        return hit;
      });
      return blocked ? null : { ...best, nx, nz, g, want: d.f, name: d.name };
    }).filter(Boolean);
    if (!cands.length) return (it.doors = []);
    const ys = levelYs(spec.H ?? rec.top - baseOf(it.b), spec);
    const entry = spec.entry || 0, lo = Math.min(...cands.map((d) => d.g));
    it.floor = (spec.levels ? cands[0].g : Math.max(...cands.filter((d) => d.g <= lo + 2.6).map((d) => d.g))) + GROUND - ys[entry];
    const doors = [];
    for (const d of cands) {
      let best = null;
      for (let f = 0; f < ys.length; f++) {
        if ((d.want != null && f !== d.want) || (!spec.levels && f > 0)) continue;
        const rise = it.floor + ys[f] - d.g - GROUND;
        if (rise < -0.35 || rise > 2.6) continue;
        if (!best || Math.abs(rise) < Math.abs(best.rise)) best = { f, rise };
      }
      if (!best || doors.some((o) => Math.hypot(o.x - d.x, o.z - d.z) < DOOR_W + 0.4)) continue;
      doors.push({ ...d, f: best.f, y: it.floor + ys[best.f], rise: Math.max(0, best.rise) });
    }
    it.doors = doors;
    return doors;
  }

  isMember(m, rec) {
    if (m === rec || m.minx < rec.minx - 3 || m.maxx > rec.maxx + 3 || m.minz < rec.minz - 3 || m.maxz > rec.maxz + 3) return false;
    const r = m.rings[0];
    for (let i = 0; i < r.length; i += 2) {
      if (!this.physics.contains(rec, r[i], r[i + 1]) && this.physics.closest(rec, r[i], r[i + 1])[2] > 6.25) return false;
    }
    return true;
  }

  prepare(it) {
    if (it.prep) return it.prep;
    const rec = it.rec;
    const doors = this.doorsFor(it), y = it.floor;
    const fac = !it.spec?.ring && !it.spec?.levels && it.b.fac, dy = baseOf(it.b) - y, H = it.spec?.H ?? rec.top - y;
    let ys = null;
    if (fac) {
      ys = [GROUND];
      for (let k = 1; fac.fh > 0; k++) {
        const fy = fac.gh + (k - 1) * fac.fh + dy;
        if (fy > H - 2.6) break;
        if (fy >= ys[ys.length - 1] + 2.8) ys.push(fy);
      }
    }
    const plan = new Plan({ rings: it.spec?.ring ? [it.spec.ring] : rec.rings, H, type: it.type, name: it.name, seed: it.seed, doors, spec: it.spec, ys });
    if (fac) {
      const segs = [toRing(it.b.p, true), ...(it.b.h || []).map((h) => toRing(h, false))].flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]]));
      for (const e of plan.edges) {
        const [ax, az] = plan.world(e.a[0], e.a[1]), [bx, bz] = plan.world(e.a[0] + e.ux * e.len, e.a[1] + e.uy * e.len);
        for (const [p, q] of segs) {
          const fwd = Math.hypot(p[0] - ax, p[1] - az) + Math.hypot(q[0] - bx, q[1] - bz), back = Math.hypot(p[0] - bx, p[1] - bz) + Math.hypot(q[0] - ax, q[1] - az);
          if (Math.min(fwd, back) > 0.15) continue;
          const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
          e.fac = { flip: back < fwd, len, dy, pod: fac.pod, rects: facadeWindows(fac, len) };
          break;
        }
      }
    }
    it.prep = { plan, floors: new Map() };
    return it.prep;
  }

  unprepare(it) {
    if (!it.prep) return;
    for (const data of it.prep.floors.values()) data.geo.dispose();
    it.prep = null;
  }

  *jobSteps(plan, f) {
    const steps = plan.buildSteps(f);
    let r;
    while (!(r = steps.next()).done) yield;
    yield* this.withKinds(r.value);
    return r.value;
  }

  *withKinds(data) {
    const kinds = new Map();
    const q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const add = (k, mat, x) => {
      if (!kinds.has(k)) kinds.set(k, { mat, list: [] });
      pos.set(x.s, x.y, x.t);
      q.setFromAxisAngle(up, x.rot);
      sc.set(x.sx || 1, x.sy || 1, x.sz || 1);
      kinds.get(k).list.push({ s: x.s, t: x.t, m: new THREE.Matrix4().compose(pos, q, sc), color: x.color && new THREE.Color(x.color) });
    };
    for (let i = 0; i < data.props.length; i++) {
      const p = data.props[i];
      add(p.k, this.mat, p);
      if (i % 200 === 199) yield;
    }
    for (const l of data.lights) add('light', this.lightMat, { s: l.s, y: l.y, t: l.t, rot: 0, sx: l.w, sy: 0.04, sz: l.d });
    for (const l of data.sky || []) add('sky', this.skyMat, { s: l.s, y: l.y, t: l.t, rot: 0, sx: l.w, sy: 0.04, sz: l.d });
    for (const b of data.windows) add('window', this.winMat, { s: b.s, y: b.y0, t: b.t, rot: Math.atan2(-b.uy, b.ux), sx: b.hu * 2, sy: b.y1 - b.y0, sz: b.hv * 2 });
    data.kinds = kinds;
  }

  startJob(it, st, f) {
    const plan = st ? st.plan : it.prep.plan;
    if (this.job && this.job.it === it && this.job.f === f && this.job.plan === plan) {
      this.job.st = st;
      return;
    }
    this.job = { it, st, plan, f, steps: this.jobSteps(plan, f), result: null };
  }

  stepJob(budget) {
    const job = this.job, t0 = performance.now();
    while (!job.result) {
      const r = job.steps.next();
      if (r.done) job.result = r.value;
      else if (performance.now() - t0 > budget) return false;
    }
    if (performance.now() - t0 > budget / 2) return false;
    this.job = null;
    this.finishJob(job, job.result);
    return true;
  }

  finishJob(job, data) {
    const { it, st, f } = job;
    if (st && this.open.get(it.rec) === st && !st.floors.has(f)) this.addFloor(st, f, data);
    else if (!st && it.prep?.plan === job.plan && !it.prep.floors.has(f)) it.prep.floors.set(f, data);
    else data.geo.dispose();
    this.tick = Math.min(this.tick, 0);
  }

  addFloor(st, f, data) {
    const mesh = new THREE.Mesh(data.geo, this.mat);
    st.group.add(mesh);
    st.floors.set(f, { ...data, mesh });
    if (!st.ff.has(f)) st.ff.set(f, 0);
    this.instance(st);
    this.reindex(st);
  }

  openBuilding(it) {
    const { plan } = this.prepare(it);
    const rec = it.rec, y = it.floor;
    const group = new THREE.Group();
    group.position.set(plan.o.x, y, plan.o.z);
    group.rotation.y = -plan.o.a;
    this.group.add(group);
    const members = [];
    this.physics.query(rec.minx, rec.minz, rec.maxx, rec.maxz, (m) => { if (m !== rec && !m.open && this.isMember(m, rec)) members.push([m, m.m]); });
    for (const m of it.absorb || []) if (!members.some(([x]) => x === m)) members.push([m, m.m]);
    for (const [m] of members) m.m = Math.max(m.m, rec.H, y + plan.H);
    rec.open = true;
    const bb = { minx: Infinity, minz: Infinity, maxx: -Infinity, maxz: -Infinity };
    for (const r of plan.rings) {
      for (let i = 0; i < r.length; i += 2) {
        const [x, z] = plan.world(r[i], r[i + 1]);
        bb.minx = Math.min(bb.minx, x - MARGIN); bb.maxx = Math.max(bb.maxx, x + MARGIN);
        bb.minz = Math.min(bb.minz, z - MARGIN); bb.maxz = Math.max(bb.maxz, z + MARGIN);
      }
    }
    const st = { it, plan, group, y, bb, floors: new Map(), inst: [], kinds: new Map(), grid: new Map(), members, fade: 0, ff: new Map(), closing: false, inK: 0 };
    this.open.set(rec, st);
    this.reindex(st);
    return st;
  }

  closeBuilding(st) {
    for (const fl of st.floors.values()) fl.mesh.geometry.dispose();
    for (const m of st.inst) m.dispose();
    this.unprepare(st.it);
    this.group.remove(st.group);
    for (const [m, m0] of st.members) m.m = m0;
    st.it.rec.open = false;
    this.open.delete(st.it.rec);
  }

  setFloors(st, want, at) {
    let changed = false;
    for (const [f, fl] of st.floors) {
      if (want.has(f)) continue;
      fl.mesh.geometry.dispose();
      st.group.remove(fl.mesh);
      st.floors.delete(f);
      changed = true;
    }
    if (changed) {
      this.instance(st);
      this.reindex(st);
    }
    const missing = [...want].filter((f) => !st.floors.has(f)).sort((a, b) => Math.abs(a - at) - Math.abs(b - at));
    if (!missing.length) return false;
    const f = missing[0], ready = st.it.prep?.floors.get(f);
    if (ready) {
      st.it.prep.floors.delete(f);
      this.addFloor(st, f, ready);
      return missing.length > 1;
    }
    const urgent = st === this.inside && f === at;
    if (urgent || !this.job?.st || this.job.st === st) this.startJob(st.it, st, f);
    if (urgent) this.stepJob(Infinity);
    return true;
  }

  instance(st) {
    const lists = new Map();
    for (const fl of st.floors.values()) {
      for (const [k, { mat, list }] of fl.kinds) {
        if (!lists.has(k)) lists.set(k, { mat, list: [] });
        for (const x of list) lists.get(k).list.push(x);
      }
    }
    for (const [k, mesh] of st.kinds) if (!lists.has(k)) mesh.userData.list = [];
    for (const [k, { mat, list }] of lists) {
      let mesh = st.kinds.get(k);
      if (mesh && mesh.instanceMatrix.count < list.length) {
        st.group.remove(mesh);
        mesh.dispose();
        st.inst.splice(st.inst.indexOf(mesh), 1);
        mesh = null;
      }
      if (!mesh) {
        mesh = new THREE.InstancedMesh(k === 'light' || k === 'window' || k === 'sky' ? propGeometry('block') : propGeometry(k), mat, Math.ceil(list.length * 1.5) + 8);
        mesh.count = 0;
        mesh.visible = false;
        mesh.frustumCulled = false;
        st.group.add(mesh);
        st.inst.push(mesh);
        st.kinds.set(k, mesh);
      }
      mesh.userData = { k, list, range: RANGE[k] || 30 };
    }
    st.cullAt = null;
  }

  cull(st, at) {
    const [s, t] = st.plan.local(at.x, at.z), inside = st === this.inside;
    if (st.cullAt && st.cullAt[2] === inside && Math.hypot(s - st.cullAt[0], t - st.cullAt[1]) < 3) return;
    st.cullAt = [s, t, inside];
    for (const mesh of st.inst) {
      const { list } = mesh.userData;
      const range = st === this.inside || mesh.userData.k === 'window' ? mesh.userData.range : Math.min(mesh.userData.range, 14);
      let n = 0;
      for (const x of list) {
        if ((x.s - s) ** 2 + (x.t - t) ** 2 > range * range) continue;
        mesh.setMatrixAt(n, x.m);
        if (x.color) mesh.setColorAt(n, x.color);
        n++;
      }
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  reindex(st) {
    const grid = new Map();
    const add = (b) => {
      const ex = Math.abs(b.ux) * b.hu + Math.abs(b.uy) * b.hv, ey = Math.abs(b.uy) * b.hu + Math.abs(b.ux) * b.hv;
      for (let ix = Math.floor((b.s - ex) / CELL); ix <= Math.floor((b.s + ex) / CELL); ix++) {
        for (let iz = Math.floor((b.t - ey) / CELL); iz <= Math.floor((b.t + ey) / CELL); iz++) {
          const key = (ix + 2000) * 4096 + iz + 2000;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(b);
        }
      }
    };
    st.plan.boxes.forEach(add);
    for (const fl of st.floors.values()) fl.boxes.forEach(add);
    st.grid = grid;
  }

  near(st, s, t, r, fn) {
    const stamp = ++this.stamp;
    for (let ix = Math.floor((s - r) / CELL); ix <= Math.floor((s + r) / CELL); ix++) {
      for (let iz = Math.floor((t - r) / CELL); iz <= Math.floor((t + r) / CELL); iz++) {
        const list = st.grid.get((ix + 2000) * 4096 + iz + 2000);
        if (!list) continue;
        for (const b of list) {
          if (b.q === stamp) continue;
          b.q = stamp;
          fn(b);
        }
      }
    }
  }

  ceiling(P, s, t, y) {
    for (let f = 1; f < P.levels; f++) if (P.ys[f] - 0.25 > y + 0.5 && !P.inHole(f, s, t)) return P.ys[f] - 0.25;
    return P.H - 0.3 > y + 0.5 ? P.H - 0.3 : null;
  }

  resolve(pos, r, height) {
    let hit = null;
    for (const st of this.open.values()) {
      const rec = st.it.rec, P = st.plan, bb = st.bb;
      if (pos.x < bb.minx || pos.x > bb.maxx || pos.z < bb.minz || pos.z > bb.maxz) continue;
      const [s0, t0] = P.local(pos.x, pos.z), y = pos.y - st.y;
      let s = s0, t = t0;
      this.near(st, s, t, r + 0.1, (b) => {
        if (y >= b.y1 - STEP || y + height <= b.y0) return;
        const dx = s - b.s, dy = t - b.t;
        let u = dx * b.ux + dy * b.uy, v = -dx * b.uy + dy * b.ux;
        const au = Math.abs(u), av = Math.abs(v);
        if (au < b.hu && av < b.hv) {
          if (b.hu - au < b.hv - av) u = Math.sign(u || 1) * (b.hu + r);
          else v = Math.sign(v || 1) * (b.hv + r);
        } else {
          const cu = Math.max(-b.hu, Math.min(b.hu, u)), cv = Math.max(-b.hv, Math.min(b.hv, v));
          const du = u - cu, dv = v - cv, d2 = du * du + dv * dv;
          if (d2 >= r * r) return;
          const d = Math.sqrt(d2) || 1e-6;
          u = cu + (du / d) * r;
          v = cv + (dv / d) * r;
        }
        s = b.s + u * b.ux - v * b.uy;
        t = b.t + u * b.uy + v * b.ux;
      });
      if (P.inside(s, t)) {
        const c = this.ceiling(P, s, t, y);
        if (c != null && y + height > c) pos.y = st.y + Math.max(c - height, y - 0.4);
      }
      if (s === s0 && t === t0) continue;
      const [x, z] = P.world(s, t);
      const nx = x - pos.x, nz = z - pos.z, l = Math.hypot(nx, nz);
      if (l < 1e-6) continue;
      pos.x = x;
      pos.z = z;
      hit = { b: rec, nx: nx / l, nz: nz / l };
    }
    return hit;
  }

  groundAt(x, z, y, h) {
    for (const st of this.open.values()) {
      const P = st.plan, bb = st.bb;
      if (x < bb.minx || x > bb.maxx || z < bb.minz || z > bb.maxz) continue;
      const [s, t] = P.local(x, z);
      const ins = P.inside(s, t), lim = y - st.y + STEP;
      let g = ins ? P.ys[0] : -Infinity;
      if (ins) {
        for (let f = 1; f < P.levels && P.ys[f] <= lim; f++) if (P.ys[f] > g && !P.inHole(f, s, t)) g = P.ys[f];
        if (P.H <= lim && P.H > g) g = P.H;
        for (const rp of P.ramps) {
          if (s < rp.s0 || s > rp.s1 || t < rp.t0 || t > rp.t1) continue;
          const ry = P.rampY(rp, s, t);
          if (ry <= lim && ry > g) g = ry;
        }
      }
      this.near(st, s, t, 0, (b) => {
        if (b.y1 > lim || b.y1 <= g) return;
        const dx = s - b.s, dy = t - b.t;
        if (Math.abs(dx * b.ux + dy * b.uy) <= b.hu && Math.abs(-dx * b.uy + dy * b.ux) <= b.hv) g = b.y1;
      });
      if (ins) h = st.y + g;
      else if (st.y + g > h) h = st.y + g;
    }
    return h;
  }

  blocked(x, wy, z) {
    for (const st of this.open.values()) {
      const P = st.plan, bb = st.bb;
      if (x < bb.minx || x > bb.maxx || z < bb.minz || z > bb.maxz) continue;
      const dx0 = x - P.o.x, dz0 = z - P.o.z, s = dx0 * P.ca + dz0 * P.sa, t = -dx0 * P.sa + dz0 * P.ca, y = wy - st.y;
      const stamp = ++this.stamp;
      for (let ix = Math.floor((s - 0.25) / CELL); ix <= Math.floor((s + 0.25) / CELL); ix++) {
        for (let iz = Math.floor((t - 0.25) / CELL); iz <= Math.floor((t + 0.25) / CELL); iz++) {
          const list = st.grid.get((ix + 2000) * 4096 + iz + 2000);
          if (!list) continue;
          for (const b of list) {
            if (b.q === stamp) continue;
            b.q = stamp;
            if (y < b.y0 - 0.15 || y > b.y1 + 0.15) continue;
            const dx = s - b.s, dy = t - b.t;
            if (Math.abs(dx * b.ux + dy * b.uy) < b.hu + 0.22 && Math.abs(-dx * b.uy + dy * b.ux) < b.hv + 0.22 && !(b.edge && st.fade >= 1 && st.ff.get(P.floorAt(y)) >= 1 && P.windowAt(b.edge, s, t, y))) return true;
          }
        }
      }
      if (!P.inside(s, t)) continue;
      if (y < P.ys[0] + 0.12) return true;
      for (let f = 1; f < P.levels; f++) if (y > P.ys[f] - 0.45 && y < P.ys[f] + 0.15 && !P.inHole(f, s, t)) return true;
      if (y > P.H - 0.45 && y < P.H + 0.12) return true;
      for (const rp of P.ramps) {
        if (s < rp.s0 || s > rp.s1 || t < rp.t0 || t > rp.t1) continue;
        const ry = P.rampY(rp, s, t);
        if (y < ry + 0.12 && y > ry - 0.6) return true;
      }
    }
    return false;
  }

  update(dt, pos, glow) {
    if (!INTERIORS) return;
    INDOOR.value.copy(INDOOR_DAY).lerp(INDOOR_NIGHT, glow);
    const sky = PAINT.uSkyTint.value;
    WIN_OUT.uWinOut.value.set(sky.r * 0.22 + 0.01, sky.g * 0.22 + 0.012, sky.b * 0.22 + 0.016, 0.7).lerp(WIN_OUT_NIGHT, glow);
    this.winMat.color.copy(WIN_DAY).lerp(WIN_NIGHT, glow);
    this.glassMat.color.copy(GLASS_DAY).lerp(GLASS_NIGHT, glow);
    this.skyMat.color.copy(SKY_DAY).lerp(SKY_NIGHT, glow);
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = 0.2;
      this.refresh(pos);
    }
    if (this.job) this.stepJob(3);
    const k = dt / FADE_T;
    let closed = false;
    for (const st of this.open.values()) {
      st.fade = st.closing ? st.fade - k : Math.min(1, st.fade + k);
      st.inK = Math.max(0, Math.min(1, st.inK + (st === this.inside ? k : -k)));
      for (const [f, v] of st.ff) if (v < 1) st.ff.set(f, Math.min(1, v + k));
      if (st.closing && st.fade <= 0) {
        this.closeBuilding(st);
        closed = true;
      }
    }
    if (closed) {
      this.updateHide();
      if (this.doorFocus) this.updateDoors(this.doorFocus);
      this.updateCuts();
    }
    this.writeFade();
    for (const st of this.open.values()) this.cull(st, pos);
    this.updatePrompt(pos);
  }

  dist(rec, pos) {
    return this.physics.contains(rec, pos.x, pos.z) ? 0 : Math.sqrt(this.physics.closest(rec, pos.x, pos.z)[2]);
  }

  refresh(pos) {
    const want = [];
    this.physics.query(pos.x - OPEN_R, pos.z - OPEN_R, pos.x + OPEN_R, pos.z + OPEN_R, (rec) => {
      const it = this.items[this.byRec.get(rec)];
      if (!it?.ok) return;
      const d = this.dist(rec, pos);
      if (d < OPEN_R) want.push([d, it]);
    });
    want.sort((a, b) => a[0] - b[0]);
    const keep = new Set(want.filter(([, it]) => this.doorsFor(it).length).slice(0, MAX_OPEN).map(([, it]) => it.rec));
    let changed = false;
    let need = 0;
    for (const rec of keep) if (!this.open.has(rec)) need++;
    for (const st of this.open.values()) {
      if (keep.has(st.it.rec) || st === this.inside) st.closing = false;
      else if (this.dist(st.it.rec, pos) > CLOSE_R || this.open.size + need > MAX_OPEN) st.closing = true;
    }
    for (const rec of keep) if (!this.open.has(rec) && this.open.size < MAX_OPEN) { this.openBuilding(this.items[this.byRec.get(rec)]); changed = true; }
    for (const it of this.prepped) if (!it.rec.open && this.dist(it.rec, pos) > CLOSE_R + 10) this.unprepare(it);
    this.prepped = this.prepped.filter((it) => it.prep);
    if (changed) this.updateHide();
    this.inside = null;
    for (const st of this.open.values()) {
      const [s, t] = st.plan.local(pos.x, pos.z);
      if (st.plan.inside(s, t) && pos.y - st.y < st.plan.H - 0.4 && pos.y - st.y > st.plan.ys[0] - 1.5) this.inside = st;
    }
    let busy = false;
    for (const st of this.open.values()) {
      const P = st.plan, f = st === this.inside ? P.floorAt(pos.y - st.y) : P.entry;
      const all = P.spec && st === this.inside ? P.ys.map((_, k) => k) : [f - 1, f, f + 1];
      if (this.setFloors(st, new Set(all.filter((k) => k >= 0 && k < P.levels && (st === this.inside || k === P.entry || (P.spec && k === P.entry - 1)))), f)) busy = true;
    }
    if (!busy && !changed) this.prepareNext(pos);
    if (changed || !this.doorFocus || Math.hypot(pos.x - this.doorFocus.x, pos.z - this.doorFocus.z) > 20) this.updateDoors(pos);
    this.updateCuts();
  }

  prepareNext(pos) {
    if (this.job || this.prepped.length >= MAX_OPEN + 2) return;
    let best = null;
    this.physics.query(pos.x - PREP_R, pos.z - PREP_R, pos.x + PREP_R, pos.z + PREP_R, (rec) => {
      const it = this.items[this.byRec.get(rec)];
      if (!it?.ok || rec.open || (it.prep && it.prep.floors.has(it.prep.plan.entry))) return;
      const d = this.dist(rec, pos);
      if (d < PREP_R && (!best || d < best[0]) && this.doorsFor(it).length) best = [d, it];
    });
    if (!best) return;
    const it = best[1];
    if (it.prep) this.startJob(it, null, it.prep.plan.entry);
    else {
      this.prepare(it);
      this.prepped.push(it);
      this.tick = Math.min(this.tick, 0.05);
    }
  }

  updateDoors(pos) {
    this.doorFocus = { x: pos.x, z: pos.z };
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    const meshes = [this.frames, this.glass, this.lamps];
    for (const m of meshes) m.count = 0;
    const put = (mesh, d, along, out, y, w, h, depth, color) => {
      if (mesh.count >= mesh.instanceMatrix.count) return;
      p.set(d.x + d.ex * along + d.nx * out, y, d.z + d.ez * along + d.nz * out);
      q.setFromAxisAngle(up, Math.atan2(-d.ez, d.ex));
      sc.set(w, h, depth);
      mesh.setMatrixAt(mesh.count, m4.compose(p, q, sc));
      if (color) mesh.setColorAt(mesh.count, col.set(color));
      mesh.count++;
    };
    this.physics.query(pos.x - DOOR_R, pos.z - DOOR_R, pos.x + DOOR_R, pos.z + DOOR_R, (rec) => {
      const it = this.items[this.byRec.get(rec)];
      if (!it?.ok) return;
      const cx = (rec.minx + rec.maxx) / 2, cz = (rec.minz + rec.maxz) / 2;
      if (Math.hypot(cx - pos.x, cz - pos.z) > DOOR_R) return;
      const open = this.open.has(rec), doors = this.doorsFor(it);
      for (const d of doors) {
        const y = d.y;
        if (d.rise >= 0.2) {
          const n = Math.ceil(d.rise / 0.19);
          for (let k = 1; k < n; k++) put(this.frames, d, 0, 0.9 + (k - 0.5) * 0.3, y - d.rise - 0.6, DOOR_W + 0.6, 0.6 + d.rise - (k * d.rise) / n, 0.3, k % 2 ? '#a3a5a1' : '#9a9c98');
        }
        for (const s of [-1, 1]) put(this.frames, d, s * (DOOR_W / 2 + 0.12), 0.1, y, 0.24, DOOR_H + 0.25, 0.22, '#3d434a');
        put(this.frames, d, 0, 0.1, y + DOOR_H, DOOR_W + 0.48, 0.28, 0.22, '#3d434a');
        put(this.frames, d, 0, 0.75, y + DOOR_H + 0.42, DOOR_W + 1.4, 0.12, 1.5, '#56606b');
        const low = Math.min(-0.86, heightAt(d.x + d.nx * 1.1, d.z + d.nz * 1.1) - y - 0.3);
        put(this.frames, d, 0, 0.55, y + low, DOOR_W + 0.8, 0.02 - low, 1.1, '#a3a5a1');
        put(this.lamps, d, 0, 0.9, y + DOOR_H + 0.36, 0.6, 0.05, 0.3);
        put(this.glass, d, 0, 0.04, y, DOOR_W, DOOR_H, 0.05);
        if (!open) put(this.frames, d, 0, 0.05, y, 0.07, DOOR_H, 0.08, '#3d434a');
      }
    });
    for (const m of meshes) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  updateCuts() {
    const A = CUT.uCutA.value, B = CUT.uCutB.value;
    let n = 0;
    const put = (x, y, z, c, s, hx, hy, hz, st = null) => {
      if (n >= CUT_N) return;
      A[n].set(x, y, z, c);
      B[n].set(hx, hy, hz, s);
      this.cutSt[n] = st;
      n++;
    };
    if (this.inside) {
      const P = this.inside.plan;
      put(P.o.x, this.inside.y + (P.ys[0] + P.H) / 2 - 0.36, P.o.z, P.ca, P.sa, P.L / 2 - 0.4, (P.H - P.ys[0]) / 2 + 0.24, P.W / 2 - 0.4);
    }
    for (const st of this.open.values()) for (const d of st.plan.doors) put(d.x, d.y + DOOR_H / 2 + 0.04, d.z, d.ex, d.ez, DOOR_W / 2, DOOR_H / 2 - 0.02, 0.45, st);
    CUT.uCutN.value = n;
    this.cutSt.fill(null, n);
    this.writeFade();
  }

  updateHide() {
    const g = this.hide;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#000';
    g.fillRect(0, 0, MASK * 2, MASK);
    const A = HIDE.uHideA.value, B = HIDE.uHideB.value;
    for (const a of A) a.set(0, 1e9, 0, 1);
    [...this.open.values()].slice(0, 2).forEach((st, i) => {
      const P = st.plan;
      let hs = 0, ht = 0;
      for (const r of P.rings) for (let k = 0; k < r.length; k += 2) { hs = Math.max(hs, Math.abs(r[k])); ht = Math.max(ht, Math.abs(r[k + 1])); }
      hs += 1;
      ht += 1;
      A[i].set(P.o.x, st.y + P.ys[0] + 0.01, P.o.z, P.ca);
      B[i].set(hs, ht, st.y, P.sa);
      g.setTransform(MASK / (2 * hs), 0, 0, MASK / (2 * ht), (i + 0.5) * MASK, MASK / 2);
      g.beginPath();
      for (const r of P.rings) {
        for (let k = 0; k < r.length; k += 2) if (k) g.lineTo(r[k], r[k + 1]); else g.moveTo(r[k], r[k + 1]);
        g.closePath();
      }
      g.fillStyle = '#fff';
      g.fill('evenodd');
      g.lineWidth = 0.4;
      g.strokeStyle = '#000';
      g.stroke();
    });
    HIDE.uHide.value.needsUpdate = true;
    this.updateWindowMask();
  }

  updateWindowMask() {
    const g = this.winMask, E = WIN.uWinE.value.image.data, W = MASK * 2;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#000';
    g.fillRect(0, 0, W * 2, W);
    E.fill(0);
    [...this.open.values()].slice(0, 2).forEach((st, i) => {
      const P = st.plan, hs = HIDE.uHideB.value[i].x, ht = HIDE.uHideB.value[i].y;
      g.setTransform(W / (2 * hs), 0, 0, W / (2 * ht), (i + 0.5) * W, W / 2);
      g.lineWidth = 1.2;
      g.lineCap = 'butt';
      P.edges.slice(0, WIN_W).forEach((e, j) => {
        if (!e.fac) return;
        const gp = e.gaps.concat([[-9, -9], [-9, -9]]);
        E.set([e.a[0], e.a[1], e.ux, e.uy], (i * 4 * WIN_W + j) * 4);
        E.set([e.fac.flip ? 1 : 0, e.fac.len, 1, 0], ((i * 4 + 1) * WIN_W + j) * 4);
        E.set([gp[0][0], gp[0][1], gp[1][0], gp[1][1]], ((i * 4 + 2) * WIN_W + j) * 4);
        E.set([e.fac.pod, 0, 0, 0], ((i * 4 + 3) * WIN_W + j) * 4);
        g.strokeStyle = 'rgb(' + ((j + 1) & 255) + ',' + ((j + 1) >> 8) + ',0)';
        g.beginPath();
        g.moveTo(e.a[0], e.a[1]);
        g.lineTo(e.a[0] + e.ux * e.len, e.a[1] + e.uy * e.len);
        g.stroke();
      });
    });
    WIN.uWinM.value.needsUpdate = true;
    WIN.uWinE.value.needsUpdate = true;
    this.writeFade();
  }

  writeFade() {
    const F = WIN.uWinF.value, B = FADE.uFadeB.value, C = CUT.uCutF.value, In = WIN_OUT.uWinIn.value;
    for (const v of F) v.set(0, 0, 0, 0);
    B[0] = B[1] = In[0] = In[1] = 0;
    let i = 0;
    for (const st of this.open.values()) {
      if (i >= 2) break;
      const P = st.plan;
      B[i] = Math.max(0, st.fade);
      In[i] = st.inK;
      for (let f = 0; f < Math.min(16, P.levels); f++) {
        if (!st.floors.has(f) || (P.spec && f < P.entry)) continue;
        const y0 = P.ys[f], top = f + 1 >= P.levels ? P.H : P.ys[f + 1];
        F[i * 16 + f].set(y0, top, Math.min(B[i], st.ff.get(f) ?? 1), P.gapFloors.has(f) ? 1 : 0);
      }
      i++;
    }
    for (let k = 0; k < CUT_N; k++) {
      const st = this.cutSt[k];
      C[k] = st ? Math.max(0, Math.min(st.fade, st.ff.get(st.plan.entry) ?? 1)) : 1;
    }
  }


  updatePrompt(pos) {
    this.prompt = '';
    this.action = null;
    const st = this.inside;
    if (st) {
      const [s, t] = st.plan.local(pos.x, pos.z);
      const e = st.plan.lifts.find((l) => s > l.s0 && s < l.s1 && t > l.t0 && t < l.t1);
      if (e) {
        const next = (st.plan.floorAt(pos.y - st.y) + 1) % st.plan.levels;
        this.action = { kind: 'lift', st, next };
        this.prompt = K.hint('interact') + ' Elevator to ' + st.plan.levelName(next).toLowerCase();
        return;
      }
    }
    let best = null, bd = 2.8;
    for (const o of this.open.values()) {
      for (const d of o.plan.doors) {
        if (pos.y > d.y + 1.2 || pos.y < d.y - d.rise - 0.6) continue;
        const dist = Math.hypot(pos.x - d.x, pos.z - d.z);
        if (dist < bd) { bd = dist; best = { st: o, d }; }
      }
    }
    if (!best) return;
    const outside = (pos.x - best.d.x) * best.d.nx + (pos.z - best.d.z) * best.d.nz > 0;
    this.action = { kind: outside ? 'enter' : 'leave', ...best };
    this.prompt = K.hint('interact') + ' ' + (outside ? 'Enter ' : 'Leave ') + esc(best.st.it.name);
  }

  act(P, cam, toast) {
    const a = this.action;
    if (!a) return false;
    if (a.kind === 'lift') {
      P.pos.y = a.st.y + a.st.plan.ys[a.next] + 0.02;
      P.vel.set(0, 0, 0);
      toast(a.st.plan.levelName(a.next) + ' · ' + a.st.it.name, 1600);
    } else {
      const d = a.d, k = a.kind === 'enter' ? -1 : 1;
      const x = d.x + d.nx * k * 1.8, z = d.z + d.nz * k * 1.8;
      P.pos.set(x, k < 0 ? d.y : Math.max(heightAt(x, z) + GROUND, d.y - d.rise), z);
      P.vel.set(0, 0, 0);
      P.heading = Math.atan2(d.nx * k, d.nz * k);
      cam.yaw = Math.atan2(-d.nx * k, -d.nz * k);
      if (k < 0) toast(a.st.it.name, 1600);
    }
    this.tick = 0;
    return true;
  }

  locate(pos) {
    const st = this.inside;
    if (!st) return null;
    const P = st.plan, [s, t] = P.local(pos.x, pos.z), h = P.hall;
    if (h && P.floorAt(pos.y - st.y) < h.dh && s > Math.min(h.s0, h.s1) && s < Math.max(h.s0, h.s1) && t > h.t0 && t < h.t1) return { name: st.it.name, sub: P.levelName(0) + ' · Lecture hall' };
    const f = P.floorAt(pos.y - st.y);
    const rooms = st.floors.get(f)?.rooms || [];
    const room = [...rooms].reverse().find((r) => s >= Math.min(r.s0, r.s1) && s <= Math.max(r.s0, r.s1) && t >= r.t0 && t <= r.t1);
    const shop = !P.spec && f === P.entry ? this.shops?.near(pos.x, pos.z, 9, st.it.b) : null;
    return { name: st.it.name, sub: P.levelName(f) + ' · ' + (shop?.shop.n || room?.label || P.spec?.area?.[f] || LABELS[P.type]) };
  }
}
