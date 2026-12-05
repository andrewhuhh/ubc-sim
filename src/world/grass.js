import * as THREE from 'three';
import { polyPath } from '../ui/map.js';
import { paintMaterial } from '../render/paint.js';
import { heightAt } from './terrain.js';
import { QUALITY } from '../core/quality.js';
import { WIND, WIND_GLSL } from '../render/wind.js';
import { FOLIAGE, FOLIAGE_GLSL } from '../render/foliage.js';
import { PUSH } from './vegetation.js';
import { TILED } from './tiles.js';
import { NearCover } from './nearcover.js';
import { drain } from './stream.js';
import { TILE as MAP_TILE, tilesTouched } from './tiledata.js';

const TILE = 96;
const STEP = QUALITY.grassStep;
const BLADES = QUALITY.grassBlades;
const SCALE = 0.5;
const BLOCKS = 6;
const NEAR_TILE = 24;
const ORDER = ['farm', 'grass', 'park', 'garden', 'scrub', 'wood', 'dirt', 'sand', 'pitch', 'track', 'parking', 'plaza', 'pool', 'water'];
const HN = 64;
const HSTEP = (TILE + 12) / (HN - 1);
const COVER = { farm: [200, 230], grass: [255, 150], park: [255, 140], garden: [235, 165], scrub: [255, 255], wood: [90, 210], pitch: [170, 60] };

function* paintMask(g, tx, tz, [x0, z0, w, h], { land, areas, roads, fountains, buildings }) {
  const fill = (poly, [d, h]) => {
    g.fillStyle = 'rgb(' + d + ',' + h + ',0)';
    polyPath(g, poly, tx, tz);
    g.fill('evenodd');
  };
  g.fillStyle = '#000000';
  g.fillRect(x0, z0, w, h);
  fill(land, [175, 170]);
  for (const [n, a] of areas.entries()) {
    if (!(n & 63)) yield;
    fill(a, COVER[a.t] || [0, 0]);
  }
  g.strokeStyle = '#000000';
  g.lineCap = g.lineJoin = 'round';
  for (const [n, r] of roads.entries()) {
    if (!(n & 127)) yield;
    g.lineWidth = r.w * SCALE + 2;
    g.beginPath();
    g.moveTo(tx(r.p[0]), tz(r.p[1]));
    for (let i = 2; i < r.p.length; i += 2) g.lineTo(tx(r.p[i]), tz(r.p[i + 1]));
    g.stroke();
  }
  g.fillStyle = '#000000';
  for (const p of fountains) {
    g.beginPath();
    g.arc(tx(p.x), tz(p.z), fountainR(p) * SCALE + 1, 0, Math.PI * 2);
    g.fill();
  }
  g.lineWidth = 1.5;
  for (const [n, b] of buildings.entries()) {
    if (!(n & 127)) yield;
    g.fillStyle = '#000000';
    polyPath(g, b, tx, tz);
    g.fill('evenodd');
    g.stroke();
  }
}

const fountainR = (p) => (p.n === 'Martha Piper Fountain' ? 19 : 5);

function maskLists(data) {
  return {
    land: data.land,
    areas: [...data.areas].sort((a, b) => ORDER.indexOf(a.t) - ORDER.indexOf(b.t)),
    roads: data.roads,
    fountains: data.pois.filter((p) => p.t === 'fountain'),
    buildings: data.buildings,
  };
}

function nearMask(data) {
  const near = new NearCover(SCALE, { generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const all = maskLists(data), tiles = new Map();
  const at = (k) => tiles.get(k) || tiles.set(k, { land: all.land, areas: [], roads: [], fountains: [], buildings: [] }).get(k);
  for (const a of all.areas) for (const k of tilesTouched(a.p)) at(k).areas.push(a);
  for (const r of all.roads) for (const k of tilesTouched(r.p, r.w + 4)) at(k).roads.push(r);
  for (const p of all.fountains) for (const k of tilesTouched([p.x, p.z], fountainR(p) + 2)) at(k).fountains.push(p);
  for (const b of all.buildings) for (const k of tilesTouched(b.p, 2)) at(k).buildings.push(b);
  near.draw = (g, tx, tz, scale, i, j) => drain(paintMask(g, tx, tz, [tx(i * MAP_TILE), tz(j * MAP_TILE), near.px, near.px], at(i + '_' + j)));
  return near;
}

function* grassMask(data) {
  const [minx, minz, maxx, maxz] = data.bounds;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil((maxx - minx) * SCALE);
  cv.height = Math.ceil((maxz - minz) * SCALE);
  const g = cv.getContext('2d');
  yield* paintMask(g, (x) => (x - minx) * SCALE, (z) => (z - minz) * SCALE, [0, 0, cv.width, cv.height], maskLists(data));
  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = false;
  tex.generateMipmaps = false;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  return { tex, bounds: new THREE.Vector4(minx, minz, 1 / (maxx - minx), 1 / (maxz - minz)) };
}

function tuftGeometry({ tile, step, blades, blocks }) {
  const n = Math.round(tile / step / blocks);
  const pos = [], col = [], nor = [], tuft = [];
  let s = 12345 + Math.round(tile);
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const root = new THREE.Color('#5b8440'), tip = new THREE.Color(), tips = ['#9dc46a', '#a6c874', '#93bd62', '#b2c97a', '#a0c06c'].map((c) => new THREE.Color(c));
  for (let b = 0; b < blocks * blocks; b++) for (let i = (b % blocks) * n; i < (b % blocks + 1) * n; i++) {
    for (let j = Math.floor(b / blocks) * n; j < (Math.floor(b / blocks) + 1) * n; j++) {
      const ox = (i + rand()) * step, oz = (j + rand()) * step, seed = rand();
      tip.copy(tips[Math.floor(rand() * tips.length)]);
      for (let k = 0; k < blades; k++) {
        const a = rand() * Math.PI * 2, w = 0.011 + rand() * 0.01, lean = (rand() - 0.5) * 0.5, h = 0.65 + rand() * 0.35;
        const cx = Math.cos(a) * w, cz = Math.sin(a) * w, dx = (rand() - 0.5) * 0.3, dz = (rand() - 0.5) * 0.3;
        const lx = Math.cos(a + Math.PI / 2) * lean, lz = Math.sin(a + Math.PI / 2) * lean;
        pos.push(dx - cx, 0, dz - cz, dx + cx, 0, dz + cz, dx + lx, h, dz + lz);
        col.push(root.r, root.g, root.b, root.r, root.g, root.b, tip.r, tip.g, tip.b);
        nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
        for (let v = 0; v < 3; v++) tuft.push(ox, oz, seed);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aTuft', new THREE.Float32BufferAttribute(tuft, 3));
  return g;
}

const grassVertex = (tile, near) => [
  '#include <begin_vertex>',
  '{',
  '  vec2 rel = mod( aTuft.xy - uGrassOrigin + ' + (tile / 2).toFixed(1) + ', ' + tile.toFixed(1) + ' ) - ' + (tile / 2).toFixed(1) + ';',
  '  vec2 wxz = uGrassOrigin + rel;',
  near
    ? '  vec2 inWin = step( uNearWin.xy, wxz ) * step( wxz, uNearWin.zw );\n  vec4 m = texture2D( uNearMap, wxz * uNearScale ) * inWin.x * inWin.y;'
    : '  vec4 m = texture2D( uGrassMask, ( wxz - uGrassBounds.xy ) * uGrassBounds.zw );',
  '  float keep = step( aTuft.z, m.r ) * ( 1.0 - smoothstep( ' + (tile * 0.3).toFixed(1) + ', ' + (tile * 0.47).toFixed(1) + ', length( rel ) ) );',
  '  float fade = smoothstep( ' + (TILE * 0.1).toFixed(1) + ', ' + (TILE * 0.38).toFixed(1) + ', length( rel ) );',
  '  vColor.rgb = foliageSnow( foliageGrass( mix( vColor.rgb, uLawn, fade * 0.85 ), fract( aTuft.z * 3.71 ) ), 1.0 );',
  '  float hgt = ( 0.08 + 0.24 * m.g ) * ( 0.6 + 0.8 * fract( aTuft.z * 7.13 ) ) * keep * ( 1.0 - fade * 0.45 ) * ( 1.0 - 0.7 * uFoliageSnow );',
  '  transformed.xz *= keep;',
  '  transformed.y *= hgt;',
  '  if ( transformed.y > 0.0 ) {',
  '    vec3 g = windInstanceSample( vec3( wxz.x, 0.0, wxz.y ), uint( aTuft.z * 16777215.0 ) );',
  '    vec2 lean = ( uWindDir.xz * ( 0.85 * g.x + 0.12 * g.z ) + vec2( -uWindDir.z, uWindDir.x ) * 0.35 * g.y ) * transformed.y;',
  '    vec2 pOff = wxz - uPush.xy;',
  '    float pd = length( pOff );',
  '    lean += pOff / max( pd, 0.05 ) * uPush.w * ( 1.0 - smoothstep( uPush.z * 0.3, uPush.z * 1.2, pd ) ) * transformed.y * 1.6;',
  '    transformed.y *= inversesqrt( 1.0 + dot( lean, lean ) / ( transformed.y * transformed.y ) );',
  '    transformed.xz += lean;',
  '  }',
  '  transformed.xz += wxz;',
  '  vec2 hf = ( wxz - uGrassGround.xy ) / ' + HSTEP.toFixed(4) + ';',
  '  vec2 hi = floor( hf ), ht = hf - hi;',
  '  float h00 = texture2D( uGrassHeight, ( hi + vec2( 0.5, 0.5 ) ) / ' + HN.toFixed(1) + ' ).r;',
  '  float h10 = texture2D( uGrassHeight, ( hi + vec2( 1.5, 0.5 ) ) / ' + HN.toFixed(1) + ' ).r;',
  '  float h01 = texture2D( uGrassHeight, ( hi + vec2( 0.5, 1.5 ) ) / ' + HN.toFixed(1) + ' ).r;',
  '  float h11 = texture2D( uGrassHeight, ( hi + vec2( 1.5, 1.5 ) ) / ' + HN.toFixed(1) + ' ).r;',
  '  transformed.y += 0.03 + mix( mix( h00, h10, ht.x ), mix( h01, h11, ht.x ), ht.y );',
  '}',
].join('\n');

// Two rings around the focus: the wide lawn ring, and a small dense ring of extra tufts right around the player.
const LAYERS = [
  { tile: TILE, step: STEP, blades: BLADES, blocks: BLOCKS },
  { tile: NEAR_TILE, step: STEP / 2, blades: QUALITY.grassNearBlades, blocks: 2 },
];

export function* grassSteps(data, group) {
  const near = TILED ? nearMask(data) : null;
  yield;
  const { tex, bounds } = near ? { tex: null, bounds: new THREE.Vector4() } : yield* grassMask(data);
  yield;
  const heights = new Float32Array(HN * HN);
  const ground = new THREE.DataTexture(heights, HN, HN, THREE.RedFormat, THREE.FloatType);
  ground.minFilter = ground.magFilter = THREE.NearestFilter;
  const uniforms = { uGrassMask: { value: tex }, uGrassBounds: { value: bounds }, uGrassOrigin: { value: new THREE.Vector2() }, uGrassHeight: { value: ground }, uGrassGround: { value: new THREE.Vector2(Infinity, Infinity) }, uLawn: { value: new THREE.Color('#86ab62') }, ...near?.uniforms };
  const blocks = LAYERS.flatMap((layer) => {
    const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), { snow: false, ao: true });
    const paintCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      paintCompile(shader, renderer);
      Object.assign(shader.uniforms, uniforms, WIND, FOLIAGE, PUSH);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aTuft;\nuniform sampler2D uGrassMask;\nuniform vec4 uGrassBounds;\nuniform vec2 uGrassOrigin;\nuniform sampler2D uGrassHeight;\nuniform vec2 uGrassGround;\nuniform vec3 uLawn;\nuniform vec4 uPush;\n' + WIND_GLSL + FOLIAGE_GLSL)
        .replace('#include <begin_vertex>', grassVertex(layer.tile, !!near));
      if (near) shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D uNearMap;\nuniform vec4 uNearWin;\nuniform float uNearScale;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    };
    mat.customProgramCacheKey = () => 'paint-grass-' + layer.tile;
    mat.depthWrite = false;
    const geo = tuftGeometry(layer), n = layer.blocks, span = layer.tile / n, per = geo.attributes.position.count / (n * n);
    return Array.from({ length: n * n }, (_, b) => {
      const part = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(geo.attributes)) part.setAttribute(k, a);
      part.setDrawRange(b * per, per);
      part.boundingSphere = new THREE.Sphere(new THREE.Vector3(), span * 0.75 + 4);
      const mesh = new THREE.Mesh(part, mat);
      mesh.renderOrder = 1;
      mesh.receiveShadow = true;
      group.add(mesh);
      return { mesh, tile: layer.tile, span, x: (b % n + 0.5) * span, z: (Math.floor(b / n) + 0.5) * span };
    });
  });
  const wrap = (v, tile) => ((v % tile) + tile * 1.5) % tile - tile / 2;
  return {
    update(focus) {
      if (!focus) return;
      near?.update(focus);
      uniforms.uGrassOrigin.value.set(focus.x, focus.z);
      for (const b of blocks) {
        const rx = wrap(b.x - focus.x, b.tile), rz = wrap(b.z - focus.z, b.tile), ex = Math.max(0, Math.abs(rx) - b.span / 2), ez = Math.max(0, Math.abs(rz) - b.span / 2);
        b.mesh.frustumCulled = Math.max(Math.abs(rx), Math.abs(rz)) < b.tile / 2 - b.span / 2;
        b.mesh.visible = Math.hypot(ex, ez) < b.tile * 0.47;
        b.mesh.geometry.boundingSphere.center.set(focus.x + rx, heightAt(focus.x + rx, focus.z + rz), focus.z + rz);
      }
      const g = uniforms.uGrassGround.value;
      if (Math.abs(focus.x - g.x - HSTEP * (HN - 1) / 2) < 6 && Math.abs(focus.z - g.y - HSTEP * (HN - 1) / 2) < 6) return;
      g.set(Math.round(focus.x / HSTEP - (HN - 1) / 2) * HSTEP, Math.round(focus.z / HSTEP - (HN - 1) / 2) * HSTEP);
      for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) heights[j * HN + i] = heightAt(g.x + i * HSTEP, g.y + j * HSTEP);
      ground.needsUpdate = true;
    },
  };
}
