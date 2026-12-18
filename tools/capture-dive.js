// Diving under the real ocean (render/seabed.js, preview only: the game doesn't build it): dive=<shot>[@<spot>]. Unlike
// every other capture this one reads data/terrain.bin, the heightfield alone (never the split, campus data or baked tiles), so
// the ocean's shore texture and the floor under it are the game's own; land is a bounded stand-in cut from the same heights
// that leaves out what world/terrain.js leaves out (triangles deeper than 0.6 m). Spots: `spanish` (Spanish Banks, sand,
// the default) and `tower` (Tower Beach, a steep rocky shore). Shots: `surface` (1.6 m over the water 20 m out),
// `line` (the eye 3 cm under the waterline), `shallow` (1.3 m down, 45 m out), `deep` (6 m down, 190 m out), `up`
// (looking up from 4 m), `shore` (looking back at the beach from 2 m down) or `live` (swim it: WASD, C dives, Space rises,
// drag to look). Under the water the scene's fog takes the water's colour and a 45 m reach (uniforms only), so the shore hazes
// with the floor. Every shot first swims a scripted crossing after the warm-up (surface, down through the line, out to the
// deep shelf, back up) and fails if it compiles a program or uploads a buffer or texture. Stats: the eye's depth,
// `compiled` (0), `uploads` (0), the seabed's draws, triangles and buffer bytes, and `updateMs` (max of Seabed.update).
import * as THREE from 'three';

export const SPOTS = { spanish: { at: [1330, -1934], out: [0, -1] }, tower: { at: [-1352, -821], out: [-1, 0] } };
const SHOTS = { surface: [20, 1.6, -0.12], line: [40, -0.03, -0.02], shallow: [45, -1.3, -0.12], deep: [190, -6, -0.2], up: [120, -4, 1.1], shore: [70, -2, 0.05, true], live: [40, 0.4, -0.1] };
export const UPLOADS = ['compileShader', 'linkProgram', 'bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texImage3D', 'texStorage2D', 'compressedTexImage2D'];

export function land(T, cx, cz) {
  const S = 4.75, R = 34, DRY = T.WATER_LEVEL - 0.6, pos = [], col = [], idx = [];
  const sand = new THREE.Color('#c9b48a'), grass = new THREE.Color('#6f8a4c'), c = new THREE.Color();
  for (let j = 0; j <= 2 * R; j++) {
    for (let i = 0; i <= 2 * R; i++) {
      const x = Math.round(cx / S) * S + (i - R) * S, z = Math.round(cz / S) * S + (j - R) * S, y = T.heightAt(x, z);
      c.copy(grass).lerp(sand, 1 - THREE.MathUtils.smoothstep(y, T.WATER_LEVEL + 0.8, T.WATER_LEVEL + 3));
      pos.push(x, y, z);
      col.push(c.r, c.g, c.b);
    }
  }
  const n = 2 * R + 1, low = (k) => pos[k * 3 + 1] < DRY;
  for (let j = 0; j < 2 * R; j++) {
    for (let i = 0; i < 2 * R; i++) {
      const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
      if (!(low(a) && low(d) && low(b))) idx.push(a, d, b);
      if (!(low(b) && low(d) && low(e))) idx.push(b, d, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
}

export async function diveShot(arg = 'deep', size = 512, stage, frames) {
  const [shot, where = 'spanish'] = arg.split('@');
  if (!SHOTS[shot] || !SPOTS[where]) throw new Error('dive shots: ' + Object.keys(SHOTS).join(', ') + ', each with @' + Object.keys(SPOTS).join(' or @'));
  const real = window.fetch;
  window.fetch = (u, ...rest) => (String(u).includes('/split/') ? Promise.resolve(new Response(null, { status: 404 })) : real(u, ...rest));
  const T = await import('../src/world/terrain.js');
  await T.loadTerrain('data/terrain.bin');
  window.fetch = real;
  const [{ oceanMaterial, updateWater, WATER, shoreOf }, { Seabed }, { PAINT }, { warmUp }] = await Promise.all([
    import('../src/render/water.js'), import('../src/render/seabed.js'), import('../src/render/paint.js'), import('../src/core/perf.js'),
  ]);
  for (let i = 0; i < 400 && WATER.uRippleTex.value.version < 2; i++) await new Promise((r) => setTimeout(r, 25));
  PAINT.uSkyTint.value.set('#b1d7e4');
  const live = shot === 'live', w = live ? innerWidth : size, h = live ? innerHeight : Math.round((size * 9) / 16);
  const renderer = new THREE.WebGLRenderer({ antialias: !live, preserveDrawingBuffer: !live });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  const out = renderer.domElement;
  if (live) out.className = 'shot wide';
  Object.assign(out.style, { width: w + 'px', height: h + 'px', display: 'block' });
  const scene = new THREE.Scene(), horizon = new THREE.Color('#cfe2f2');
  scene.background = horizon;
  scene.fog = new THREE.Fog(horizon, 220, 1900);
  const sun = new THREE.DirectionalLight('#fff4e2', 2.2);
  sun.position.set(-300, 500, 200);
  scene.add(sun, new THREE.HemisphereLight('#d6e4f0', '#4a5a3c', 1.1));
  const { at: [sx, sz], out: [ox, oz] } = SPOTS[where], WL = T.WATER_LEVEL;
  scene.add(land(T, sx, sz));
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000, 40, 40), oceanMaterial());
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = WL;
  scene.add(ocean);
  const seabed = new Seabed(shoreOf(ocean.material));
  scene.add(seabed.mesh);
  const air = { color: horizon.clone(), near: scene.fog.near, far: scene.fog.far }, sea = { color: new THREE.Color('#0f4a5c'), near: 0, far: 45 };
  const veil = (under) => {
    const f = under ? sea : air;
    scene.fog.color.copy(f.color);
    Object.assign(scene.fog, { near: f.near, far: f.far });
  };
  const cam = new THREE.PerspectiveCamera(70, w / h, 0.1, 7000);
  cam.rotation.order = 'YXZ';
  const yaw0 = Math.atan2(-ox, -oz);
  const place = (d, y, pitch, back) => {
    const x = sx + ox * d, z = sz + oz * d;
    cam.position.set(x, Math.max(WL + y, T.heightAt(x, z) + 0.5), z);
    cam.rotation.set(pitch, yaw0 + (back ? Math.PI : 0), 0);
    cam.updateMatrixWorld();
  };
  place(...SHOTS.surface);
  scene.updateMatrixWorld(true);
  await warmUp(renderer, scene, cam, { shadows: false });
  renderer.render(scene, cam);
  const warmed = renderer.info.programs.length, gl = renderer.getContext(), calls = {}, saved = {};
  for (const k of UPLOADS) {
    if (!gl[k]) continue;
    saved[k] = gl[k];
    gl[k] = (...a) => { calls[k] = (calls[k] || 0) + 1; return saved[k].apply(gl, a); };
  }
  let t = 0, updateMs = 0, shown = 0;
  const step = (d, y, pitch) => {
    t += 1 / 30;
    updateWater(1 / 30, t, 'clear');
    place(d, y, pitch);
    const t0 = performance.now();
    shown += seabed.update(cam) ? 1 : 0;
    veil(cam.position.y < WL);
    updateMs = Math.max(updateMs, performance.now() - t0);
    renderer.render(scene, cam);
  };
  renderer.setSize(w / 4, h / 4, false);
  for (let i = 0; i <= 20; i++) step(10, 1.6 - i * 0.12, -0.1);
  for (let i = 0; i <= 60; i++) step(10 + i * 3, -0.8 - Math.min(5.2, i * 0.1), -0.1);
  for (let i = 0; i <= 25; i++) step(190, -6 + i * 0.26, 0.3);
  gl.finish();
  renderer.setSize(w, h, false);
  for (const k in saved) gl[k] = saved[k];
  const compiled = renderer.info.programs.length - warmed, uploads = Object.values(calls).reduce((a, b) => a + b, 0);
  if (compiled || uploads) throw new Error('the crossing compiled ' + compiled + ' programs and made ' + uploads + ' GPU uploads after the warm-up: ' + JSON.stringify(calls));
  const pos = seabed.mesh.geometry.attributes.position, bytes = pos.array.byteLength + seabed.mesh.geometry.index.array.byteLength;
  const stats = { spot: where, compiled, uploads, crossingFrames: 106, seabedFrames: shown, updateMs: +updateMs.toFixed(3), seabedTriangles: seabed.mesh.geometry.index.count / 3, seabedBytes: bytes };
  stage.classList.add('model');
  stage.append(out);
  if (live) {
    document.body.style.margin = '0';
    stage.style.cssText = 'position:fixed;inset:0';
    const hud = Object.assign(document.createElement('output'), { style: 'position:fixed;left:12px;bottom:12px;font:600 14px system-ui;color:#fff;background:#061430c0;padding:6px 10px;border-radius:8px' });
    document.body.append(hud);
    const held = new Set();
    let yaw = yaw0, pitch = -0.1, drag = null, last = performance.now();
    place(...SHOTS.live);
    addEventListener('keydown', (e) => held.add(e.code));
    addEventListener('keyup', (e) => held.delete(e.code));
    out.addEventListener('pointerdown', (e) => (drag = [e.clientX, e.clientY]));
    addEventListener('pointerup', () => (drag = null));
    addEventListener('pointermove', (e) => {
      if (!drag) return;
      yaw -= (e.clientX - drag[0]) * 0.004;
      pitch = THREE.MathUtils.clamp(pitch - (e.clientY - drag[1]) * 0.004, -1.4, 1.4);
      drag = [e.clientX, e.clientY];
    });
    const loop = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000), p = cam.position, v = 3;
      last = now;
      t += dt;
      const f = (held.has('KeyW') ? 1 : 0) - (held.has('KeyS') ? 1 : 0), r = (held.has('KeyD') ? 1 : 0) - (held.has('KeyA') ? 1 : 0);
      p.x += (-Math.sin(yaw) * f + Math.cos(yaw) * r) * v * dt;
      p.z += (-Math.cos(yaw) * f - Math.sin(yaw) * r) * v * dt;
      p.y += ((held.has('Space') ? 1 : 0) - (held.has('KeyC') ? 1 : 0)) * 1.2 * dt;
      p.y = THREE.MathUtils.clamp(p.y, T.heightAt(p.x, p.z) + 0.4, WL + 1.6);
      cam.rotation.set(pitch, yaw, 0);
      updateWater(dt, t, 'clear');
      seabed.update(cam);
      veil(p.y < WL);
      renderer.render(scene, cam);
      hud.textContent = Math.max(0, WL - p.y).toFixed(1) + ' m';
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    return stats;
  }
  place(...SHOTS[shot]);
  seabed.update(cam);
  veil(cam.position.y < WL);
  renderer.render(scene, cam);
  const before = renderer.info.render;
  stats.depth = +Math.max(0, WL - cam.position.y).toFixed(2);
  stats.floor = +(WL - T.heightAt(cam.position.x, cam.position.z)).toFixed(2);
  stats.draws = before.calls;
  stats.triangles = before.triangles;
  const still = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot wide' });
  still.getContext('2d').drawImage(out, 0, 0);
  out.replaceWith(still);
  renderer.dispose();
  renderer.forceContextLoss();
  await frames(2);
  return stats;
}
