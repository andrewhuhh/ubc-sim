// The ships offshore (world/ships.js, world/shipdata.js): ship=<id|all>[@side|deck|ladder]. Builds the real Ships on a
// stand-in sea after a warm-up with the paint material the game shares (as the charters' and craft captures do) and
// poses them at a fixed server time. `side` frames ship <id> broadside (`all`: every ship in a row, each posed alone);
// `deck` puts you on its deck and a remote walker placed from a ship-deck movement state through player/aboard.js;
// `ladder` a walker halfway down the accommodation ladder and one on its landing (on a tug: one on the barge). Fails if
// a ship or a walker compiles a program after the warm-up. stats: each ship's triangles and draw calls, every walker's
// feet above the floor under them, and programs compiled. Nothing loads the world.
import * as THREE from 'three';

export async function shipShot(arg, SIZE, stage, frames) {
  const [which = 'english-bay', view = 'side'] = (arg || '').split('@');
  const [{ Ships }, { Aboard }, D, C, { Avatar }, { DEFAULT_LOOK }, { WATER_LEVEL }, { paintMaterial }] = await Promise.all([
    import('../src/world/ships.js'), import('../src/player/aboard.js'), import('../src/world/shipdata.js'), import('../src/world/charterdata.js'),
    import('../src/player/avatar.js'), import('../src/player/look.js'), import('../src/world/terrain.js'), import('../src/render/paint.js'),
  ]);
  if (!['side', 'deck', 'ladder'].includes(view)) throw new Error('ship=<id|all>@<side|deck|ladder>');
  const index = which === 'all' ? 0 : D.SHIPS.findIndex((S) => S.id === which);
  if (index < 0) throw new Error('ship ids: all, ' + D.SHIPS.map((S) => S.id).join(', '));
  const w = Math.min(1600, SIZE), h = Math.round((w * 10) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot' });
  out.style.width = w + 'px';
  out.style.height = h + 'px';
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#a9c3da');
  const sun = new THREE.DirectionalLight('#fff4e2', 1.7);
  sun.position.set(-60, 90, 40);
  scene.add(new THREE.HemisphereLight('#cfdcec', '#2c4a5c', 1.1), sun, sun.target);
  const cam = new THREE.PerspectiveCamera(40, w / h, 0.1, 6000);

  const warm = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true, side: THREE.DoubleSide })));
  warm.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(warm.geometry.attributes.position.count * 3).fill(1), 3));
  const looks = [{ name: 'Me', topColor: '#c8102e' }, { name: 'Mina', topColor: '#1f8a8a', hair: 'long' }];
  const avs = looks.map((L) => {
    const a = new Avatar({ ...DEFAULT_LOOK, ...L });
    a.setVisible(true);
    a.tag.visible = false;
    return a;
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2f5f78', roughness: 0.35, transparent: true, opacity: 0.9 }));
  sea.position.y = WATER_LEVEL;
  const pts = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)), new THREE.PointsMaterial({ color: '#ffe3a8', size: 3, sizeAttenuation: false }));
  scene.add(warm, sea, pts, ...avs.map((a) => a.root));
  renderer.compile(scene, cam);
  renderer.render(scene, cam);
  const before = renderer.info.programs.length;
  for (const a of avs) a.root.visible = false;
  warm.visible = pts.visible = false;

  const ms = 4321000, ships = new Ships({ scene });
  ships.update(ms, D.shipPose(index, ms / 1000));
  const P0 = ships.poses[index], S = D.SHIPS[index], K = D.KINDS[S.kind], sec = K.sections[0];
  const at = (lx, ly, lz) => new THREE.Vector3(...ships.world(index, lx, ly, lz));
  sea.position.x = P0.x;
  sea.position.z = P0.z;
  sun.target.position.set(P0.x, 0, P0.z);
  const stats = { ship: S.id, kind: S.kind };
  const feet = (a) => +(a.root.position.y - ships.groundAt(a.root.position.x, a.root.position.z, a.root.position.y + 0.1, -100)).toFixed(3);
  const put = (a, lx, ly, lz, turn, act = 'idle') => {
    const [x, y, z] = ships.world(index, lx, ly, lz);
    a.root.visible = true;
    a.root.position.set(x, y, z);
    a.root.rotation.set(0, P0.a + turn, 0);
    for (let i = 0; i < 20; i++) a.animate(1 / 60, act, act === 'walk' ? 1.4 : 0, { vel: new THREE.Vector3(), vy: 0 });
    return a;
  };
  const [lo, hi] = D.extent(K), len = hi - lo;
  if (which === 'all') {
    ships.meshes.forEach((m, i) => {
      const L = D.extent(D.KINDS[D.SHIPS[i].kind]), x = (i - 2.5) * 70;
      m.position.set(x, WATER_LEVEL, -(L[0] + L[1]) / 2);
      m.rotation.set(0, 0, 0);
      m.updateMatrix();
      m.visible = true;
    });
    sea.position.set(0, WATER_LEVEL, 0);
    cam.position.set(330, 140, 260);
    cam.lookAt(0, 0, -10);
  } else if (view === 'side') {
    const mid = at(0, 0, (lo + hi) / 2), side = at(-1, 0, (lo + hi) / 2).sub(mid).normalize();
    cam.position.copy(mid).addScaledVector(side, len * 1.05).add(new THREE.Vector3(0, len * 0.28, 0)).add(at(0, 0, hi).sub(mid).multiplyScalar(0.35));
    cam.lookAt(mid.x, WATER_LEVEL + sec.deck * 0.6, mid.z);
  } else if (view === 'deck') {
    const deckZ = S.kind === 'tow' ? K.sections[1].z + 2 : 32, s2 = S.kind === 'tow' ? K.sections[1] : sec, hw = D.halfWidth(s2, deckZ);
    put(avs[0], -(hw - K.inset - 0.5), D.deckAt(s2, deckZ), deckZ, 0, 'walk');
    const peer = { state: { heading: 0, drive: [index, D.SHIP, D.deckAt(s2, deckZ - 3), hw - K.inset - 0.5, deckZ - 3, C.YAW + Math.atan2(Math.sin(P0.a), Math.cos(P0.a)) + Math.PI] } };
    const aboard = new Aboard({ charters: { at: () => null, poses: [] }, ships, player: { pos: avs[0].root.position.clone(), vel: new THREE.Vector3() } });
    aboard.update();
    const o = aboard.place(peer, { x: 0, y: 0, z: 0, heading: 0 });
    avs[1].root.visible = true;
    avs[1].root.position.set(o.x, o.y, o.z);
    avs[1].root.rotation.set(0, o.heading, 0);
    for (let i = 0; i < 20; i++) avs[1].animate(1 / 60, 'idle', 0, { vel: new THREE.Vector3(), vy: 0 });
    Object.assign(stats, { onDeck: aboard.on?.mark === D.SHIP, meFeet: feet(avs[0]), peerFeet: feet(avs[1]) });
    cam.position.copy(at(-(hw + 9), D.deckAt(s2, deckZ) + 12, deckZ + 16));
    cam.lookAt(at(0, D.deckAt(s2, deckZ), deckZ - 1.5));
  } else {
    if (S.kind === 'tow') {
      const b = K.sections[1];
      put(avs[0], 1.2, D.deckAt(b, b.z + 2), b.z + 2, 0, 'idle');
      put(avs[1], -0.8, D.deckAt(sec, -6), -6, Math.PI, 'idle');
      Object.assign(stats, { bargeFeet: feet(avs[0]), tugFeet: feet(avs[1]) });
      cam.position.copy(at(-22, 11, -78));
      cam.lookAt(at(0, 1.2, -44));
    } else {
      const W = K.way, mz = (W.foot + W.top) / 2, mw = D.wayAt(K, mz), fw = D.wayAt(K, W.foot + 1);
      put(avs[0], W.s * (mw.x0 + mw.x1) / 2, mw.y, mz, Math.PI, 'walk');
      put(avs[1], W.s * (fw.x0 + fw.x1) / 2, fw.y, W.foot + 1, 0, 'idle');
      Object.assign(stats, { rampFeet: feet(avs[0]), landingFeet: feet(avs[1]) });
      cam.position.copy(at(W.s * (mw.x1 + 26), 12, mz + 18));
      cam.lookAt(at(W.s * mw.x0, 4, mz));
    }
  }
  renderer.info.reset();
  renderer.render(scene, cam);
  stats.compiled = renderer.info.programs.length - before;
  stats.draws = renderer.info.render.calls;
  stats.triangles = ships.meshes.map((m) => m.geometry.attributes.position.count / 3);
  if (stats.compiled) throw new Error('the ships compiled ' + stats.compiled + ' programs after the warm-up');
  stage.append(out);
  await frames(2);
  return stats;
}
