import * as THREE from 'three';
import { pointInRing } from './physics.js';
import { heightAt, normalAt } from './terrain.js';

function glowTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,214,150,1)');
  grad.addColorStop(0.35, 'rgba(255,190,120,0.45)');
  grad.addColorStop(1, 'rgba(255,170,100,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function addLamps(data, group, paint) {
  const CELL = 40;
  const grid = new Map();
  for (const b of data.buildings) {
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let i = 0; i < b.p.length; i += 2) {
      minx = Math.min(minx, b.p[i]); maxx = Math.max(maxx, b.p[i]);
      minz = Math.min(minz, b.p[i + 1]); maxz = Math.max(maxz, b.p[i + 1]);
    }
    for (let ix = Math.floor(minx / CELL); ix <= Math.floor(maxx / CELL); ix++) {
      for (let iz = Math.floor(minz / CELL); iz <= Math.floor(maxz / CELL); iz++) {
        const k = ix + ',' + iz;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(b);
      }
    }
  }
  const blocked = (x, z) => (grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || []).some((b) => pointInRing(b.p, x, z));
  const fountains = data.pois.filter((p) => p.t === 'fountain').map((p) => [p.x, p.z, p.n === 'Martha Piper Fountain' ? 19 : 5]);
  const taken = new Set();
  const spots = [];
  for (const road of data.roads) {
    if (road.w < 7) continue;
    const p = road.p;
    let carry = 12, side = 1;
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az, len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const nx = -dz / len, nz = dx / len;
      for (let d = carry; d < len; d += 30) {
        const off = road.w / 2 + 0.9;
        const x = ax + (dx * d) / len + nx * off * side, z = az + (dz * d) / len + nz * off * side;
        side = -side;
        const key = Math.round(x / 8) + ',' + Math.round(z / 8);
        if (taken.has(key) || blocked(x, z) || fountains.some(([fx, fz, r]) => Math.hypot(x - fx, z - fz) < r)) continue;
        taken.add(key);
        spots.push([x, z]);
      }
      carry = Math.max(0, carry - len) || ((30 - ((len - carry) % 30)) % 30);
    }
  }
  const post = new THREE.CylinderGeometry(0.06, 0.1, 4.3, 6).translate(0, 2.15, 0);
  const arm = new THREE.BoxGeometry(0.9, 0.08, 0.08).translate(0.4, 4.25, 0);
  const head = new THREE.CylinderGeometry(0.22, 0.3, 0.32, 8).translate(0.82, 4.12, 0);
  const metal = paint(new THREE.MeshStandardMaterial({ color: '#2f3438', roughness: 0.5, metalness: 0.5 }));
  const bulb = new THREE.MeshStandardMaterial({ color: '#f4ead8', emissive: new THREE.Color('#ffc983'), emissiveIntensity: 0 });
  const pool = new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2 });
  const poolGeo = new THREE.PlaneGeometry(11, 11).rotateX(-Math.PI / 2);
  const meshes = [[post, metal], [arm, metal], [head, bulb], [poolGeo, pool]].map(([geo, mat]) => {
    const m = new THREE.InstancedMesh(geo, mat, spots.length);
    m.castShadow = mat === metal;
    m.receiveShadow = false;
    group.add(m);
    return m;
  });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), tilt = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3(), n = new THREE.Vector3();
  spots.forEach(([x, z], i) => {
    const y = heightAt(x, z);
    q.setFromAxisAngle(up, ((i * 2.399) % (Math.PI * 2)));
    tilt.setFromUnitVectors(up, normalAt(x, z, n)).multiply(q);
    for (const [k, m] of meshes.entries()) {
      pos.set(x, y + (k === 3 ? 0.3 : -0.15), z);
      m.setMatrixAt(i, m4.compose(pos, k === 3 ? tilt : q, one));
    }
  });
  for (const m of meshes) m.computeBoundingSphere();
  meshes[3].visible = false;
  return {
    count: spots.length,
    setGlow(v) {
      bulb.emissiveIntensity = v * 3.2;
      pool.opacity = v * 0.85;
      meshes[3].visible = v > 0.03;
    },
  };
}
