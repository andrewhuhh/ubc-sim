// A deep-sea frenzy's bird pile (activities/fishing/birdpile.js) on the real ocean material: fish=birds&arg=<view>[@dusk|@night].
// `near`: from a boat 70 m off; `far`: 600 m off, 3 m above the water, through the game's 70° lens, beside the middle
// of that frame blown up 4x (pixels kept); `both`: the boat view beside one from 14 m over the pile; `close`: two gulls
// and a shearwater from 3 m; `buildin` and `fadeout`: five frames from 48 m off as a frenzy starts (+3 to +60 s) or ends
// (-90 s to just after). `@dusk` and `@night` light the scene with render/sky.js's sun, hemisphere, fog and exposure at 19:30
// and 23:00 (clear, midsummer). The pile's materials are warmed first (fishing.materials carries them), then 3 s of updates
// and every shot must compile nothing. Stats: `compiled` (0), the instances drawn, the draw calls and triangles the
// piles add, and `updateMs` (mean, p99 and max of BirdPiles.update over 600 frames with both pools full: two piles within reach of the player).
import * as THREE from 'three';

const DT = 1 / 60, VIEWS = ['near', 'far', 'both', 'close', 'buildin', 'fadeout'];

/** The light render/sky.js gives at `hour` (clear, midsummer), read off a throwaway Sky. */
async function skyAt(hour) {
  const [{ Sky }, { PAINT }] = await Promise.all([import('../src/render/sky.js'), import('../src/render/paint.js')]);
  const r = new THREE.WebGLRenderer({ canvas: Object.assign(document.createElement('canvas'), { width: 64, height: 64 }) });
  r.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), sky = new Sky(scene), cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 7000), focus = new THREE.Vector3(-70, 0, 0);
  cam.position.set(-70, 3, 8);
  cam.lookAt(0, 9, 0);
  for (let i = 0; i < 3; i++) sky.update(DT, cam, focus, r, { hour, day: 12 + hour / 24, weather: { clear: 1 }, shadows: false, storm: false });
  const out = {
    sun: sky.light.color.clone(), sunI: sky.light.intensity, sunDir: sky.light.position.clone().sub(focus).normalize(), hemiSky: sky.hemi.color.clone(), hemiGround: sky.hemi.groundColor.clone(),
    hemiI: sky.hemi.intensity, fog: scene.fog.color.clone(), fogNear: scene.fog.near, fogFar: scene.fog.far, top: sky.uniforms.top.value.clone(), exposure: r.toneMappingExposure,
  };
  PAINT.uSkyTint.value.copy(sky.uniforms.horizon.value);
  r.dispose();
  return out;
}

export async function birdShot(arg = 'near', frames, stage, size = 512) {
  const [view, light = 'day'] = arg.split('@');
  if (!VIEWS.includes(view) || !['day', 'dusk', 'night'].includes(light)) throw new Error('fish=birds views: ' + VIEWS.join(', ') + ', each with @dusk or @night');
  const [{ BirdPiles }, { DEEP_FRENZY }, { oceanMaterial, updateWater }, { warmUp }, { WATER_LEVEL }] = await Promise.all([
    import('../src/activities/fishing/birdpile.js'), import('../src/activities/fishing/deepfrenzy.js'), import('../src/render/water.js'), import('../src/core/perf.js'), import('../src/world/terrain.js'),
  ]);
  const strip = view === 'buildin' || view === 'fadeout', cols = strip ? 5 : view === 'close' ? 3 : view === 'near' ? 1 : 2;
  const w = size, h = Math.round((size * 9) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w * cols, height: h, className: 'shot wide' });
  Object.assign(out.style, { width: w * cols + 'px', height: h + 'px' });
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const horizon = new THREE.Color('#cfe2f2'), scene = new THREE.Scene();
  scene.background = horizon;
  scene.fog = new THREE.Fog(horizon, 220, 1900);
  const sun = new THREE.DirectionalLight('#fff4e2', 2.2), hemi = new THREE.HemisphereLight('#d6e4f0', '#2c4a5c', 1.1);
  sun.position.set(-300, 500, 200);
  scene.add(hemi, sun);
  if (light !== 'day') {
    const L = await skyAt(light === 'dusk' ? 19.5 : 23);
    horizon.copy(L.fog);
    scene.fog.color.copy(L.fog);
    Object.assign(scene.fog, { near: L.fogNear, far: L.fogFar });
    sun.color.copy(L.sun);
    sun.intensity = L.sunI;
    sun.position.copy(L.sunDir).multiplyScalar(500);
    hemi.color.copy(L.hemiSky);
    hemi.groundColor.copy(L.hemiGround);
    hemi.intensity = L.hemiI;
    renderer.toneMappingExposure = L.exposure;
    const geo = new THREE.SphereGeometry(20000, 32, 16), pos = geo.attributes.position, col = [];
    for (let i = 0; i < pos.count; i++) {
      const c = horizon.clone().lerp(L.top, Math.sqrt(Math.max(0, pos.getY(i) / 20000)));
      col.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    dome.renderOrder = -1;
    dome.frustumCulled = false;
    scene.add(dome);
  }
  const shore = new THREE.DataTexture(new Uint8Array(4).fill(255), 2, 2, THREE.RedFormat), ocean = oceanMaterial(), compile = ocean.onBeforeCompile;
  shore.needsUpdate = true;
  ocean.onBeforeCompile = (sh, r) => {
    compile(sh, r);
    sh.uniforms.uShoreTex = { value: shore };
    sh.uniforms.uShoreBox = { value: new THREE.Vector4(-1e5, -1e5, 1e-6, 1e-6) };
  };
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000, 40, 40).rotateX(-Math.PI / 2).translate(0, WATER_LEVEL, 0), ocean));
  let clock = 0;
  const A = { id: 'a', x: 0, z: 0, r: DEEP_FRENZY.r, start: -600e3, end: 600e3 }, B = { id: 'b', x: 120, z: -60, r: DEEP_FRENZY.r, start: -600e3, end: 600e3 };
  const player = { pos: new THREE.Vector3(-70, 0, 0) };
  let live = [A];
  const piles = new BirdPiles({ scene, player, now: () => clock, live: (t) => live.filter((f) => t >= f.start && t < f.end) });
  const cam = new THREE.PerspectiveCamera(70, w / h, 0.1, 25000);
  const look = (from, at) => {
    cam.position.set(...from);
    cam.lookAt(...at);
  };
  look([-70, WATER_LEVEL + 3, 8], [0, WATER_LEVEL + 9, 0]);
  piles.update(DT);
  scene.updateMatrixWorld(true);
  await warmUp(renderer, scene, cam, { shadows: false, materials: piles.materials });
  renderer.render(scene, cam);
  const warmed = renderer.info.programs.length;
  let t = 0;
  const run = (n) => {
    for (let i = 0; i < n; i++) {
      t += DT;
      clock += DT * 1000;
      updateWater(DT, t, 'clear');
      piles.update(DT);
    }
  };
  const check = (when) => {
    renderer.render(scene, cam);
    const compiled = renderer.info.programs.length - warmed;
    if (compiled) throw new Error('the bird pile compiled ' + compiled + ' programs the warm-up missed' + when);
  };
  run(180);
  check('');

  const shown = piles.meshes.map((m) => m.visible);
  piles.meshes.forEach((m) => (m.visible = false));
  renderer.render(scene, cam);
  const base = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
  piles.meshes.forEach((m, i) => (m.visible = shown[i]));
  renderer.render(scene, cam);
  const adds = { calls: renderer.info.render.calls - base.calls, triangles: renderer.info.render.triangles - base.tris };

  live = [A, B];
  piles.poll = 0;
  run(120);
  const times = [];
  for (let i = 0; i < 600; i++) {
    const t0 = performance.now();
    piles.update(DT);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const updateMs = { mean: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(4), p99: +times[Math.floor(times.length * 0.99)].toFixed(4), max: +times.at(-1).toFixed(4) };
  const drawn = { birds: piles.body.count, rings: piles.rings.count, bait: piles.bait.count, sea: piles.sea.count };
  live = [A];
  piles.poll = 0;
  run(90);

  const g = out.getContext('2d');
  const shoot = (x, label) => {
    renderer.render(scene, cam);
    g.drawImage(renderer.domElement, x, 0);
    if (!label) return;
    g.font = '600 ' + Math.round(h / 12) + 'px system-ui, sans-serif';
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(x + 8, 8, g.measureText(label).width + 16, h / 12 + 12);
    g.fillStyle = '#fff';
    g.fillText(label, x + 16, 10 + h / 12);
  };
  const runTo = (ms) => {
    while (clock < ms) run(1);
  };
  if (view === 'far') {
    player.pos.set(-600, 0, 0);
    run(30);
    look([-600, WATER_LEVEL + 3, 0], [0, WATER_LEVEL + 12, 0]);
    shoot(0);
    g.imageSmoothingEnabled = false;
    g.drawImage(out, w / 2 - w / 8, h / 2 - h / 8, w / 4, h / 4, w, 0, w, h);
  } else if (view === 'buildin') {
    look([-48, WATER_LEVEL + 10, 14], [0, WATER_LEVEL + 4, 0]);
    live = [];
    piles.poll = 0;
    run(70);
    Object.assign(A, { start: clock + 500, end: clock + 500 + 20 * 60e3 });
    live = [A];
    for (const [i, s] of [3, 15, 30, 45, 60].entries()) {
      runTo(A.start + s * 1000);
      shoot(i * w, '+' + s + ' s');
    }
  } else if (view === 'fadeout') {
    look([-48, WATER_LEVEL + 10, 14], [0, WATER_LEVEL + 4, 0]);
    A.end = clock + 100e3;
    for (const [i, s] of [-90, -60, -30, -10, 0].entries()) {
      runTo(A.end + s * 1000);
      if (!s) run(70);
      shoot(i * w, s ? s + ' s' : 'end (+1 s)');
    }
  } else if (view === 'close') {
    const birds = piles.piles.find((p) => p.f).birds, ok = (b) => b.state === 'orbit' && b.py > WATER_LEVEL + 1.2;
    let last = null;
    for (const [i, gull] of [true, true, false].entries()) {
      run(23 + i * 17);
      let b;
      for (let k = 0; k < 600 && !(b = birds.find((c) => c.gull === gull && c !== last && ok(c))); k++) run(1);
      last = b;
      const d = Math.hypot(b.px, b.pz) || 1;
      look([b.px + (b.px / d) * 3.2 - 1, b.py + 0.8, b.pz + (b.pz / d) * 3.2 + 1], [b.px, b.py, b.pz]);
      shoot(i * w, gull ? 'gull' : 'shearwater');
    }
  } else {
    shoot(0);
    if (view === 'both') {
      run(20);
      look([-30, WATER_LEVEL + 14, 30], [0, WATER_LEVEL, 0]);
      shoot(w);
    }
  }
  check(' (after the shots)');
  stage.classList.add('model');
  stage.append(out);
  await frames(2);
  return { compiled: 0, drawn, adds, updateMs };
}
