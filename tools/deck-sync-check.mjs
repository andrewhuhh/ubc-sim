import './browserish.mjs';
import assert from 'node:assert/strict';

const THREE = await import('three');
const { FixedStep, Track } = await import('../src/core/fixedstep.js');
const { Aboard } = await import('../src/player/aboard.js');
const { STATION, Helm } = await import('../src/player/helm.js');
const { Charters } = await import('../src/world/charters.js');
const { DECK, YAW, HELMED, HELM, deckAt } = await import('../src/world/charterdata.js');
const { sample } = await import('../src/net/net.js');

function run(hz, pilot, turn) {
  const ch = new Charters({ scene: new THREE.Scene() }), clock = new FixedStep();
  const root = new THREE.Object3D(), P = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: 0 };
  const aboard = new Aboard({ charters: ch, player: P });
  const helm = new Helm({ player: P, avatar: { root, queue() {} }, charters: ch });
  helm.s = { i: 0 };
  const body = new Track(v => {
    root.position.toArray(v);
    root.quaternion.toArray(v, 3);
  }, v => {
    root.position.fromArray(v);
    root.quaternion.fromArray(v, 3);
  }, { quat: 3 });
  const view = new Track(v => {
    P.pos.toArray(v);
    v[3] = P.heading;
  }, v => {
    P.pos.fromArray(v);
    P.heading = v[3];
  }, { angles: [3] });
  const spot = pilot ? [0, STATION.ly, STATION.lz] : [-1, deckAt(-4), -4];
  const peer = {}, track = { buf: [], off: 0 };
  const v = HELM.top, a0 = 3, start = 100000;
  function hull(t) {
    const a = a0 + turn * t;
    const x = turn ? v * (Math.cos(a0) - Math.cos(a)) / turn : v * t * Math.sin(a);
    const z = turn ? v * (Math.sin(a) - Math.sin(a0)) / turn : v * t * Math.cos(a);
    return [0, HELMED, x, z, a, v * Math.sin(a), v * Math.cos(a), turn, start + t * 1000, 7];
  }
  const jitter = [15, 55, 70, 12, 41, 28];
  let packet = 0, record = 0, local = 0, remote = 0, yaw = 0, camera = 0;
  for (let frame = 0; frame <= 2 * hz; frame++) {
    const t = frame / hz, ms = start + 1000 * t;
    body.restore();
    if (pilot) {
      const [, , x, z, a] = hull(t);
      ch.local = { i: 0, x, z, a };
    } else {
      while (!record || record * 100 + jitter[record % jitter.length] <= ms - start) ch.apply(hull(record++ / 10), ms);
    }
    ch.update(ms);
    if (!frame) {
      P.pos.set(...ch.world(0, ...spot));
      P.heading = ch.poses[0].a;
    }
    aboard.carry(body, view);
    const n = clock.advance(1 / hz);
    for (let i = 0; i < n; i++) {
      body.begin();
      view.begin();
      if (pilot) helm.hold(1, 0, false);
      else {
        root.position.copy(P.pos);
        root.rotation.set(0, P.heading, 0);
      }
      body.end();
      view.end();
    }
    aboard.update();
    body.show(clock.alpha);
    while (!packet || packet * 1000 / 12 + jitter[packet % jitter.length] <= ms - start) {
      const [, , x, z, a] = hull(packet / 12), heading = Math.atan2(Math.sin(a), Math.cos(a));
      track.buf.push({ t: start + packet++ * 1000 / 12, x, y: 0, z, heading, mode: 'idle', speed: 0, drive: [0, DECK, spot[1], spot[0], spot[2], YAW + heading + Math.PI] });
    }
    sample(peer, track, ms);
    const r = aboard.place(peer, {}), expected = new THREE.Vector3(...ch.world(0, ...spot));
    if (t < 0.2) continue;
    local = Math.max(local, expected.distanceTo(root.position));
    view.lend(clock.alpha, () => { camera = Math.max(camera, expected.distanceTo(P.pos)); });
    remote = Math.max(remote, expected.distanceTo(r));
    const d = r.heading - ch.poses[0].a;
    yaw = Math.max(yaw, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))));
  }
  console.log(hz, pilot ? 'pilot' : 'passenger', turn ? 'turn' : 'straight', JSON.stringify({ local, camera, remote, yaw }));
  return Math.max(local, camera, remote, yaw);
}

let worst = 0;
for (const hz of [30, 60, 144]) for (const pilot of [true, false]) for (const turn of [0, HELM.turn]) worst = Math.max(worst, run(hz, pilot, turn));
assert(worst < 1e-6);
