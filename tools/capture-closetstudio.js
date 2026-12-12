// The Closet's backdrop and controls (render/backdrop.js, ui/phone/lookctl.js): ui=closetstudio&arg=<backdrop id|none>[!][.<hour>[.<piece id>[@<colourway>]]]
// (! swaps the row back to the lights after the pick; the piece is worn in its own slot, as the Shop's try-on does).
// An avatar on an empty ground under the real sky's light in the Grounded look, seen through the Closet's lens
// (30 degrees, three-quarter), with the real LookControls beside a stand-in phone and the backdrop picked through
// them. stats: `compiled`, the programs the backdrop added over the ground-slam ring's material (0), `light` and
// `drop`, the controls' state after the pick.
import * as THREE from 'three';
import { Avatar } from '../src/player/avatar.js';
import { DEFAULT_LOOK } from '../src/player/look.js';
import { PAINT } from '../src/render/paint.js';
import { Sky } from '../src/render/sky.js';
import { LOOKS, LOOK } from '../src/render/looks.js';
import { RingLight } from '../src/render/ringlight.js';
import { updateKit } from '../src/render/avatarlight.js';
import { Backdrop } from '../src/render/backdrop.js';
import { LookControls } from '../src/ui/phone/lookctl.js';
import { PIECE } from '../src/player/cosmeticdata.js';

export async function closetStudio(arg, frames) {
  const [pick = 'none', hour = '13', ...fit] = String(arg || 'none').split('.'), drop = pick.replace('!', ''), stage = document.getElementById('stage');
  const W = innerWidth, H = innerHeight, portrait = W / H < 0.8;
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100%', height: '100%' });
  const device = document.createElement('div');
  Object.assign(device.style, { position: 'fixed', boxSizing: 'border-box', borderRadius: '42px', background: 'var(--ui-deep)', border: '6px solid #16181d', ...(portrait ? { left: '8px', right: '8px', bottom: '8px', height: '52%' } : { right: '24px', top: '5%', width: '300px', height: '90%' }) });
  stage.append(canvas, device);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const L = LOOKS.grounded;
  LOOK.name = 'grounded';
  LOOK.sky = L.sky;
  PAINT.uBand.value.set(...L.paint.band);
  PAINT.uBrush.value = L.paint.brush;
  PAINT.uRim.value = L.paint.rim;
  PAINT.uShadeTint.value.setRGB(...L.paint.shade);
  PAINT.uTexOn.value = 0;
  PAINT.uSurf.value = L.paint.surf;
  const scene = new THREE.Scene(), sky = new Sky(scene), ring = new RingLight(), backdrop = new Backdrop(scene);
  const [id, c] = fit.join('.').split('@'), worn = PIECE[id];
  const av = new Avatar({ ...DEFAULT_LOOK, name: 'Me', ...(worn ? { fit: { [worn.slot]: [id, c == null ? null : +c, 0, 0, null] } } : {}) });
  av.tag.visible = false;
  ring.attach(av);
  for (let k = 0; k < 72; k++) av.animate(1 / 60, 'idle', 0);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8f9a78', roughness: 1 }));
  ground.receiveShadow = true;
  const slam = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.9, 28), new THREE.MeshBasicMaterial({ color: '#f2c14e', transparent: true, opacity: 0.8, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
  slam.position.y = -50;
  slam.frustumCulled = false;
  scene.add(ground, av.root, slam);
  const ctl = new LookControls({ device, light: (k) => ring.set(k), drop: (c) => backdrop.set(c) });
  ctl.show(true);
  await frames(2);
  ctl.place();
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.05, 7000), focus = new THREE.Vector3(), opts = { hour: Number(hour), day: 200, weather: { clear: 1 }, shadows: true, storm: false };
  sky.update(1 / 60, cam, focus, renderer, opts);
  const d = sky.light.position.clone().normalize(), yaw = Math.atan2(d.x, d.z) - 0.75;
  av.root.rotation.y = yaw - 0.3;
  /** Frames the avatar in the part of the screen the controls leave free, as the camera's char view does (player/camera.js CHAR). */
  const aim = () => {
    const span = 1.85 / (2 * 0.7 * (ctl.frame.h || 1)), dist = Math.min(8, span / Math.tan((15 * Math.PI) / 180));
    cam.fov = (2 * Math.atan(span / dist) * 180) / Math.PI;
    cam.position.set(Math.sin(yaw) * dist, 0.98 + Math.sin(0.06) * dist, Math.cos(yaw) * dist);
    cam.lookAt(0, 0.98, 0);
    cam.setViewOffset(W, H, (-ctl.frame.x * W) / 2, (ctl.frame.y * H) / 2, W, H);
    cam.updateMatrixWorld(true);
  };
  const step = () => {
    ctl.place();
    aim();
    updateKit(sky.update(0, cam, focus, renderer, opts).day);
    Object.assign(sky.light.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
    sky.light.shadow.camera.updateProjectionMatrix();
    PAINT.uSkyTint.value.copy(sky.uniforms.horizon.value);
    for (let k = 0; k < 90; k++) {
      ring.update(1 / 30);
      backdrop.update(1 / 30, cam, av.root.position);
    }
    renderer.render(scene, cam);
  };
  step();
  const warmed = renderer.info.programs.length;
  if (drop !== 'none') {
    ctl.root.querySelector('.lc-swap').click();
    ctl.root.querySelector('[data-drop="' + drop + '"]').click();
    if (pick.endsWith('!')) ctl.root.querySelector('.lc-swap').click();
  }
  step();
  return { compiled: renderer.info.programs.length - warmed, light: ctl.lit, drop: ctl.dropId || 'none', bar: Math.round(ctl.root.querySelector('.lc-bar').getBoundingClientRect().height) };
}
