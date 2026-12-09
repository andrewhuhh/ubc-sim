// The angler's body (player/avatar.js rodPose, activities/fishing/anglerpose.js): fish=pose&arg=<phase>[@shore|deck|boat].
// One scripted run walks up, takes the rod out, casts, waits, winds, takes a bite, fights a fish and a Fabled, reels in,
// puts the rod away and walks off. Your own avatar is driven from a stand-in Fishing state (tilts as fishing.js sets
// them) through selfAngler; the peer from the 'fishrod' messages that run would send, through peerLine and peerAngler.
// Each phase draws a strip: you above, the peer below, rod placed by Fishing.poseRod. Stats: the left hand's worst
// distance from the reel or butt, the right hand's from the rod's grip, rodPose's cost per call, programs compiled
// after the warm-up (0).
import * as THREE from 'three';

const DT = 1 / 60;
/** Phase windows in seconds of the run and the columns drawn from each. */
const PHASES = {
  equip: [0.5, 2.0], cast: [2.0, 4.2], hold: [3.5, 4.6], reel: [4.5, 5.4], fight: [5.6, 7.9], fabled: [7.9, 9.9], retrieve: [9.8, 10.8], stow: [10.8, 12.6],
};
const COLS = 8, CW = 210, CH = 260, LEFT = 64, TOP = 22;

/** The run: [from s, self state, extra]. */
const RUN = [
  [0, 'walk'], [1.0, 'idle'], [1.3, 'idle'], [2.1, 'charge'], [2.9, 'flight'], [3.5, 'wait'], [4.5, 'winding'], [5.3, 'bite'],
  [5.7, 'fight'], [7.9, 'fabled'], [9.9, 'retrieve'], [10.7, 'idle'], [11.2, 'off'], [11.5, 'walkoff'], [13, 'end'],
];
const segAt = (t) => { let i = 0; while (i < RUN.length - 1 && RUN[i + 1][0] <= t) i++; return [RUN[i][1], t - RUN[i][0], RUN[i + 1][0] - RUN[i][0]]; };

export async function anglerShot(arg = 'cast', frames, stage) {
  const [phase, env = 'shore'] = String(arg).split('@');
  if (!PHASES[phase]) throw new Error('fish=pose phases: ' + Object.keys(PHASES).join(', '));
  if (!['shore', 'deck', 'boat'].includes(env)) throw new Error('fish=pose places: shore, deck, boat');
  const [{ Avatar }, { DEFAULT_LOOK }, { warmUp }, { Fishing }, { rodGeometry, ROD_LEN }, { selfAngler, peerAngler, peerLine }, { WATER_LEVEL }] = await Promise.all([
    import('../src/player/avatar.js'), import('../src/player/look.js'), import('../src/core/perf.js'), import('../src/activities/fishing/fishing.js'), import('../src/activities/fishing/rodmodel.js'),
    import('../src/activities/fishing/anglerpose.js'), import('../src/world/terrain.js'),
  ]);
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(CW, CH, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#a9c3da');
  const sun = new THREE.DirectionalLight('#fff4e2', 1.7);
  sun.position.set(-30, 50, 20);
  scene.add(new THREE.HemisphereLight('#cfdcec', '#2c4a5c', 1.1), sun, sun.target);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(800, 800).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2f5f78', roughness: 0.35 }));
  sea.position.y = WATER_LEVEL;
  scene.add(sea);
  const rodMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const lineMat = new THREE.LineBasicMaterial({ color: '#e8ecef' });
  const fake = { local: new THREE.Object3D(), tmp: new THREE.Vector3() };
  let charters = null, P0 = null, D = null;
  if (env === 'deck') {
    const [C, DD] = await Promise.all([import('../src/world/charters.js'), import('../src/world/charterdata.js')]);
    D = DD;
    charters = new C.Charters({ scene, wake: null });
    P0 = D.charterPose(0, 1234.5);
    charters.update(1234500, P0);
  }
  const boatMat = new THREE.MeshStandardMaterial({ color: '#d9d4c7', roughness: 0.7 });
  const actors = [['Me', '#c8102e', {}], ['Peer', '#1f8a8a', { hair: 'long' }]].map(([name, topColor, look], k) => {
    const av = new Avatar({ ...DEFAULT_LOOK, name, topColor, ...look });
    av.setVisible(true);
    av.tag.visible = false;
    const base = new THREE.Vector3(k * 40, 0, 0), yaw = 0;
    if (env === 'deck') {
      const lz = -4.6 + k * 0.01;
      base.set(...charters.world(0, k ? -1.1 : 1.1, D.deckAt(lz), lz));
    } else if (env === 'boat') {
      base.y = WATER_LEVEL + 0.25;
      const hull = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 3.6), boatMat);
      hull.position.set(base.x, WATER_LEVEL + 0.05, base.z + 0.3);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.4), boatMat);
      seat.position.set(base.x, base.y + 0.43, base.z - 0.02);
      scene.add(hull, seat);
    } else {
      base.y = WATER_LEVEL + 1.2;
      const bank = new THREE.Mesh(new THREE.BoxGeometry(6, 2.4, 6), new THREE.MeshStandardMaterial({ color: '#7d6b4c', roughness: 0.95 }));
      bank.position.set(base.x, base.y - 1.2, base.z - 1.6);
      scene.add(bank);
    }
    const heading = env === 'deck' ? P0.a : yaw;
    av.root.rotation.set(0, heading, 0);
    av.root.position.copy(base);
    scene.add(av.root);
    const rod = new THREE.Mesh(rodGeometry(), rodMat);
    rod.matrixAutoUpdate = false;
    rod.visible = false;
    const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(lg, lineMat);
    line.frustumCulled = false;
    scene.add(rod, line);
    return { av, base, heading, rod, line, k };
  });
  const [me, peer] = actors;
  const cam = new THREE.PerspectiveCamera(50, CW / CH, 0.05, 2000);
  const view = (a) => {
    const R = a.av.root, sit = env === 'boat' ? -0.4 : 0;
    cam.position.copy(R.localToWorld(new THREE.Vector3(-2.7, 1.55 + sit, 1.3)));
    cam.lookAt(R.localToWorld(new THREE.Vector3(0, 1.1 + sit, 0.45)));
  };

  // Your own line, as fishing.js steps it.
  const f = { equipped: false, stowed: false, state: 'off', tilt: 0.9, t: 0, winding: false, mg: null, snagged: null };
  // The peer's entry and the messages that run sends them.
  const e = { b: null, fb: null, fight: null, snag: false, bite: false, seed: 1 };
  const send = (m) => {
    const b = m.b ? new THREE.Vector3(...m.b) : null, fb = b && m.fb ? { tension: m.fb[3], pull: m.fb[2], phase: m.fb[1] } : null;
    peerLine(e, b, fb, false);
    Object.assign(e, { b, fb, snag: m.s === 1, bite: m.k === 1, fight: Number.isFinite(m.g) ? m.g : null });
  };
  let land = 12, lastSend = -1, lastSeg = '', time = 0;
  const msg = (seg, u, hold, ten, pull) => {
    if (seg === 'off' || seg === 'walk' || seg === 'walkoff' || seg === 'end') return { on: 0 };
    const wet = ['wait', 'winding', 'bite', 'fight', 'fabled'].includes(seg);
    return { on: 1, b: wet ? [0, 0, land] : null, ...(seg === 'bite' ? { k: 1 } : {}), ...(seg === 'fight' ? { g: 0.7 } : {}), ...(seg === 'fabled' ? { fb: ['x', 2, pull, ten, 0, 120] } : {}) };
  };
  const tiltOf = (seg, u, hold, m) => {
    switch (seg) {
      case 'charge': return [0.9 - 1.35 * Math.min(1, u / 0.35), 14];
      case 'flight': return [u < 0.15 ? 1.5 : 1.1, 20];
      case 'wait': return [1.1 + Math.sin(time * 0.8) * 0.03, 8];
      case 'winding': return [0.95, 12];
      case 'bite': return [1.2 + Math.sin(time * 30) * 0.04 * 0.5, 8];
      case 'fight': return [0.7 - (hold ? 0.2 : 0) + Math.sin(time * 23) * 0.03 * (0.3 + m.d), 12];
      case 'fabled': return [0.42 - (hold ? 0.18 : 0) + Math.sin(time * 31) * 0.05 * (0.4 + m.tension), 12];
      case 'retrieve': return [0.8, 8];
      default: return [0.9, 8];
    }
  };
  const [p0, p1] = PHASES[phase], picks = Array.from({ length: COLS }, (_, i) => p0 + ((p1 - p0) * i) / (COLS - 1));
  const sheet = Object.assign(document.createElement('canvas'), { width: LEFT + COLS * CW, height: TOP + 2 * CH, className: 'shot' });
  Object.assign(sheet.style, { width: sheet.width + 'px', height: sheet.height + 'px' });
  const g = sheet.getContext('2d');
  g.fillStyle = '#10161f';
  g.fillRect(0, 0, sheet.width, sheet.height);
  g.font = '12px monospace';
  g.fillStyle = '#d8e0ea';
  g.fillText('you', 8, TOP + CH / 2);
  g.fillText('peer', 8, TOP + CH + CH / 2);
  scene.updateMatrixWorld(true);
  await warmUp(renderer, scene, cam, { shadows: false });
  view(me);
  renderer.render(scene, cam);
  const warmed = renderer.info.programs.length;
  const stats = { phase, env, leftErr: 0, gripErr: 0, frames: 0 };
  const left = new THREE.Vector3(), want = new THREE.Vector3(), hand = new THREE.Vector3();
  let col = 0, costN = 0, costMs = 0;
  for (let t = 0; t <= p1 + 1e-6; t += DT) {
    time = t;
    const [seg, u, len] = segAt(t);
    const hold = (seg === 'fight' || seg === 'fabled') && Math.floor(u / 0.5) % 2 === 0;
    const ten = seg === 'fabled' ? Math.min(0.95, 0.3 + 0.6 * (u / len)) : 0.25 + 0.7 * (u / Math.max(len, 1e-3));
    const pull = Math.sin(u * 1.4);
    f.equipped = !['walk', 'off', 'walkoff', 'end'].includes(seg) && !(seg === 'idle' && t < 1.3);
    f.state = { walk: 'off', walkoff: 'off', end: 'off', winding: 'wait', fight: 'reel', fabled: 'reel' }[seg] ?? seg;
    f.winding = seg === 'winding';
    f.mg = seg === 'fight' ? { tension: ten, d: 0.5, fab: false } : seg === 'fabled' ? { tension: ten, pull, fab: true, rod: pull } : null;
    const [tt, rate] = tiltOf(seg, u, hold, f.mg);
    f.tilt += (tt - f.tilt) * (1 - Math.exp(-rate * DT));
    if (seg === 'winding') land -= 1.6 * DT;
    const roll = f.mg?.fab ? -pull * 0.45 - Math.max(0, Math.sin(time * 17)) * 0.1 * pull : f.mg ? Math.sin(time * 9) * 0.06 * (0.4 + f.mg.d) : seg === 'winding' ? Math.sin(time * 14) * 0.05 : 0;
    selfAngler(f, me.av.angler, { fp: false, roll, held: hold });
    if (seg !== lastSeg || ((seg === 'winding' || seg === 'fabled') && t - lastSend >= 0.25)) {
      if (seg !== 'flight' && seg !== 'charge' && !(seg === 'idle' && t >= 1.3 && lastSeg === 'idle')) send(msg(seg, u, hold, ten, pull));
      lastSend = t;
    }
    lastSeg = seg;
    const walking = seg === 'walk' || seg === 'walkoff', speed = walking ? 1.4 : 0;
    for (const a of actors) {
      if (a.k) {
        const on = !['walk', 'off', 'walkoff', 'end'].includes(seg) && !(seg === 'idle' && t < 1.0);
        peerAngler(e, DT, time, a.av.angler, { show: on, tilt: e.fb || e.fight !== null ? 0.45 : e.snag ? 1.35 : e.bite ? 1.2 + Math.sin(time * 30) * 0.04 : e.b ? 1.1 : 0.9, roll: e.fb ? -Math.max(0, Math.sin(time * 17)) * 0.1 * e.fb.pull : e.fight !== null ? -Math.max(0, Math.sin(time * 13)) * 0.1 * (0.4 + e.fight) : 0 });
      }
      const t0 = performance.now();
      a.av.animate(DT, env === 'boat' ? 'sit' : walking ? 'walk' : 'idle', env === 'boat' ? 0 : speed, { vel: new THREE.Vector3(0, 0, speed), vy: 0 });
      costMs += performance.now() - t0;
      costN++;
      a.rod.visible = a.av.angler.on;
      if (a.rod.visible) {
        const tip = Fishing.prototype.poseRod.call(fake, a.rod, a.av, a.av.angler.tilt, a.av.angler.roll);
        const R = a.av.root, out = R.localToWorld(new THREE.Vector3(0, 0, 7));
        out.y = WATER_LEVEL;
        a.line.geometry.setFromPoints([tip, a.av.angler.on && (a.k ? e.b : ['wait', 'bite', 'reel'].includes(f.state)) ? out : tip.clone().setY(tip.y - 0.55)]);
        a.line.visible = true;
        if (a.av.rodW > 0.98) {
          a.av.hands[1].localToWorld(left.set(0, -0.055, 0.01));
          a.av.hand.getWorldPosition(hand);
          want.setFromMatrixPosition(a.rod.matrixWorld);
          stats.gripErr = Math.max(stats.gripErr, hand.distanceTo(want));
          const I = a.av.rodIn, cast = Math.max(I.wind, I.fling);
          const reel = new THREE.Vector3(0.05, 0.06 + 0.045 * Math.cos(a.av.reelA), 0.075 + 0.045 * Math.sin(a.av.reelA)).lerp(new THREE.Vector3(0, -0.3, 0), cast).applyMatrix4(a.rod.matrixWorld);
          stats.leftErr = Math.max(stats.leftErr, left.distanceTo(reel));
        }
      } else a.line.visible = false;
    }
    if (col < COLS && t >= picks[col] - DT / 2) {
      for (const a of actors) {
        view(a);
        renderer.render(scene, cam);
        g.drawImage(renderer.domElement, LEFT + col * CW, TOP + a.k * CH);
      }
      g.fillStyle = '#d8e0ea';
      g.fillText(seg + ' ' + t.toFixed(2) + 's', LEFT + col * CW + 6, 15);
      col++;
      stats.frames++;
    }
  }
  stats.compiled = renderer.info.programs.length - warmed;
  stats.animateMs = +(costMs / costN).toFixed(4);
  stats.leftErr = +stats.leftErr.toFixed(3);
  stats.gripErr = +stats.gripErr.toFixed(4);
  // rodPose alone, against animate without a rod.
  const bench = actors[0].av, n = 4000;
  bench.angler.on = true;
  for (let i = 0; i < 200; i++) bench.animate(DT, 'idle', 0, { vy: 0 });
  let a0 = performance.now();
  for (let i = 0; i < n; i++) bench.animate(DT, 'idle', 0, { vy: 0 });
  const withRod = (performance.now() - a0) / n;
  bench.angler.on = false;
  for (let i = 0; i < 400; i++) bench.animate(DT, 'idle', 0, { vy: 0 });
  a0 = performance.now();
  for (let i = 0; i < n; i++) bench.animate(DT, 'idle', 0, { vy: 0 });
  const without = (performance.now() - a0) / n;
  Object.assign(stats, { animateRodMs: +withRod.toFixed(4), animateBareMs: +without.toFixed(4), rodPoseMs: +(withRod - without).toFixed(4) });
  if (stats.compiled) throw new Error('the angler poses compiled ' + stats.compiled + ' programs after the warm-up');
  stage.append(sheet);
  await frames(2);
  return stats;
}
