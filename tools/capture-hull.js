// Fishing on a moving charter deck (AGA-509): fish=hull[&arg=<m/s>]. A real Fishing runs its whole update each frame
// on a stand-in line (deep-sea drop, wait, bite, fight) while the hull carries you and a fishing peer along at <m/s>,
// switching first person and third person; reports how far your rod, your first-person rod and the peer's rod get from
// their hands or the camera, and any error the update threw.
import * as THREE from 'three';

export async function hullShot(arg, frames, stage) {
  const v = +(arg || 8);
  const [{ Avatar }, { DEFAULT_LOOK }, { Fishing }, { serverNow }, { WATER_LEVEL }] = await Promise.all([
    import('../src/player/avatar.js'), import('../src/player/look.js'), import('../src/activities/fishing/fishing.js'), import('../src/net/account.js'), import('../src/world/terrain.js'),
  ]);
  const W = 420, H = 380;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1c3550');
  scene.add(new THREE.HemisphereLight('#cfdcec', '#2c4a5c', 1.4));
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#21455c' }));
  sea.position.y = WATER_LEVEL;
  scene.add(sea);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4, 0.3, 10), new THREE.MeshStandardMaterial({ color: '#8a6a44' }));
  scene.add(deck);
  const camera = new THREE.PerspectiveCamera(60, W / H, 0.05, 3000);
  const me = new Avatar({ ...DEFAULT_LOOK, name: 'Me', topColor: '#c8102e' }), mina = new Avatar({ ...DEFAULT_LOOK, name: 'Mina', topColor: '#1f8a8a', hair: 'long' });
  for (const a of [me, mina]) { a.setVisible(true); a.tag.visible = false; scene.add(a.root); }
  const handlers = {}, P = { pos: new THREE.Vector3(0, WATER_LEVEL + 1.5, 0), vel: new THREE.Vector3(v, 0, 0), driving: null };
  const cam = { yaw: -Math.PI / 2, pitch: 0.2, fpView: false, view: 0 };
  const errors = [];
  const ctx = {
    renderer, scene, camera, canvas: renderer.domElement, cam, player: P, deck: () => true, avatar: me, areas: [], coast: null, sound: null,
    toast() {}, tips: { show() {}, hide() {} }, net: { on: (k, f) => (handlers[k] = f), send() {} }, chat: null,
    players: { entries: new Map([['mina', { avatar: mina }]]) }, state: () => 'play', look: () => me.look, weather: () => 'clear', resume() {},
  };
  if (!document.getElementById('hud')) document.body.insertAdjacentHTML('beforeend', '<div id="hud" hidden></div>');
  const f = new Fishing(ctx);
  const zone = { id: 'spanish', fresh: false };
  Object.assign(f, { findZone: () => zone, isWater: () => true, surface: () => WATER_LEVEL, shallow: () => '', watchDeep() {}, boat: () => null });
  f.zone = zone;
  f.equipped = true;
  f.setState('idle');
  const stats = { v, errors, worst: { self: 0, fp: 0, peer: 0 } };
  const hand = new THREE.Vector3(), at = new THREE.Vector3();
  let col = 0;
  const sheet = Object.assign(document.createElement('canvas'), { width: 6 * W, height: H, className: 'shot' });
  Object.assign(sheet.style, { width: sheet.width + 'px', height: sheet.height + 'px' });
  const g = sheet.getContext('2d');
  const DT = 1 / 60;
  for (let i = 0; i < 360; i++) {
    const t = i * DT;
    P.pos.x += v * DT;
    deck.position.set(P.pos.x, WATER_LEVEL + 0.2, 0);
    me.root.position.set(P.pos.x, P.pos.y - 1.5 + 0.35, 0);
    me.root.rotation.y = Math.PI / 2;
    mina.root.position.set(P.pos.x, P.pos.y - 1.5 + 0.35, 1.6);
    mina.root.rotation.y = Math.PI / 2;
    if (i === 30) { f.land.set(P.pos.x + 20, WATER_LEVEL, 0); f.wet = true; f.bait = { line: { at: serverNow(), dp: 1, zone: 'spanish' } }; f.holds = []; f.dropSet = null; f.setState('wait'); }
    if (i === 30) handlers.fishrod?.({ on: 1, r: 'deep', b: [P.pos.x + 20, WATER_LEVEL, 1.6] }, 'mina');
    if (i === 0) handlers.fishrod?.({ on: 1, r: 'deep' }, 'mina');
    if (i > 30 && i % 15 === 0) handlers.fishrod?.({ on: 1, r: 'deep', b: [P.pos.x + 20 - (i - 30) * 0.05, WATER_LEVEL, 1.6] }, 'mina');
    const fp = (i >= 60 && i < 180);
    f.stowed = i >= 220 && i < 330;
    for (const a of [me, mina]) a.animate(DT, 'idle', 0, { vy: 0 });
    me.root.updateMatrixWorld(true);
    if (fp) {
      me.head.getWorldPosition(camera.position);
      camera.rotation.set(-0.15, Math.PI / 2 + Math.PI, 0, 'YXZ');
      camera.rotation.set(-0.15, -Math.PI / 2, 0, 'YXZ');
    } else {
      camera.position.set(P.pos.x - 3.2, P.pos.y + 1.6, -3.4);
      camera.lookAt(P.pos.x + 0.3, P.pos.y - 0.3, 0.6);
    }
    cam.fpView = fp;
    camera.updateMatrixWorld();
    try { f.update(DT); } catch (e) { if (errors.length < 3) errors.push(i + ': ' + String(e.stack || e).split('\n').slice(0, 3).join(' | ')); }
    scene.updateMatrixWorld(true);
    if (!fp && !f.stowed && f.rig.rod.visible) {
      me.hand.getWorldPosition(hand);
      at.setFromMatrixPosition(f.rig.rod.matrixWorld);
      stats.worst.self = Math.max(stats.worst.self, +hand.distanceTo(at).toFixed(3));
    }
    if (fp && f.fp.visible) stats.worst.fp = Math.max(stats.worst.fp, +f.fp.position.distanceTo(camera.position).toFixed(3));
    if (f.stowed && f.rig.rod.visible) { at.setFromMatrixPosition(f.rig.rod.matrixWorld); stats.planted = Math.max(stats.planted || 0, +at.distanceTo(me.root.position).toFixed(2)); }
    if (fp === false && f.fp.visible) stats.fpLeftOn = (stats.fpLeftOn || 0) + 1;
    const e = f.remote.get('mina');
    if (e?.rig.rod.visible) {
      mina.hand.getWorldPosition(hand);
      at.setFromMatrixPosition(e.rig.rod.matrixWorld);
      stats.worst.peer = Math.max(stats.worst.peer, +hand.distanceTo(at).toFixed(3));
    }
    if ([20, 120, 200, 260, 320, 350].includes(i)) {
      if (fp) { camera.position.set(P.pos.x - 3.2, P.pos.y + 1.6, -3.4); camera.lookAt(P.pos.x + 0.3, P.pos.y - 0.3, 0.6); camera.updateMatrixWorld(); }
      renderer.render(scene, camera);
      g.drawImage(renderer.domElement, col * W, 0);
      g.fillStyle = '#fff';
      g.font = '12px monospace';
      g.fillText((f.stowed ? 'stowed ' : '') + (fp ? 'first person' : 'third person') + ' ' + t.toFixed(2) + 's ' + f.state + ' ' + v + ' m/s', col * W + 8, 18);
      col++;
    }
  }
  stats.state = f.state;
  stage.append(sheet);
  await frames(2);
  return stats;
}
