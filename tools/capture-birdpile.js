// A deep-sea frenzy's bird pile (activities/fishing/birdpile.js) on the real ocean material: fish=birds&arg=<near|far|both>.
// `near`: from a boat 70 m off; `far`: 600 m off, 3 m above the water, through the game's 70° lens, beside the middle
// of that frame blown up 4x (pixels kept); `both`: the boat view beside one from 14 m over the pile. The pile's materials are warmed first (fishing.materials carries them), then 3 s of
// updates must compile nothing. Stats: `compiled` (0), the instances drawn, and `updateMs` (mean, p99 and max of
// BirdPiles.update over 600 frames with both pools full: two piles within reach of the player).
import * as THREE from 'three';

const DT = 1 / 60;

export async function birdShot(arg = 'near', frames, stage, size = 512) {
  if (!['near', 'far', 'both'].includes(arg)) throw new Error('fish=birds views: near, far, both');
  const [{ BirdPiles }, { DEEP_FRENZY }, { oceanMaterial, updateWater }, { warmUp }, { WATER_LEVEL }] = await Promise.all([
    import('../src/activities/fishing/birdpile.js'), import('../src/activities/fishing/deepfrenzy.js'), import('../src/render/water.js'), import('../src/core/perf.js'), import('../src/world/terrain.js'),
  ]);
  const w = size, h = Math.round((size * 9) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: arg === 'near' ? w : w * 2, height: h, className: 'shot wide' });
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const horizon = new THREE.Color('#cfe2f2'), scene = new THREE.Scene();
  scene.background = horizon;
  scene.fog = new THREE.Fog(horizon, 220, 1900);
  const sun = new THREE.DirectionalLight('#fff4e2', 2.2);
  sun.position.set(-300, 500, 200);
  scene.add(new THREE.HemisphereLight('#d6e4f0', '#2c4a5c', 1.1), sun);
  const shore = new THREE.DataTexture(new Uint8Array(4).fill(255), 2, 2, THREE.RedFormat), ocean = oceanMaterial(), compile = ocean.onBeforeCompile;
  shore.needsUpdate = true;
  ocean.onBeforeCompile = (sh, r) => {
    compile(sh, r);
    sh.uniforms.uShoreTex = { value: shore };
    sh.uniforms.uShoreBox = { value: new THREE.Vector4(-1e5, -1e5, 1e-6, 1e-6) };
  };
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000, 40, 40).rotateX(-Math.PI / 2).translate(0, WATER_LEVEL, 0), ocean));
  const A = { id: 'a', x: 0, z: 0, r: DEEP_FRENZY.r }, B = { id: 'b', x: 120, z: -60, r: DEEP_FRENZY.r };
  const player = { pos: new THREE.Vector3(-70, 0, 0) };
  let live = [A];
  const piles = new BirdPiles({ scene, player, now: () => 0, live: () => live });
  const cam = new THREE.PerspectiveCamera(70, w / h, 0.1, 4000);
  const look = (from, at) => { cam.position.set(...from); cam.lookAt(...at); };
  look([-70, WATER_LEVEL + 3, 8], [0, WATER_LEVEL + 9, 0]);
  piles.update(DT);
  scene.updateMatrixWorld(true);
  await warmUp(renderer, scene, cam, { shadows: false, materials: piles.materials });
  renderer.render(scene, cam);
  const warmed = renderer.info.programs.length;
  let t = 0;
  const run = (n) => { for (let i = 0; i < n; i++) { t += DT; updateWater(DT, t, 'clear'); piles.update(DT); } };
  run(180);
  renderer.render(scene, cam);
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('the bird pile compiled ' + compiled + ' programs the warm-up missed');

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
  const drawn = { birds: piles.body.count, rings: piles.rings.count, bait: piles.bait.count };
  live = [A];
  piles.poll = 0;
  run(90);

  const g = out.getContext('2d');
  const shoot = (x) => { renderer.render(scene, cam); g.drawImage(renderer.domElement, x, 0); };
  if (arg === 'far') {
    player.pos.set(-600, 0, 0);
    run(30);
    look([-600, WATER_LEVEL + 3, 0], [0, WATER_LEVEL + 12, 0]);
    shoot(0);
    g.imageSmoothingEnabled = false;
    g.drawImage(out, w / 2 - w / 8, h / 2 - h / 8, w / 4, h / 4, w, 0, w, h);
  } else {
    shoot(0);
    if (arg === 'both') {
      run(20);
      look([-30, WATER_LEVEL + 14, 30], [0, WATER_LEVEL, 0]);
      shoot(w);
    }
  }
  stage.classList.add('model');
  stage.append(out);
  await frames(2);
  return { compiled, drawn, updateMs };
}
