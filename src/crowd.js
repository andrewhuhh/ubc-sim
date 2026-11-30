import * as THREE from 'three';

const COUNT = 320;
const CELL = 100;
const SHIRTS = ['#2b4a7a', '#7a2b33', '#2f6b4f', '#d6b14a', '#e8e4dc', '#3b3f46', '#8a5a9e', '#c9663a', '#4f86b8', '#1f2a44', '#9fb0b8', '#b83b5e'];
const UMBRELLAS = ['#1f2a44', '#b8323a', '#2f6b4f', '#e2b33c', '#3b3f46', '#4f86b8'];

function personGeometry() {
  const parts = [
    [new THREE.CylinderGeometry(0.2, 0.17, 0.62, 7).translate(0, 1.18, 0), '#ffffff'],
    [new THREE.CylinderGeometry(0.17, 0.12, 0.8, 7).translate(0, 0.45, 0), '#2d3340'],
    [new THREE.SphereGeometry(0.13, 8, 6).translate(0, 1.64, 0), '#d9b08c'],
    [new THREE.SphereGeometry(0.135, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.67, -0.01), '#3a2a20'],
    [new THREE.BoxGeometry(0.3, 0.36, 0.14).translate(0, 1.22, -0.22), '#4a4f58'],
  ];
  const pos = [], nor = [], col = [];
  const c = new THREE.Color();
  for (const [g0, hex] of parts) {
    const g = g0.toNonIndexed();
    c.set(hex);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

export function addCrowd(data, group, paint, ground) {
  const segs = [];
  const grid = new Map();
  for (const road of data.roads) {
    if (road.t !== 'path' || road.w < 2.6) continue;
    for (let i = 2; i < road.p.length; i += 2) {
      const ax = road.p[i - 2], az = road.p[i - 1], bx = road.p[i], bz = road.p[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 4) continue;
      const k = Math.floor((ax + bx) / 2 / CELL) + ',' + Math.floor((az + bz) / 2 / CELL);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(segs.length);
      segs.push({ ax, az, bx, bz, len, w: road.w });
    }
  }
  const near = (x, z, r) => {
    const out = [];
    const c = Math.ceil(r / CELL);
    const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL);
    for (let i = -c; i <= c; i++) for (let j = -c; j <= c; j++) out.push(...(grid.get(ix + i + ',' + (iz + j)) || []));
    return out;
  };
  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  const paintCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    paintCompile(shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace('vColor.rgb *= instanceColor.rgb;', 'vColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, step( 0.95, color.b ) );'));
  };
  mat.customProgramCacheKey = () => 'paint-crowd';
  const people = new THREE.InstancedMesh(personGeometry(), mat, COUNT);
  const umbrellaGeo = new THREE.ConeGeometry(0.62, 0.32, 8, 1, true).translate(0, 2.1, 0);
  const umbrellas = new THREE.InstancedMesh(umbrellaGeo, paint(new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide })), COUNT);
  for (const m of [people, umbrellas]) {
    m.castShadow = true;
    m.frustumCulled = false;
    group.add(m);
  }
  let seed = 99;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const col = new THREE.Color();
  const walkers = [];
  for (let i = 0; i < COUNT; i++) {
    people.setColorAt(i, col.set(SHIRTS[Math.floor(rand() * SHIRTS.length)]));
    umbrellas.setColorAt(i, col.set(UMBRELLAS[Math.floor(rand() * UMBRELLAS.length)]));
    walkers.push({ seg: -1, s: 0, dir: 1, off: 0, speed: 1 + rand() * 0.6, phase: rand() * 10, scale: 0.92 + rand() * 0.16 });
  }
  const place = (w, x, z, r) => {
    const list = near(x, z, r);
    if (!list.length) { w.seg = -1; return; }
    w.seg = list[Math.floor(rand() * list.length)];
    const sg = segs[w.seg];
    w.s = rand() * sg.len;
    w.dir = rand() < 0.5 ? 1 : -1;
    w.off = (rand() - 0.5) * Math.max(0, sg.w - 0.8);
  };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), zero = new THREE.Vector3(0, 0, 0);
  let time = 0, rain = false;
  return {
    update(dt, focus, weather) {
      if (!focus) return;
      time += dt;
      rain = weather === 'rain' || weather === 'snow';
      walkers.forEach((w, i) => {
        if (w.seg < 0 || Math.hypot(w.x - focus.x, w.z - focus.z) > 260) place(w, focus.x, focus.z, 220);
        if (w.seg < 0) {
          people.setMatrixAt(i, m4.makeScale(0, 0, 0));
          umbrellas.setMatrixAt(i, m4.makeScale(0, 0, 0));
          return;
        }
        let sg = segs[w.seg];
        w.s += w.dir * w.speed * dt;
        if (w.s < 0 || w.s > sg.len) {
          const ex = w.s < 0 ? sg.ax : sg.bx, ez = w.s < 0 ? sg.az : sg.bz;
          const next = near(ex, ez, 1).filter((k) => k !== w.seg && (Math.hypot(segs[k].ax - ex, segs[k].az - ez) < 1.5 || Math.hypot(segs[k].bx - ex, segs[k].bz - ez) < 1.5));
          if (next.length) {
            w.seg = next[Math.floor(rand() * next.length)];
            sg = segs[w.seg];
            const atStart = Math.hypot(sg.ax - ex, sg.az - ez) < 1.5;
            w.s = atStart ? 0 : sg.len;
            w.dir = atStart ? 1 : -1;
          } else {
            w.dir = -w.dir;
            w.s = Math.max(0, Math.min(sg.len, w.s));
          }
        }
        const ux = (sg.bx - sg.ax) / sg.len, uz = (sg.bz - sg.az) / sg.len;
        w.x = sg.ax + ux * w.s - uz * w.off;
        w.z = sg.az + uz * w.s + ux * w.off;
        const bob = Math.abs(Math.sin((time + w.phase) * 5.5 * w.speed)) * 0.05;
        q.setFromAxisAngle(up, Math.atan2(ux * w.dir, uz * w.dir));
        p.set(w.x, ground + bob, w.z);
        s.setScalar(w.scale);
        people.setMatrixAt(i, m4.compose(p, q, s));
        umbrellas.setMatrixAt(i, rain ? m4.compose(p, q, s) : m4.compose(p, q, zero));
      });
      people.instanceMatrix.needsUpdate = true;
      umbrellas.instanceMatrix.needsUpdate = true;
    },
  };
}
