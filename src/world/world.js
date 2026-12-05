import * as THREE from 'three';
import { PAINT, paintMaterial, setReadableGlow } from '../render/paint.js';
import { QUALITY } from '../core/quality.js';
import { addLandmarks, landmarkPoi } from '../landmarks/landmarks.js';
import { prepareNorthShore } from '../landmarks/northshore.js';
import { addTerraces } from '../landmarks/terraces.js';
import { addSites } from '../landmarks/sites.js';
import { prepareMacInnes, addMacInnes } from '../landmarks/macinnes.js';
import { grassSteps } from './grass.js';
import { addTrees, plantCampus } from './trees.js';
import { loadBakedTrees } from './chunks.js';
import { vegetationSteps, pruneRealTrees } from './vegetation.js';
import { lampSteps } from './lamps.js';
import { signageSteps } from './signage.js';
import { amenitySteps } from './amenities.js';
import { addPools } from './pools.js';
import { planStreets } from './streets.js';
import { furnitureSteps, addTreeColliders } from './furniture.js';
import { markingSteps } from './markings.js';
import { utilitySteps } from './utilities.js';
import { kerbSteps } from './kerbs.js';
import { parkingSteps } from './parking.js';
import { addSports } from './sports.js';
import { addPlazas } from './plazas.js';
import { addVehicles } from './vehicles.js';
import { PARKING } from './parkingdata.js';
import { colliders, ARCH, POST } from './colliders.js';
import { addContact } from './contact.js';
import { tag } from './props.js';
import { addCrowd, emptyCrowd } from '../npc/crowd.js';
import { DISTRICT } from '../core/district.js';
import { addBuildings } from '../buildings/buildings.js';
import { planSupports } from '../buildings/supports.js';
import { addStorefronts } from '../buildings/storefronts.js';
import { pathColor } from '../buildings/materials.js';
import { indexLots } from './lotdata.js';
import { addYards } from './yards.js';
import { addKerbside } from './kerbside.js';
import { addBackyards } from './backyards.js';
import { streetLightSteps, residentialRoads } from './streetlights.js';
import { addTrafficLights } from './trafficlights.js';
import { addRoadSigns } from './roadsigns.js';
import { addCalming } from './calming.js';
import { updateWind } from '../render/wind.js';
import { rng } from '../buildings/buildkit.js';
import { pointInRing } from './physics.js';
import { initClearance } from './clear.js';
import { polyPath } from '../ui/map.js';
import { heightAt, baseOf, buildTerrain, WATER_LEVEL, PLINTH, GROUND } from './terrain.js';
import { stillWater, oceanMaterial, shoreGround, updateWater } from '../render/water.js';
import { tideAt } from '../core/gametime.js';
import { serverClock } from '../core/realtime.js';
import { bootStep } from '../core/bootperf.js';
import { TILED, TileLayer } from './tiles.js';
import { pumpPaint } from './painttiles.js';
import { NearCover } from './nearcover.js';
import { TILE, tilesTouched } from './tiledata.js';
import { tiled, FarCull } from '../render/far.js';
import { STARTER, Stream } from './stream.js';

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
const TRAIL_COLOR = '#a99a80';
const COVER = ['farm', 'grass', 'park', 'garden', 'scrub', 'wood', 'dirt'];
const STILL = ['water', 'pool'];
const COVER_SCALE = 0.75;
const EDGE_FADE = 150;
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

  clip(x0, z0, size) {
    const keep = (arr, w, t) => arr.slice(t * w * 3, (t + 1) * w * 3);
    const p = [], n = [], c = [];
    for (let t = 0; t < this.p.length / 9; t++) {
      const x = (this.p[t * 9] + this.p[t * 9 + 3] + this.p[t * 9 + 6]) / 3, z = (this.p[t * 9 + 2] + this.p[t * 9 + 5] + this.p[t * 9 + 8]) / 3;
      if (x < x0 || x >= x0 + size || z < z0 || z >= z0 + size) continue;
      p.push(...keep(this.p, 3, t));
      n.push(...keep(this.n, 3, t));
      c.push(...keep(this.c, 3, t));
    }
    Object.assign(this, { p, n, c });
    return this;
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
  const water = stillWater({ color: '#6cc4e8', roughness: 0.1, metalness: 0.1, emissive: '#1d5f80', emissiveIntensity: 0.4 });
  const spray = new THREE.MeshStandardMaterial({ color: '#d8f1ff', transparent: true, opacity: 0.55, roughness: 0.1, depthWrite: false });
  const bronze = paintMaterial(new THREE.MeshStandardMaterial({ color: '#8c6a3f', roughness: 0.45, metalness: 0.35 }));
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
      colliders.cyl(p.x, p.z, rad, gy - 0.3, gy + 0.6, ARCH);
      colliders.cyl(p.x, p.z, 0.45, gy + 0.6, gy + 1.45, POST);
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
      tag([colliders.obb(p.x, p.z, Math.cos(g.rotation.y), -Math.sin(g.rotation.y), 0.43, 0.43, gy - 0.2, gy + 8.3, POST)], 'pillar');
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
      tag([colliders.cyl(p.x, p.z, 0.45, gy - 0.2, gy + 7, POST)], 'pillar');
    } else if (['sculpture', 'statue', 'installation', 'artwork'].includes(p.t)) {
      add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8 + PLINTH, 1.3), stone), p.x, gy + 0.4 - PLINTH / 2, p.z);
      colliders.box(p.x, p.z, 0.65, 0.65, gy - PLINTH, gy + 0.8, ARCH);
      colliders.cyl(p.x, p.z, p.t === 'statue' ? 0.36 : 0.7, gy + 0.8, gy + 2.6, POST);
      const shape = p.t === 'statue'
        ? new THREE.CapsuleGeometry(0.35, 1.1, 4, 10)
        : new THREE.TorusKnotGeometry(0.55, 0.16, 64, 8, 2 + Math.floor(r() * 3), 3);
      add(new THREE.Mesh(shape, bronze), p.x, gy + 1.75, p.z).rotation.y = r() * Math.PI;
    }
  }
}

function coverMaterial(data, near) {
  const [minx, minz, maxx, maxz] = data.bounds;
  const scale = near ? COVER_SCALE / 4 : COVER_SCALE;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil((maxx - minx) * scale);
  cv.height = Math.ceil((maxz - minz) * scale);
  const g = cv.getContext('2d');
  const tx = (x) => (x - minx) * scale;
  const tz = (z) => (z - minz) * scale;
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
  const uniforms = { uCoverMap: { value: map }, uCoverBounds: { value: new THREE.Vector4(minx, minz, 1 / (maxx - minx), 1 / (maxz - minz)) }, ...near?.uniforms };
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), { ground: true });
  const paintCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    paintCompile(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vUpness;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvUpness = objectNormal.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uCoverMap;\nuniform vec4 uCoverBounds;\nvarying float vUpness;' + (near ? '\nuniform sampler2D uNearMap;\nuniform vec4 uNearWin;\nuniform float uNearScale;' : ''))
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        '{',
        '  vec2 cuv = ( vPaintPos.xz - uCoverBounds.xy ) * uCoverBounds.zw;',
        '  vec4 cover = texture2D( uCoverMap, cuv );',
        ...(near ? ['  vec2 inWin = step( uNearWin.xy, vPaintPos.xz ) * step( vPaintPos.xz, uNearWin.zw );', '  cover = mix( cover, texture2D( uNearMap, vPaintPos.xz * uNearScale ), inWin.x * inWin.y );'] : []),
        '  float k = smoothstep( 0.62, 0.8, vUpness ) * step( 0.0, cuv.x ) * step( cuv.x, 1.0 ) * step( 0.0, cuv.y ) * step( cuv.y, 1.0 );',
        '  diffuseColor.rgb = diffuseColor.rgb * ( 1.0 - cover.a * k ) + cover.rgb * k;',
        '}',
      ].join('\n'));
  };
  const out = shoreGround(mat, 'paint-ground-cover-shore');
  out.userData.cover = { g, tx, tz, map, scale };
  return out;
}

/** starter: { x, z }, the spot Play starts at under ?starter=1. */
export async function buildWorld(data, renderer, { starter = null } = {}) {
  const group = new THREE.Group();
  loadBakedTrees();


  const [bx0, bz0, bx1, bz1] = data.bounds;
  const land = new THREE.Color(LAND_COLOR), cliff = new THREE.Color(CLIFF_COLOR), sand = new THREE.Color(AREA_STYLE.sand.color), wild = new THREE.Color(AREA_STYLE.wood.color);
  const terrain = buildTerrain((x, z, y, up, c) => {
    c.copy(land);
    const out = Math.max(bx0 - x, x - bx1, bz0 - z, z - bz1);
    if (out > 0) c.lerp(wild, 0.6 * THREE.MathUtils.smoothstep(out, 0, EDGE_FADE));
    c.lerp(sand, 1 - THREE.MathUtils.smoothstep(y, WATER_LEVEL + 0.8, WATER_LEVEL + 3));
    c.lerp(cliff, 1 - THREE.MathUtils.smoothstep(up, 0.62, 0.86));
  });
  const nearCover = TILED ? new NearCover(COVER_SCALE, { premultiplyAlpha: true, colorSpace: THREE.SRGBColorSpace, anisotropy: 4 }) : null;
  const cover = coverMaterial(data, nearCover);
  tiled(group, terrain.geometry, cover, 800);
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000, 40, 40), oceanMaterial());
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = WATER_LEVEL;
  ocean.receiveShadow = true;
  group.add(ocean);
  await bootStep('terrain', group);

  const areaColors = Object.fromEntries(Object.entries(AREA_STYLE).map(([k, v]) => [k, new THREE.Color(v.color)]));
  const W = new Builder();
  const DW = terrain.drape(W);
  const pools = addPools(data, group);
  for (const m of planStreets(data).meshes) group.add(m);
  pruneRealTrees(data);
  const flat = data.areas.filter((a) => !COVER.includes(a.t) && !pools.handled.has(a));
  for (const a of flat) if (STILL.includes(a.t)) fillPolygon(DW, a.p, a.h, AREA_STYLE[a.t].y, areaColors[a.t]);
  const roadColors = Object.fromEntries(Object.entries(ROAD_STYLE).map(([k, v]) => [k, new THREE.Color(v.color)]));
  const woods = data.areas.filter((a) => a.t === 'wood' || a.t === 'scrub').map((a) => {
    const xs = a.p.filter((_, i) => i % 2 === 0), zs = a.p.filter((_, i) => i % 2 === 1);
    return [a.p, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
  });
  const trail = new THREE.Color(TRAIL_COLOR);
  const roadColor = (road) => {
    const m = (road.p.length >> 2) << 1, x = road.p[m], z = road.p[m + 1];
    const wild = road.t === 'path' && (road.w <= 2 || woods.some(([r, x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && pointInRing(r, x, z)));
    return pathColor(road) || (wild ? trail : roadColors[road.t]);
  };
  const drawGround = (B, areas, roads) => {
    const D = terrain.drape(B);
    for (const a of areas) if (!STILL.includes(a.t)) fillPolygon(D, a.p, a.h, AREA_STYLE[a.t].y, areaColors[a.t]);
    for (const road of roads) ribbon(D, road.p, road.w, ROAD_STYLE[road.t].y, roadColor(road));
    return B;
  };
  const groundMat = shoreGround(paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), { ground: true }), 'paint-ground-shore');
  let groundTiles = null;
  if (TILED) {
    const coverAreas = COVER.flatMap((t) => data.areas.filter((a) => a.t === t));
    const flatAreas = flat.filter((a) => !STILL.includes(a.t)).sort((p, q) => AREA_STYLE[p.t].y - AREA_STYLE[q.t].y);
    const roads = [...data.roads].sort((p, q) => ROAD_STYLE[p.t].y - ROAD_STYLE[q.t].y);
    const paintCover = (g, tx, tz, scale, areas, roads) => {
      for (const a of areas) {
        g.fillStyle = AREA_STYLE[a.t].color;
        polyPath(g, a, tx, tz);
        g.fill('evenodd');
      }
      Object.assign(g, { lineCap: 'round', lineJoin: 'round' });
      for (const road of roads) {
        g.strokeStyle = '#' + roadColor(road).getHexString();
        g.lineWidth = road.w * scale;
        g.beginPath();
        for (let i = 0; i < road.p.length; i += 2) g.lineTo(tx(road.p[i]), tz(road.p[i + 1]));
        g.stroke();
      }
    };
    const { g, tx, tz, map, scale } = cover.userData.cover;
    paintCover(g, tx, tz, scale, flatAreas, roads);
    map.needsUpdate = true;
    const coverTiles = new Map();
    const coverAt = (k) => coverTiles.get(k) || coverTiles.set(k, { areas: [], roads: [] }).get(k);
    for (const a of [...coverAreas, ...flatAreas]) for (const k of tilesTouched(a.p)) coverAt(k).areas.push(a);
    for (const road of roads) for (const k of tilesTouched(road.p, road.w)) coverAt(k).roads.push(road);
    nearCover.draw = (g, tx, tz, scale, i, j) => {
      const t = coverTiles.get(i + '_' + j);
      if (t) paintCover(g, tx, tz, scale, t.areas, t.roads);
    };
    const byTile = new Map();
    const at = (k) => byTile.get(k) || byTile.set(k, { areas: [], roads: [] }).get(k);
    for (const a of flat) if (!STILL.includes(a.t)) for (const k of tilesTouched(a.p)) at(k).areas.push(a);
    for (const road of data.roads) for (const k of tilesTouched(road.p, road.w)) at(k).roads.push(road);
    const holder = new THREE.Group();
    holder.add(new THREE.Mesh(new THREE.BufferGeometry(), groundMat));
    group.add(holder);
    groundTiles = new TileLayer({
      parent: holder,
      keys: byTile.keys(),
      radius: Math.max(400, QUALITY.lampFar + 128),
      build: (i, j) => {
        const { areas, roads } = byTile.get(i + '_' + j);
        const B = drawGround(new Builder(), areas, roads).clip(i * TILE, j * TILE, TILE);
        if (!B.p.length) return null;
        const meshes = tiled(new THREE.Group(), B.geometry(), groundMat, TILE);
        return { objects: meshes, dispose: () => { for (const m of meshes) m.geometry.dispose(); } };
      },
    });
  } else tiled(group, drawGround(new Builder(), flat, data.roads).geometry(), groundMat, 320);
  const ponds = new THREE.Mesh(W.geometry(), stillWater({ vertexColors: true, roughness: 0.12, metalness: 0 }));
  ponds.receiveShadow = true;
  group.add(ponds);
  await bootStep('roads/areas', group);

  const special = DISTRICT === 'ubc' ? addLandmarks.prepare(data) : { style: () => null, skip: () => false, labelHeight: (b) => b.H };
  if (DISTRICT === 'ubc') prepareNorthShore(data);
  if (DISTRICT === 'ubc') prepareMacInnes(data);
  initClearance(data);
  const supports = planSupports(data);
  const lots = indexLots(data.lots, data.buildings);
  const buildings = addBuildings({ data, group, renderer, special, lots });
  await bootStep('buildings', group);
  const yards = addYards({ lots, group });
  await bootStep('lots/yards', group);
  const kerbside = DISTRICT === 'ubc' ? addKerbside({ data, lots, group }) : { update() {} };
  const storefronts = addStorefronts({ data, group });
  const labels = [];
  for (const b of data.buildings) {
    if (!b.n) continue;
    const [x, z] = centroid(b.p);
    labels.push({ name: b.n, x, y: baseOf(b) + special.labelHeight(b) + 2.5, z, size: Math.abs(signedArea(ringPoints(b.p))), H: b.H });
  }
  await bootStep('storefronts', group);
  const far = new FarCull(), before = group.children.length;
  far.add(buildings.far);
  const landmarks = DISTRICT === 'ubc' ? addLandmarks({ data, group, paint: (m, o) => paintMaterial(m, { ...o, far: true }) }) : { fountain: null, update() {}, setGlow() {} };
  for (const o of group.children.slice(before)) o.traverse((m) => { if (m.isMesh) far.add([m]); });
  await bootStep('landmarks', group);
  if (DISTRICT === 'ubc') addSites({ data, group, paint: paintMaterial });
  if (DISTRICT === 'ubc') addMacInnes({ data, group, paint: paintMaterial });
  await bootStep('sites', group);
  if (DISTRICT === 'ubc') addTerraces({ data, group, paint: paintMaterial });

  labels.sort((a, b) => b.size - a.size);
  const kept = [];
  for (const l of labels) {
    if (kept.some((k) => k.name === l.name && Math.hypot(k.x - l.x, k.z - l.z) < 120)) continue;
    kept.push(l);
  }

  if (DISTRICT === 'ubc') addPlazas({ data, group, paint: paintMaterial });
  await loadBakedTrees();
  plantCampus(data);
  const forest = addTrees(group, data.trees, renderer);
  addTreeColliders(data.trees, forest);
  const backyards = DISTRICT === 'ubc' ? addBackyards({ data, lots, group }) : { update() {} };
  await bootStep('trees', group);
  const IDLE = { update() {}, setGlow() {}, heads: [], materials: [], props: [] };
  let grass = IDLE, plants = IDLE, streetLights = IDLE, lamps = IDLE, trafficLights = IDLE, roadSigns = IDLE, calming = IDLE;
  let signage = IDLE, amenities = IDLE, markings = IDLE, utilities = IDLE, kerbs = IDLE, parking = IDLE, furniture = IDLE;
  const step = (name, group) => (STARTER ? null : bootStep(name, group));
  function* dressing(group) {
    grass = yield* grassSteps(data, group);
    yield step('grass', group);
    plants = yield* vegetationSteps(data, group);
    yield step('vegetation', group);
    streetLights = DISTRICT === 'ubc' ? (yield* streetLightSteps({ data, lots, group, paint: paintMaterial })) : { heads: [], update() {}, setGlow() {} };
    yield null;
    lamps = yield* lampSteps(data, group, paintMaterial, DISTRICT === 'ubc' ? residentialRoads(data, lots) : null, streetLights.heads);
    yield null;
    trafficLights = addTrafficLights({ data, group });
    yield null;
    roadSigns = addRoadSigns({ data, group });
    yield null;
    calming = addCalming({ data, group });
    yield step('lamps', group);
    signage = DISTRICT === 'ubc' ? (yield* signageSteps({ data, group, paint: paintMaterial, lamps })) : { update() {} };
    yield step('signage', group);
    amenities = DISTRICT === 'ubc' ? (yield* amenitySteps({ data, group, paint: paintMaterial })) : { update() {} };
    yield step('amenities', group);
    markings = yield* markingSteps(data, group, terrain.drape);
    yield null;
    utilities = DISTRICT === 'ubc' ? (yield* utilitySteps({ data, group, paint: paintMaterial, drape: terrain.drape })) : { update() {} };
    yield null;
    kerbs = DISTRICT === 'ubc' ? (yield* kerbSteps({ data, group, paint: paintMaterial, drape: terrain.drape })) : { update() {} };
    yield null;
    parking = DISTRICT === 'ubc' ? (yield* parkingSteps({ data, group, paint: paintMaterial, drape: terrain.drape })) : { update() {} };
    if (!STARTER) sports = addVenues(group);
    yield null;
    furniture = yield* furnitureSteps(data, group, paintMaterial, markings.props);
    yield step('props', group);
    if (!STARTER) vehicles = addVehicles(data, group, paintMaterial, PARKING[DISTRICT]);
    yield step('parked cars', group);
    if (!STARTER) crowd = addPeople(group);
    yield step('crowd', group);
    poiMeshes(group, DISTRICT === 'ubc' ? data.pois.filter((p) => !landmarkPoi(p)) : data.pois);
    yield step('pois', group);
  }
  const addVenues = (group) => (DISTRICT === 'ubc' ? addSports({ data, group, paint: paintMaterial, drape: terrain.drape }) : { venues: [], update() {} });
  const addPeople = (group) => (DISTRICT === 'ubc' ? addCrowd(data, group, paintMaterial, GROUND - 0.08) : emptyCrowd());
  let sports, vehicles, crowd;
  const stream = new Stream(renderer, group, starter);
  if (STARTER) {
    sports = addVenues(group);
    vehicles = addVehicles(data, group, paintMaterial, PARKING[DISTRICT]);
    crowd = addPeople(group);
    await bootStep('starter', group);
    stream.add('dressing', dressing);
  } else for (const wait of dressing(group)) if (wait) await wait;
  const contact = addContact(data);

  const namedAreas = [...(data.sites || []).filter((s) => s.r < 600), ...data.areas]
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

  const tide = { at: -Infinity, v: 0 };
  return {
    group,
    stream,
    drape: terrain.drape,
    crowd,
    get furniture() {
      return furniture;
    },
    vehicles,
    buildings,
    far,
    lots,
    fountain: landmarks.fountain,
    pools: pools.physics,
    poolMaterials: pools.materials,
    get trafficLightMaterials() {
      return [...trafficLights.materials, ...roadSigns.materials, ...calming.materials];
    },
    supports,
    storefronts,
    labels: kept,
    namedAreas,
    namedRoads: data.roads.filter((r) => r.n),
    venues: sports.venues,
    update(dt, time, hour, focus, weather, look = weather) {
      updateWind(dt, look);
      contact.update(focus);
      groundTiles?.update(focus);
      nearCover?.update(focus);
      PAINT.uVary.value = QUALITY.level > 0 ? 1 : 0;
      landmarks.update(dt, time, hour, focus);
      crowd.update(dt, focus, weather, hour);
      grass.update(focus);
      plants.update(focus);
      forest.update(focus);
      lamps.update(focus);
      streetLights.update(focus);
      trafficLights.update(focus, serverClock.now());
      roadSigns.update(focus);
      calming.update(focus);
      signage.update(focus);
      amenities.update(focus);
      furniture.update(focus);
      markings.update(focus);
      utilities.update(focus);
      kerbs.update(focus);
      parking.update(focus);
      sports.update(focus);
      pumpPaint();
      vehicles.update(focus);
      kerbside.update(time, focus);
      buildings.update(focus);
      yards.update(focus);
      backyards.update(focus);
      if (time - tide.at > 2) Object.assign(tide, { at: time, v: tideAt(serverClock.now()) });
      updateWater(dt, time, look, tide.v);
    },
    setWindowGlow(v, day) {
      setReadableGlow(1 - day);
      buildings.setGlow(v);
      landmarks.setGlow(v);
      lamps.setGlow(v);
      streetLights.setGlow(v);
      pools.setGlow(v);
      storefronts.setGlow(v);
    },
  };
}
