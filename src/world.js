import * as THREE from 'three';
import { paintMaterial } from './paint.js';
import { addLandmarks, LANDMARK_POIS } from './landmarks.js';
import { addGrass } from './grass.js';
import { addTrees, plantCampus } from './trees.js';
import { addLamps } from './lamps.js';
import { addCrowd } from './crowd.js';
import { addBuildings } from './buildings.js';
import { rng } from './buildkit.js';

export { rng };
import { polyPath } from './map.js';
import { heightAt, baseOf, buildTerrain, WATER_LEVEL, PLINTH } from './terrain.js';

export { WATER_LEVEL };
export const GROUND = 0.12;

export const AREA_STYLE = {
  farm: { color: '#b2bd85', y: 0.01 },
  grass: { color: '#86ab62', y: 0.016 },
  park: { color: '#7fa55c', y: 0.022 },
  garden: { color: '#78a258', y: 0.028 },
  scrub: { color: '#718e56', y: 0.034 },
  wood: { color: '#61814b', y: 0.04 },
  dirt: { color: '#ab987e', y: 0.046 },
  sand: { color: '#e4d4aa', y: 0.052 },
  pitch: { color: '#6aaa50', y: 0.058 },
  track: { color: '#b6654e', y: 0.064 },
  parking: { color: '#a2a2a0', y: 0.07 },
  plaza: { color: '#d4cec3', y: 0.076 },
  pool: { color: '#5cbfdd', y: 0.082 },
  water: { color: '#4e8caf', y: 0.088 },
};

export const ROAD_STYLE = {
  road: { color: '#5c6065', y: 0.1 },
  path: { color: '#dbd3c5', y: 0.108 },
  steps: { color: '#c2b9a8', y: 0.11 },
};

const LAND_COLOR = '#9cae80';
const CLIFF_COLOR = '#b8a47d';
const COVER = ['farm', 'grass', 'park', 'garden', 'scrub', 'wood', 'dirt'];
const COVER_SCALE = 0.75;
const UP = [0, 1, 0];
class Builder {
  constructor(withUv = false) {
    this.p = [];
    this.n = [];
    this.c = [];
    this.u = withUv ? [] : null;
  }

  tri(a, b, c, n, col, ua, ub, uc) {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
    const cx = aby * acz - abz * acy, cy = abz * acx - abx * acz, cz = abx * acy - aby * acx;
    if (cx * n[0] + cy * n[1] + cz * n[2] < 0) {
      [b, c] = [c, b];
      [ub, uc] = [uc, ub];
    }
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) {
      this.n.push(n[0], n[1], n[2]);
      this.c.push(col.r, col.g, col.b);
    }
    if (this.u) this.u.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  }

  poly(pts, n, col) {
    for (let i = 1; i < pts.length - 1; i++) this.tri(pts[0], pts[i], pts[i + 1], n, col);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.u) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.computeBoundingSphere();
    return g;
  }
}

function ringPoints(flat) {
  const pts = [];
  for (let i = 0; i < flat.length; i += 2) pts.push(new THREE.Vector2(flat[i], flat[i + 1]));
  return pts;
}

function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

export function centroid(flat) {
  let x = 0, z = 0;
  const n = flat.length / 2;
  for (let i = 0; i < flat.length; i += 2) { x += flat[i]; z += flat[i + 1]; }
  return [x / n, z / n];
}

function fillPolygon(B, outer, holes, y, color, normal = UP) {
  const contour = ringPoints(outer);
  const hs = (holes || []).map(ringPoints);
  const faces = THREE.ShapeUtils.triangulateShape(contour, hs);
  const all = contour.concat(...hs);
  for (const [i, j, k] of faces) {
    B.tri([all[i].x, y, all[i].y], [all[j].x, y, all[j].y], [all[k].x, y, all[k].y], normal, color);
  }
}

function disc(B, x, z, r, y, color) {
  const pts = [];
  for (let k = 0; k < 8; k++) pts.push([x + Math.cos((k / 8) * Math.PI * 2) * r, y, z + Math.sin((k / 8) * Math.PI * 2) * r]);
  B.poly(pts, UP, color);
}

function ribbon(B, f, width, y, color) {
  const n = f.length / 2;
  if (n < 2) return;
  const hw = width / 2;
  const L = [], R = [];
  for (let i = 0; i < n; i++) {
    const x = f[i * 2], z = f[i * 2 + 1];
    let tx = 0, tz = 0;
    if (i > 0) {
      const dx = x - f[i * 2 - 2], dz = z - f[i * 2 - 1], l = Math.hypot(dx, dz) || 1;
      tx += dx / l; tz += dz / l;
    }
    let ox = 0, oz = 0;
    if (i < n - 1) {
      const dx = f[i * 2 + 2] - x, dz = f[i * 2 + 3] - z, l = Math.hypot(dx, dz) || 1;
      ox = dx / l; oz = dz / l;
      tx += ox; tz += oz;
    }
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;
    let scale = 1;
    if (i > 0 && i < n - 1) scale = 1 / Math.max(0.35, Math.abs(nx * -oz + nz * ox));
    L.push([x + nx * hw * scale, z + nz * hw * scale]);
    R.push([x - nx * hw * scale, z - nz * hw * scale]);
  }
  for (let i = 0; i < n - 1; i++) {
    B.poly([[L[i][0], y, L[i][1]], [R[i][0], y, R[i][1]], [R[i + 1][0], y, R[i + 1][1]], [L[i + 1][0], y, L[i + 1][1]]], UP, color);
  }
  disc(B, f[0], f[1], hw, y, color);
  disc(B, f[f.length - 2], f[f.length - 1], hw, y, color);
}

function poiMeshes(group, pois) {
  const stone = paintMaterial(new THREE.MeshStandardMaterial({ color: '#cfc8bb', roughness: 0.8 }));
  const water = new THREE.MeshStandardMaterial({ color: '#6cc4e8', roughness: 0.1, metalness: 0.1, emissive: '#1d5f80', emissiveIntensity: 0.4 });
  const spray = new THREE.MeshStandardMaterial({ color: '#d8f1ff', transparent: true, opacity: 0.55, roughness: 0.1, depthWrite: false });
  const bronze = paintMaterial(new THREE.MeshStandardMaterial({ color: '#8c6a3f', roughness: 0.35, metalness: 0.7 }));
  const wood = paintMaterial(new THREE.MeshStandardMaterial({ color: '#7b5a3c', roughness: 0.9 }));
  const totemColors = ['#7a2e22', '#1f2a2e', '#2f6f6a', '#d8c49a'].map((c) => paintMaterial(new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 })));
  const add = (mesh, x, y, z) => {
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const r = rng(5);
  for (const p of pois) {
    const named = p.n || '';
    const gy = heightAt(p.x, p.z) + GROUND;
    if (p.t === 'fountain') {
      const rad = named === 'Martha Piper Fountain' ? 7.5 : named ? 4 : 2.6;
      add(new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.04, 0.6 + PLINTH, 32), stone), p.x, gy + 0.3 - PLINTH / 2, p.z);
      add(new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.9, rad * 0.9, 0.06, 32), water), p.x, gy + 0.58, p.z);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 1.1, 12), stone), p.x, gy + 0.9, p.z);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.22, 1.2 + rad * 0.25, 10, 1, true), spray), p.x, gy + 2 + rad * 0.125, p.z);
    } else if (p.t === 'totem_pole') {
      const g = new THREE.Group();
      for (let i = 0; i < 6; i++) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.35, 0.85), totemColors[i % 4]);
        seg.position.y = 0.68 + i * 1.38;
        seg.castShadow = true;
        g.add(seg);
      }
      const wings = new THREE.Mesh(new THREE.BoxGeometry(3, 0.25, 0.5), totemColors[0]);
      wings.position.y = 7.4;
      wings.castShadow = true;
      g.add(wings);
      g.rotation.y = r() * Math.PI;
      add(g, p.x, gy, p.z);
    } else if (p.t === 'attraction' && /upside/i.test(named)) {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.35, 7, 8), wood);
      trunk.position.y = 3.5;
      g.add(trunk);
      for (let i = 0; i < 6; i++) {
        const root = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, 3, 6), wood);
        const a = (i / 6) * Math.PI * 2;
        root.position.set(Math.cos(a) * 1.1, 8, Math.sin(a) * 1.1);
        root.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
        g.add(root);
      }
      g.traverse((o) => { o.castShadow = true; });
      add(g, p.x, gy, p.z);
    } else if (['sculpture', 'statue', 'installation', 'artwork'].includes(p.t)) {
      add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8 + PLINTH, 1.3), stone), p.x, gy + 0.4 - PLINTH / 2, p.z);
      const shape = p.t === 'statue'
        ? new THREE.CapsuleGeometry(0.35, 1.1, 4, 10)
        : new THREE.TorusKnotGeometry(0.55, 0.16, 64, 8, 2 + Math.floor(r() * 3), 3);
      add(new THREE.Mesh(shape, bronze), p.x, gy + 1.75, p.z).rotation.y = r() * Math.PI;
    }
  }
}

function waveNormals() {
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  const waves = [[3, 1, 0.5, 0.3], [1, 4, 0.35, 1.7], [5, -2, 0.25, 2.9], [-2, 7, 0.15, 4.1], [9, 3, 0.1, 5.3], [4, 11, 0.07, 0.9], [-7, 5, 0.08, 3.3]];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let dx = 0, dy = 0;
      for (const [kx, ky, a, ph] of waves) {
        const c = Math.cos(Math.PI * 2 * ((kx * x + ky * y) / S) + ph) * a;
        dx += c * kx;
        dy += c * ky;
      }
      const n = new THREE.Vector3(-dx * 0.09, -dy * 0.09, 1).normalize();
      const i = (y * S + x) * 4;
      data[i] = (n.x * 0.5 + 0.5) * 255;
      data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      data[i + 2] = (n.z * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1400, 1400);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function addShore(group, land) {
  const pts = ringPoints(land.p);
  if (signedArea(pts) < 0) pts.reverse();
  const OUT = 24;
  const n = pts.length;
  const xs = pts.map((p) => p.x), zs = pts.map((p) => p.y);
  const edge = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const onEdge = (a, b) => (a.x === b.x && (a.x === edge[0] || a.x === edge[1])) || (a.y === b.y && (a.y === edge[2] || a.y === edge[3]));
  const segN = pts.map((a, i) => {
    const b = pts[(i + 1) % n], len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return new THREE.Vector2((b.y - a.y) / len, -(b.x - a.x) / len);
  });
  const pos = [], uv = [], index = [];
  let dist = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i], m = segN[(i + n - 1) % n].clone().add(segN[i]).normalize();
    const s = OUT / Math.max(0.5, m.dot(segN[i]));
    pos.push(p.x, 0, p.y, p.x + m.x * s, 0, p.y + m.y * s);
    uv.push(dist, 0, dist, 1);
    dist += pts[(i + 1) % n].distanceTo(p);
  }
  for (let i = 0; i < n; i++) {
    if (onEdge(pts[i], pts[(i + 1) % n])) continue;
    const a = i * 2, b = ((i + 1) % n) * 2;
    index.push(a, b, b + 1, a, b + 1, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 },
    uShallow: { value: new THREE.Color('#79b9bb') },
    uFoam: { value: new THREE.Color('#f2f6f4') },
    uLight: { value: 1 },
  }]);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: [
      '#include <common>',
      '#include <fog_pars_vertex>',
      '#include <logdepthbuf_pars_vertex>',
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = uv;',
      '  vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );',
      '  gl_Position = projectionMatrix * mvPosition;',
      '  #include <logdepthbuf_vertex>',
      '  #include <fog_vertex>',
      '}',
    ].join('\n'),
    fragmentShader: [
      '#include <common>',
      '#include <fog_pars_fragment>',
      '#include <logdepthbuf_pars_fragment>',
      'uniform float uTime; uniform vec3 uShallow; uniform vec3 uFoam; uniform float uLight;',
      'varying vec2 vUv;',
      'void main() {',
      '  #include <logdepthbuf_fragment>',
      '  float v = vUv.y;',
      '  float wob = sin( vUv.x * 0.35 + uTime * 0.9 ) * 0.5 + sin( vUv.x * 1.3 - uTime * 1.7 ) * 0.25;',
      '  float surge = 0.5 + 0.5 * sin( uTime * 0.8 + vUv.x * 0.05 );',
      '  float foam = smoothstep( 0.1 + 0.05 * surge + wob * 0.03, 0.0, v );',
      '  float lace = smoothstep( 0.03, 0.0, abs( v - ( 0.14 + 0.06 * surge + wob * 0.04 ) ) ) * 0.6;',
      '  float shallow = pow( 1.0 - v, 1.6 ) * 0.42;',
      '  vec3 c = mix( uShallow, uFoam, saturate( ( foam + lace ) * 1.5 ) ) * uLight;',
      '  gl_FragColor = vec4( c, saturate( shallow + foam * 0.85 + lace ) );',
      '  #include <tonemapping_fragment>',
      '  #include <colorspace_fragment>',
      '  #include <fog_fragment>',
      '}',
    ].join('\n'),
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_LEVEL + 0.04;
  mesh.renderOrder = 1;
  group.add(mesh);
  return uniforms;
}

function coverMaterial(data) {
  const [minx, minz, maxx, maxz] = data.bounds;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil((maxx - minx) * COVER_SCALE);
  cv.height = Math.ceil((maxz - minz) * COVER_SCALE);
  const g = cv.getContext('2d');
  const tx = (x) => (x - minx) * COVER_SCALE;
  const tz = (z) => (z - minz) * COVER_SCALE;
  for (const t of COVER) {
    g.fillStyle = AREA_STYLE[t].color;
    for (const a of data.areas) {
      if (a.t !== t) continue;
      polyPath(g, a, tx, tz);
      g.fill('evenodd');
    }
  }
  const map = new THREE.CanvasTexture(cv);
  map.flipY = false;
  map.premultiplyAlpha = true;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const uniforms = { uCoverMap: { value: map }, uCoverBounds: { value: new THREE.Vector4(minx, minz, 1 / (maxx - minx), 1 / (maxz - minz)) } };
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), { ground: true });
  const paintCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    paintCompile(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vUpness;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvUpness = objectNormal.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uCoverMap;\nuniform vec4 uCoverBounds;\nvarying float vUpness;')
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        '{',
        '  vec2 cuv = ( vPaintPos.xz - uCoverBounds.xy ) * uCoverBounds.zw;',
        '  vec4 cover = texture2D( uCoverMap, cuv );',
        '  float k = smoothstep( 0.62, 0.8, vUpness ) * step( 0.0, cuv.x ) * step( cuv.x, 1.0 ) * step( 0.0, cuv.y ) * step( cuv.y, 1.0 );',
        '  diffuseColor.rgb = diffuseColor.rgb * ( 1.0 - cover.a * k ) + cover.rgb * k;',
        '}',
      ].join('\n'));
  };
  mat.customProgramCacheKey = () => 'paint-ground-cover';
  return mat;
}

export function buildWorld(data, renderer) {
  const group = new THREE.Group();

  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(40000, 40000),
    new THREE.MeshStandardMaterial({ color: '#4a7f98', roughness: 0.28, metalness: 0, normalMap: waveNormals(), normalScale: new THREE.Vector2(0.6, 0.6) }),
  );
  const waves = ocean.material.normalMap;
  ocean.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize( mix( normal, nonPerturbedNormal, smoothstep( 25.0, 220.0, length( vViewPosition ) ) ) );');
  };
  const foam = addShore(group, data.land);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = WATER_LEVEL;
  ocean.receiveShadow = true;
  group.add(ocean);

  const [bx0, bz0, bx1, bz1] = data.bounds;
  const land = new THREE.Color(LAND_COLOR), cliff = new THREE.Color(CLIFF_COLOR), sand = new THREE.Color(AREA_STYLE.sand.color), wild = new THREE.Color(AREA_STYLE.wood.color);
  const terrain = buildTerrain((x, z, y, up, c) => {
    c.copy(land);
    if (x < bx0 || x > bx1 || z < bz0 || z > bz1) c.lerp(wild, 0.6);
    c.lerp(sand, 1 - THREE.MathUtils.smoothstep(y, WATER_LEVEL + 0.8, WATER_LEVEL + 3));
    c.lerp(cliff, 1 - THREE.MathUtils.smoothstep(up, 0.62, 0.86));
  });
  const field = new THREE.Mesh(terrain.geometry, coverMaterial(data));
  field.receiveShadow = true;
  group.add(field);

  const G = new Builder();
  const D = terrain.drape(G);
  const areaColors = Object.fromEntries(Object.entries(AREA_STYLE).map(([k, v]) => [k, new THREE.Color(v.color)]));
  for (const a of data.areas) if (!COVER.includes(a.t)) fillPolygon(D, a.p, a.h, AREA_STYLE[a.t].y, areaColors[a.t]);
  const roadColors = Object.fromEntries(Object.entries(ROAD_STYLE).map(([k, v]) => [k, new THREE.Color(v.color)]));
  for (const road of data.roads) ribbon(D, road.p, road.w, ROAD_STYLE[road.t].y, roadColors[road.t]);
  const ground = new THREE.Mesh(G.geometry(), paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), { ground: true }));
  ground.receiveShadow = true;
  group.add(ground);

  const special = addLandmarks.prepare(data);
  const buildings = addBuildings({ data, group, renderer, special });
  const labels = [];
  for (const b of data.buildings) {
    if (!b.n) continue;
    const [x, z] = centroid(b.p);
    labels.push({ name: b.n, x, y: baseOf(b) + special.labelHeight(b) + 2.5, z, size: Math.abs(signedArea(ringPoints(b.p))), H: b.H });
  }
  const landmarks = addLandmarks({ data, group, paint: paintMaterial });

  labels.sort((a, b) => b.size - a.size);
  const kept = [];
  for (const l of labels) {
    if (kept.some((k) => k.name === l.name && Math.hypot(k.x - l.x, k.z - l.z) < 120)) continue;
    kept.push(l);
  }

  plantCampus(data);
  const forest = addTrees(group, data.trees, renderer);
  const grass = addGrass(data, group);
  const lamps = addLamps(data, group, paintMaterial);
  const crowd = addCrowd(data, group, paintMaterial, GROUND - 0.08);
  poiMeshes(group, data.pois.filter((p) => !LANDMARK_POIS.has(p.t) && !LANDMARK_POIS.has(p.n)));

  const namedAreas = data.areas
    .filter((a) => a.n)
    .map((a) => {
      let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
      for (let i = 0; i < a.p.length; i += 2) {
        minx = Math.min(minx, a.p[i]); maxx = Math.max(maxx, a.p[i]);
        minz = Math.min(minz, a.p[i + 1]); maxz = Math.max(maxz, a.p[i + 1]);
      }
      return { name: a.n, kind: a.t, rings: [a.p, ...(a.h || [])], minx, minz, maxx, maxz, size: (maxx - minx) * (maxz - minz) };
    })
    .sort((a, b) => a.size - b.size);

  return {
    group,
    crowd,
    fountain: landmarks.fountain,
    labels: kept,
    namedAreas,
    namedRoads: data.roads.filter((r) => r.n),
    update(dt, time, hour, focus, weather) {
      landmarks.update(dt, time, hour);
      crowd.update(dt, focus, weather, hour);
      grass.update(focus);
      forest.update(focus);
      buildings.update(focus);
      waves.offset.set(time * 0.012, time * 0.007);
      foam.uTime.value = time;
    },
    setWindowGlow(v) {
      buildings.setGlow(v);
      landmarks.setGlow(v);
      lamps.setGlow(v);
      foam.uLight.value = 1 - v * 0.75;
    },
  };
}
