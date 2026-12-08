// Individual, world-oriented crowns in two shared instance pools. One row in
// the data texture stores each crown's measured foliage and inferred branch joints.
import * as THREE from 'three';
import { RELIEF } from '../core/relief.js';
import { QUALITY } from '../core/quality.js';
import { KIND } from '../render/foliage.js';
import { uploadUsed } from '../render/instanceupload.js';
import { rng } from '../buildings/buildkit.js';
import { CROWNS } from './reliefcrowns.js';

const NEAR = 24, MID = 10, ROOT = NEAR + MID, JOINT = ROOT + 4, STRIDE = JOINT + NEAR + MID;
const kinds = [KIND.oak, KIND.maple, KIND.ornamental];
const key = (x, z) => x * 65536 + z;
const indices = RELIEF && new Map(CROWNS.map(([x, z], i) => [key(x, z), i]));

export function crownIndex(t, spec, species) {
  if (!indices || t[0] < -850 || t[0] >= -450 || t[1] < -990 || t[1] >= -430) return -1;
  const i = indices.get(key(Math.round(10 * t[0]), Math.round(10 * t[1])));
  if (i === undefined) return -1;
  const [, , sp, height, radius] = CROWNS[i];
  // Match the distant billboard to the measured near object. The spec belongs
  // to addTrees only. Physical positions, traversal and tree IDs stay unchanged.
  spec.sp = sp;
  spec.s = radius / (10 * species[sp].R);
  spec.sy = height / (10 * species[sp].H);
  spec.surveyed = true;
  return i;
}

function crownTexture() {
  const data = new Float32Array(CROWNS.length * STRIDE * 4);
  CROWNS.forEach(([, , , h, , diameterScale, packed], i) => {
    const bytes = atob(packed), height = h / 10, r = diameterScale / 100;
    const set = (j, x, y, z, size) => data.set([x, y, z, size], (i * STRIDE + j) * 4);
    const fork = Math.min(5.6, height * 0.24);
    let dx = 0, dz = 0;
    for (let j = 0; j < ROOT; j++) {
      const k = j * 4, x = (bytes.charCodeAt(k) - 128) / 10, y = bytes.charCodeAt(k + 1) / 5;
      const z = (bytes.charCodeAt(k + 2) - 128) / 10, size = bytes.charCodeAt(k + 3) / 10;
      set(j, x, y, z, size);
      // Infer a branch that leaves the fork outwards and turns up towards
      // the observed spray. LiDAR does not resolve individual branch paths.
      set(JOINT + j, x * 0.57 - z * 0.08, fork + (y - fork) * 0.34, z * 0.57 + x * 0.08, r * 0.21);
      if (j < NEAR) { dx += x / NEAR; dz += z / NEAR; }
    }
    set(ROOT, 0, 0, 0, r * 1.23);
    set(ROOT + 1, 0, 1.4, 0, r);
    set(ROOT + 2, dx * 0.14, fork, dz * 0.14, r * 0.74);
    set(ROOT + 3, dx * 0.55, height * 0.64, dz * 0.55, r * 0.27);
  });
  const tex = new THREE.DataTexture(data, STRIDE, CROWNS.length, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  return tex;
}

function crownMaterial(base, tex) {
  const m = base.clone();
  // Interiors wraps each scene material later. Capture the original hook now
  // or the base and this clone both inject the same cut-volume uniforms.
  const compile = base.onBeforeCompile, cacheKey = base.customProgramCacheKey();
  m.defines = { ...base.defines };
  m.onBeforeCompile = (shader, renderer) => {
    compile.call(base, shader, renderer);
    shader.uniforms.uCrownNodes = { value: tex };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform highp sampler2D uCrownNodes;\nattribute float aCrownRow;\nattribute float aNode;')
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        'vec4 growth = texelFetch( uCrownNodes, ivec2( int( aNode ), int( aCrownRow ) ), 0 );',
        'transformed = growth.xyz + transformed * growth.w;',
      ].join('\n'));
  };
  m.customProgramCacheKey = () => cacheKey + '-lidar-crowns';
  return m;
}

// Every vertex is relative to a measured node. Reuse the game's leaf atlas,
// seasonal colours, sway, branch depth and cutout shadow path.
function template(near, capacity) {
  const geo = new THREE.BufferGeometry();
  const p = [], n = [], c = [], uv = [], branch = [], nodes = [], index = [];
  const rand = rng(7331), TAU = Math.PI * 2;
  const start = near ? 0 : NEAR, end = near ? NEAR : ROOT;
  const sprays = near ? [3, 4, 5, 6][QUALITY.level] : QUALITY.level < 2 ? 2 : 3;
  const bark = new THREE.Color('#5b4838');
  function limb(a, b, sides, r0, r1, sway, phase) {
    const first = nodes.length;
    for (let ring = 0; ring < 2; ring++) {
      for (let j = 0; j < sides; j++) {
        const angle = j * TAU / sides, x = Math.cos(angle), z = Math.sin(angle);
        const rad = ring ? r1 : r0;
        p.push(rad * x, 0, rad * z); n.push(x, 0, z);
        const tone = 0.8 + 0.25 * rand();
        c.push(bark.r * tone, bark.g * tone, bark.b * tone); uv.push(0.97, 0.88);
        nodes.push(ring ? b : a);
        branch.push(sway * ring, phase, 0.6);
        if (ring) {
          const u = first + j, v = first + (j + 1) % sides;
          index.push(u, u + sides, v, v, u + sides, v + sides);
        }
      }
    }
  }
  for (let i = 0; i < 3; i++) limb(ROOT + i, ROOT + i + 1, near ? 8 : 5, 1, 1, i * 0.05, 0);
  const normal = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  for (let i = start; i < end; i++) {
    const phase = rand();
    if (near) {
      limb(ROOT + 2, JOINT + i, 4, 0.42, 1, 0.28, phase);
      limb(JOINT + i, i, 3, 1, 0.015, 0.73, phase);
    } else if (i % 2 === 0) limb(ROOT + 2, i, 3, 0.45, 0.02, 0.75, phase);
    for (let j = 0; j < sprays; j++) {
      const first = nodes.length;
      const a = TAU * (j / sprays + phase), y = j === 0 ? 0.93 : (rand() - 0.35) * 0.8;
      normal.set(Math.cos(a), y, Math.sin(a)).normalize();
      right.set(-normal.z, (rand() - 0.5) * 0.65, normal.x).normalize();
      up.crossVectors(right, normal).normalize();
      const size = (near ? 1.06 : 1.21) * (0.93 + rand() * 0.17);
      const spread = near ? 0.38 : 0.20;
      const tint = 0.77 + rand() * 0.29;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = u * size, z = v * size * 0.91;
        p.push(right.x * x + up.x * z + normal.x * spread, right.y * x + up.y * z + normal.y * spread, right.z * x + up.z * z + normal.z * spread);
        n.push(normal.x * 0.73, 0.89 + normal.y * 0.3, normal.z * 0.73);
        const tone = tint * (0.86 + v * 0.14);
        c.push(tone, tone * 1.03, tone * 0.94); uv.push((u + 1) * 0.25, (v + 1) * 0.5);
        branch.push(0.9, phase + 0.23 * j, 0.46 - v * 0.24);
        nodes.push(i);
      }
      index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }
  for (const [name, values, count] of [['position',p,3],['normal',n,3],['color',c,3],['uv',uv,2],['aBranch',branch,3],['aNode',nodes,1]]) {
    geo.setAttribute(name, new THREE.Float32BufferAttribute(values, count));
  }
  geo.setIndex(index);
  geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1));
  geo.setAttribute('aCrownRow', new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1));
  return geo;
}

export function crownPools(group, mat, depth) {
  if (!RELIEF) return null;
  const texture = crownTexture(), leaves = crownMaterial(mat, texture), shadow = crownMaterial(depth, texture);
  const mesh = (near) => {
    const capacity = CROWNS.length;
    const m = new THREE.InstancedMesh(template(near, capacity), leaves, capacity);
    m.name = near ? 'LiDAR crowns near' : 'LiDAR crowns mid';
    // Warm the instance-colour shader even when starting outside Main Mall.
    m.setColorAt(0, new THREE.Color(0xffffff));
    m.count = 0;
    m.castShadow = near;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.customDepthMaterial = shadow;
    group.add(m);
    return m;
  };
  const near = mesh(true), mid = mesh(false), placement = new THREE.Matrix4();
  return {
    reset() { near.count = mid.count = 0; },
    add(it, close) {
      const m = close ? near : mid, i = m.count++;
      m.setMatrixAt(i, placement.makeTranslation(it.x, it.matrix.elements[13], it.z));
      m.setColorAt(i, it.color);
      m.geometry.attributes.aKind.setX(i, kinds[it.sp]);
      m.geometry.attributes.aCrownRow.setX(i, it.crown);
    },
    upload() {
      for (const m of [near, mid]) {
        m.visible = m.count > 0;
        uploadUsed(m, m.geometry.attributes.aKind, m.geometry.attributes.aCrownRow);
      }
    },
  };
}
