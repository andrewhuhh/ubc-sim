// The underwater look (render/underwater.js, render/sealife.js, behind DIVE_OPEN): under=<shot>[@<spot>]. Reads
// data/terrain.bin like dive= (the heightfield alone, never the split, campus data or tiles) for the ocean's real shore
// texture, builds a bounded stand-in shore (tools/capture-dive.js land), the ocean, a stand-in body for the player and the
// real PaintPost, then draws each shot twice: left as the seabed preview drew it (fog swapped by eye height, no lens pass,
// no sea life), right with Underwater. Camera placements, first and third person (the body is where the player would be):
// `fp` (the lens 1.6 m down), `lensunder` (the lens under, the body at the surface), `lensover` (the lens over, the body
// 2.5 m down), `splitover` and `splitunder` (the near plane across the waterline, the eye 3 cm over or under it), `tilt`
// (the same, rolled), `up` (looking up from 4 m), `kelp` (a bed), `night`, `orbit` (four frames of a third-person orbit
// crossing the surface) or `sheet` (all of them, one row each). Before any shot it runs a scripted crossing after the
// warm-up (far over, down through the near-plane split, out to the deep shelf, an orbit across the surface around the
// body, back up, night, reduced motion on and off, a dry cockpit or cabin lens (a craft's first-person seat) lowered
// through the waterline, which must stay `over`) and fails on any program compile or buffer or texture upload, or if
// the fog is not exactly the air's once the lens is back up. It also fails if building Underwater changes a fast frame
// (the paint post-process's speed blur and lines on) far over the water before the lens has ever been near the sea, as
// the game boots (`bootDiff`, 0), or if the speed blur takes the water off the edge of an underwater frame (`fastRing`). Stats: `compiled` and `uploads` (0), `programs` added (the
// seabed, kelp and fish, and the post-process's final pass relinked with the lens pass; the game links that once),
// `draws`/`triangles` added under water, `bytes` of the new geometry, `updateMs` (max of Underwater.update over the
// crossing), `skipMs` (the same, far above water), `wobble` (mean pixel change between two lens times with motion on) and
// `still` (the same with reduced motion: 0), `perCallMs` (Underwater.update averaged over 2000 calls under, split and far over).
import * as THREE from 'three';
import { SPOTS, UPLOADS, land } from './capture-dive.js';

const AIR = '#cfe2f2', NIGHT_TINT = '#141c2c', DAY_TINT = '#b1d7e4';
const SHOTS = {
  fp: { lens: [60, -1.6], pitch: -0.05 },
  lensunder: { body: [60, -0.35], orbit: [3.4, -0.3] },
  lensover: { body: [60, -2.5], orbit: [5, 0.75] },
  splitover: { lens: [40, 0.03], pitch: -0.04 },
  splitunder: { lens: [40, -0.03], pitch: 0.06 },
  tilt: { lens: [40, 0.0], pitch: 0.0, roll: 0.3 },
  up: { lens: [120, -4], pitch: 1.1 },
  kelp: { lens: [105, -2.2], pitch: -0.18, yaw: 0.9 },
  night: { lens: [60, -1.6], pitch: -0.05, night: true },
};
const ORBIT = [0.4, 0.06, -0.045, -0.35];
/** The paint post-process's speed amount (render/speedfx.js) for the boot and speed checks: a fast scooter or a long fall. */
const BOOT_SPEED = 0.3, FAST = 0.6, FAST_RING = 4;

export async function underShot(arg = 'sheet', size = 512, stage, frames) {
  const [shot, where = 'spanish'] = arg.split('@');
  if (!(SHOTS[shot] || shot === 'orbit' || shot === 'sheet') || !SPOTS[where]) throw new Error('under shots: ' + [...Object.keys(SHOTS), 'orbit', 'sheet'].join(', ') + ', each with @' + Object.keys(SPOTS).join(' or @'));
  const real = window.fetch;
  window.fetch = (u, ...rest) => (String(u).includes('/split/') ? Promise.resolve(new Response(null, { status: 404 })) : real(u, ...rest));
  const T = await import('../src/world/terrain.js');
  await T.loadTerrain('data/terrain.bin');
  window.fetch = real;
  const [{ oceanMaterial, updateWater, WATER }, { PAINT, PaintPost }, { warmUp }, { Underwater, UNDER }] = await Promise.all([
    import('../src/render/water.js'), import('../src/render/paint.js'), import('../src/core/perf.js'), import('../src/render/underwater.js'),
  ]);
  for (let i = 0; i < 400 && WATER.uRippleTex.value.version < 2; i++) await new Promise((r) => setTimeout(r, 25));
  const w = size, h = Math.round((size * 9) / 16);
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, logarithmicDepthBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const broken = [];
  renderer.debug.onShaderError = (gl, program, vs, fs) => broken.push(gl.getShaderInfoLog(vs) + gl.getShaderInfoLog(fs));
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  const post = new PaintPost(renderer);
  post.fightZone(null, 0);
  post.setSize(w, h, 1);
  const scene = new THREE.Scene(), horizon = new THREE.Color(AIR);
  scene.background = horizon;
  scene.fog = new THREE.Fog(horizon, 220, 1900);
  const sun = new THREE.DirectionalLight('#fff4e2', 2.2), hemi = new THREE.HemisphereLight('#d6e4f0', '#4a5a3c', 1.1);
  sun.position.set(-300, 500, 200);
  scene.add(sun, hemi);
  const { at: [sx, sz], out: [ox, oz] } = SPOTS[where], WL = T.WATER_LEVEL;
  scene.add(land(T, sx, sz));
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000, 40, 40), oceanMaterial());
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = WL;
  scene.add(ocean);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.1, 4, 10), new THREE.MeshStandardMaterial({ color: '#e0663a', roughness: 0.6 }));
  scene.add(body);
  const cam = new THREE.PerspectiveCamera(70, w / h, 0.1, 7000);
  cam.rotation.order = 'YXZ';
  const yaw0 = Math.atan2(-ox, -oz);
  const at = (d) => [sx + ox * d, sz + oz * d];
  const lens = (d, y, pitch, yaw = 0, roll = 0) => {
    const [x, z] = at(d);
    cam.position.set(x, Math.max(WL + y, T.heightAt(x, z) + 0.5), z);
    cam.rotation.set(pitch, yaw0 + yaw, roll);
    cam.updateMatrixWorld();
  };
  const orbit = (b, dist, pitch) => {
    const [x, z] = at(b[0]);
    body.position.set(x, WL + b[1], z);
    body.visible = true;
    cam.position.set(x - ox * dist * Math.cos(pitch), WL + b[1] + 0.5 + dist * Math.sin(pitch), z - oz * dist * Math.cos(pitch));
    cam.lookAt(x, WL + b[1] + 0.5, z);
    cam.updateMatrixWorld();
  };
  const place = (s) => {
    body.visible = false;
    if (s.body) orbit(s.body, ...s.orbit);
    else lens(s.lens[0], s.lens[1], s.pitch, s.yaw, s.roll);
  };
  const night = (on) => {
    PAINT.uSkyTint.value.set(on ? NIGHT_TINT : DAY_TINT);
    horizon.set(on ? '#1a2333' : AIR);
    sun.intensity = on ? 0.05 : 2.2;
    hemi.intensity = on ? 0.25 : 1.1;
  };
  night(false);
  place(SHOTS.fp);
  scene.updateMatrixWorld(true);
  const screen = { scene: post.quadScene, camera: post.quadCam, toneMappings: [THREE.ACESFilmicToneMapping], glow: [post.down, post.blur].map((m) => new THREE.Mesh(post.quad.geometry, m)), glowTarget: post.a };
  await warmUp(renderer, scene, cam, { shadows: false, screen, sceneTarget: post.scene });
  post.render(scene, cam);
  const base = renderer.info.programs.length;
  const count = (fn) => {
    renderer.info.autoReset = false;
    renderer.info.reset();
    renderer.setRenderTarget(post.scene);
    fn();
    renderer.setRenderTarget(null);
    renderer.info.autoReset = true;
    return { draws: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  };
  body.visible = false;
  const plain = count(() => renderer.render(scene, cam));
  const pixels = () => {
    const gl = renderer.getContext(), px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px;
  };
  const meanDiff = (a, b, keep = () => true) => {
    let s = 0, k = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (!keep((i / 4) % w, Math.floor(i / 4 / w))) continue;
      s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
      k += 3;
    }
    return +(s / Math.max(1, k)).toFixed(3);
  };
  const boot = () => {
    lens(20, 30, 0.5);
    post.final.uniforms.uSpeed.value = BOOT_SPEED;
    post.render(scene, cam);
    post.final.uniforms.uSpeed.value = 0;
    return pixels();
  };
  const bootPlain = boot();
  const under = new Underwater({ scene, post });
  const fogAir = () => Object.assign(scene.fog, { near: 220, far: 1900 }).color.copy(horizon);
  scene.updateMatrixWorld(true);
  await warmUp(renderer, scene, cam, { shadows: false, screen, sceneTarget: post.scene });
  under.update(0, cam);
  const bootDiff = meanDiff(bootPlain, boot());
  if (bootDiff) throw new Error('built and never near the sea, the look changed a fast frame far over the water: mean diff ' + bootDiff);
  place(SHOTS.fp);
  under.update(0, cam);
  post.render(scene, cam);
  under.reduced = false;
  if (broken.length) throw new Error('shader errors: ' + broken.join(' | '));
  const programs = renderer.info.programs.length - base;
  const gl = renderer.getContext(), calls = {}, saved = {};
  for (const k of UPLOADS) {
    if (!gl[k]) continue;
    saved[k] = gl[k];
    gl[k] = (...a) => { calls[k] = (calls[k] || 0) + 1; return saved[k].apply(gl, a); };
  }
  let t = 0, updateMs = 0, skipMs = 0, n = 0;
  const times = [];
  const states = {};
  const frame = (move, record = true) => {
    t += 1 / 30;
    updateWater(1 / 30, t, 'clear');
    post.final.uniforms.uTime.value = t;
    move();
    const t0 = performance.now();
    const s = under.update(1 / 30, cam);
    const ms = performance.now() - t0;
    if (record) {
      updateMs = Math.max(updateMs, ms);
      times.push(ms);
    }
    else skipMs = Math.max(skipMs, ms);
    states[s] = (states[s] || 0) + 1;
    n++;
    post.render(scene, cam);
  };
  post.setSize(w, h, 0.25);
  for (let i = 0; i <= 10; i++) frame(() => lens(20, 30 - i * 2, -0.1), false);
  for (let i = 0; i <= 24; i++) frame(() => lens(20, 1.6 - i * 0.1, -0.1 + (i % 5) * 0.08));
  for (let i = 0; i <= 40; i++) frame(() => lens(20 + i * 4.5, -0.8 - Math.min(5.2, i * 0.15), -0.1));
  for (let i = 0; i <= 30; i++) frame(() => orbit([60, -0.35], 3.4, 0.6 - i * 0.04));
  for (let i = 0; i <= 30; i++) frame(() => orbit([60, -2.5], 2.5 + i * 0.1, -0.6 + i * 0.05));
  night(true);
  for (let i = 0; i <= 10; i++) frame(() => lens(60, -1.6 + i * 0.2, 0.2 - i * 0.04));
  night(false);
  under.reduced = true;
  for (let i = 0; i <= 10; i++) frame(() => lens(40, -0.06 + i * 0.012, 0.0, 0, 0.3));
  under.reduced = false;
  for (let i = 0; i <= 12; i++) frame(() => lens(40, -0.2 + i * 0.2, -0.05));
  under.dry = () => true;
  const cabin = [];
  for (let i = 0; i <= 6; i++) {
    frame(() => lens(40, 0.1 - i * 0.04, 0.0));
    cabin.push(under.state);
  }
  under.dry = null;
  if (cabin.some((s) => s !== 'over')) throw new Error('a dry cabin lens at the waterline left the air: ' + cabin.join(', '));
  frame(() => lens(20, 30, -0.1), false);
  gl.finish();
  post.setSize(w, h, 1);
  for (const k in saved) gl[k] = saved[k];
  const compiled = renderer.info.programs.length - base - programs, uploads = Object.values(calls).reduce((a, b) => a + b, 0);
  if (compiled || uploads) throw new Error('the crossing compiled ' + compiled + ' programs and made ' + uploads + ' GPU uploads after the warm-up: ' + JSON.stringify(calls));
  const restored = scene.fog.near === 220 && scene.fog.far === 1900 && scene.fog.color.equals(horizon);
  if (!restored) throw new Error('the fog was not restored after the crossing: ' + JSON.stringify({ near: scene.fog.near, far: scene.fog.far, color: scene.fog.color.getHexString() }));
  let bytes = 0;
  for (const o of under.objects) for (const a of [...Object.values(o.geometry.attributes), o.geometry.index]) bytes += a.array.byteLength;
  const loop = (y) => {
    lens(60, y, -0.05);
    const t0 = performance.now();
    for (let i = 0; i < 2000; i++) under.update(0, cam);
    return +((performance.now() - t0) / 2000).toFixed(5);
  };
  const perCall = { under: loop(-1.6), split: loop(0.0), over: loop(30) };
  body.visible = false;
  lens(60, -1.6, -0.05);
  under.update(0, cam);
  const wet = count(() => renderer.render(scene, cam));

  const lensDiff = (still) => {
    under.reduced = still;
    lens(60, -1.6, -0.05);
    WATER.uWTime.value = 5;
    const pair = [1, 1.7].map((u) => {
      post.final.uniforms.uTime.value = u;
      under.update(0, cam);
      post.render(scene, cam);
      return pixels();
    });
    let s = 0;
    for (let i = 0; i < pair[0].length; i++) s += Math.abs(pair[0][i] - pair[1][i]);
    under.reduced = false;
    return +(s / pair[0].length).toFixed(3);
  };
  const fast = (() => {
    lens(60, -1.6, -0.05);
    under.update(0, cam);
    const at = (k) => {
      post.final.uniforms.uSpeed.value = k;
      post.final.uniforms.uTime.value = 3;
      post.render(scene, cam);
      return pixels();
    };
    const still = at(0), moving = at(FAST);
    post.final.uniforms.uSpeed.value = 0;
    const ring = (x, y) => Math.hypot((x / w - 0.5) * (w / h), y / h - 0.5) > 0.45;
    return meanDiff(still, moving, ring);
  })();
  if (fast > FAST_RING) throw new Error('at speed the underwater look left the edge of the frame: mean diff ' + fast);
  const stats = {
    spot: where, bootDiff, fastRing: fast, compiled, uploads, programs, crossingFrames: n, states,
    draws: wet.draws - plain.draws, triangles: wet.triangles - plain.triangles, bytes,
    updateMs: +updateMs.toFixed(3), medianMs: +times.sort((a, b) => a - b)[times.length >> 1].toFixed(3), skipMs: +skipMs.toFixed(3), perCallMs: perCall, cabin: cabin[cabin.length - 1], fogRestored: restored,
    wobble: lensDiff(false), still: lensDiff(true),
  };

  const label = (g, text, x, y) => {
    g.font = '600 13px system-ui';
    g.fillStyle = '#0008';
    g.fillRect(x + 6, y + 6, g.measureText(text).width + 12, 20);
    g.fillStyle = '#fff';
    g.fillText(text, x + 12, y + 21);
  };
  const out = renderer.domElement;
  const away = new THREE.PerspectiveCamera();
  away.position.set(0, 1e4, 0);
  const draw = (after, s, setup) => {
    night(!!s.night);
    setup();
    WATER.uWTime.value = 7;
    post.final.uniforms.uTime.value = 7;
    if (after) {
      under.seabed.uniforms.uLift.value = 0;
      under.update(0, cam);
    } else {
      fogAir();
      under.update(0, away);
      under.seabed.uniforms.uLift.value = 0.2;
      under.seabed.update(cam);
      for (const m of under.life.meshes) m.visible = false;
      if (cam.position.y < WL) Object.assign(scene.fog, { near: 0, far: 45 }).color.set('#0f4a5c');
    }
    post.render(scene, cam);
    const st = under.state;
    fogAir();
    return st;
  };
  const rows = shot === 'sheet' ? [...Object.keys(SHOTS), 'orbit'] : [shot];
  const sheet = Object.assign(document.createElement('canvas'), { width: 2 * w, height: rows.length * h, className: 'shot wide' });
  Object.assign(sheet.style, { width: sheet.width + 'px', height: sheet.height + 'px', display: 'block' });
  const g = sheet.getContext('2d');
  rows.forEach((r, j) => {
    if (r === 'orbit') {
      ORBIT.forEach((p, i) => {
        const st = draw(true, {}, () => orbit([60, -0.35], 3.4, p));
        g.drawImage(out, w / 4, 0, w / 2, h, (i * w) / 2, j * h, w / 2, h);
        label(g, 'orbit ' + p + ': ' + st, (i * w) / 2, j * h);
      });
      return;
    }
    for (const after of [false, true]) {
      const st = draw(after, SHOTS[r], () => place(SHOTS[r]));
      g.drawImage(out, after ? w : 0, j * h);
      label(g, r + (after ? ': ' + st : ': before'), after ? w : 0, j * h);
    }
  });
  stats.depth = +Math.max(0, WL - cam.position.y).toFixed(2);
  stage.classList.add('model');
  stage.append(sheet);
  renderer.dispose();
  renderer.forceContextLoss();
  await frames(2);
  return stats;
}
