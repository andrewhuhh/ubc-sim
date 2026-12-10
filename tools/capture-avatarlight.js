// The avatar light kit (render/avatarlight.js) beside today's avatar under the real sky's light: avatarlight=<outfit
// piece id|none>[@ring]. Each pair is one hour and weather (clear noon, cloudy noon, clear 11 pm) lit by render/sky.js
// as main.js lights the world in the Grounded look: left without the kit, right with it (and @ring adds the Closet's
// ring light on top, as the local avatar wears it). An empty scene: the sky, a ground plane and the avatar.
// stats: per pair the sun, sky and exposure values and the kit's rim; `compiled`: programs the kitted avatar added (0).
import * as THREE from 'three';
import { Avatar } from '../src/player/avatar.js';
import { DEFAULT_LOOK } from '../src/player/look.js';
import { PAINT } from '../src/render/paint.js';
import { Sky } from '../src/render/sky.js';
import { LOOKS, LOOK } from '../src/render/looks.js';
import { KIT, kitMaterial, updateKit } from '../src/render/avatarlight.js';
import { RingLight } from '../src/render/ringlight.js';

const SHOTS = [['Noon', { hour: 13, weather: { clear: 1 } }], ['Cloudy', { hour: 13, weather: { cloudy: 1 } }], ['Night', { hour: 23, weather: { clear: 1 } }]];

export async function avatarLightShot(spec, SIZE, stage) {
  const [fit, mode] = String(spec || 'none').split('@'), w = Math.round(SIZE / 2), h = SIZE;
  const out = Object.assign(document.createElement('canvas'), { width: w * SHOTS.length * 2, height: h, className: 'shot wide' });
  Object.assign(out.style, { width: 'min(100vw, ' + (300 * w) / h + 'vh)', height: 'auto' });
  stage.append(out);
  const g = out.getContext('2d'), canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const L = LOOKS.grounded;
  LOOK.name = 'grounded';
  LOOK.sky = L.sky;
  PAINT.uBrush.value = L.paint.brush;
  PAINT.uBand.value.set(...L.paint.band);
  PAINT.uRim.value = L.paint.rim;
  PAINT.uShadeTint.value.setRGB(...L.paint.shade);
  PAINT.uTexOn.value = 0;
  PAINT.uSurf.value = L.paint.surf;
  const look = { ...DEFAULT_LOOK, name: 'Me', ...(fit !== 'none' ? { fit: { outfit: [fit] } } : {}) };
  const stats = { pairs: [] };
  let plain = 0;
  for (const [i, [name, sun]] of SHOTS.entries()) {
    for (const kit of [false, true]) {
      const scene = new THREE.Scene(), sky = new Sky(scene), av = new Avatar(look), ring = kit && mode === 'ring' ? new RingLight() : null;
      if (kit) kitMaterial(av.material);
      if (ring) {
        ring.attach(av);
        ring.set('ring');
      }
      av.tag.visible = false;
      for (let k = 0; k < 72; k++) av.animate(1 / 60, 'idle', 0);
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8f9a78', roughness: 1 }));
      ground.receiveShadow = true;
      scene.add(ground, av.root);
      const cam = new THREE.PerspectiveCamera(30, w / h, 0.05, 7000), focus = new THREE.Vector3(), opts = { ...sun, day: 200, shadows: true, storm: false };
      let lit = sky.update(1 / 60, cam, focus, renderer, opts);
      const d = sky.light.position.clone().normalize(), yaw = Math.atan2(d.x, d.z) - 0.75;
      av.root.rotation.y = yaw - 0.35;
      cam.position.set(Math.sin(yaw) * 2.6, 1.6, Math.cos(yaw) * 2.6);
      cam.lookAt(0, 1.38, 0);
      lit = sky.update(0, cam, focus, renderer, opts);
      Object.assign(sky.light.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
      sky.light.shadow.camera.updateProjectionMatrix();
      PAINT.uSkyTint.value.copy(sky.uniforms.horizon.value);
      updateKit(lit.day);
      if (ring) for (let k = 0; k < 120; k++) ring.update(1 / 30);
      renderer.render(scene, cam);
      if (!kit && !i) plain = renderer.info.programs.length;
      g.drawImage(canvas, (i * 2 + (kit ? 1 : 0)) * w, 0);
      if (kit) stats.pairs.push({ name, sun: +sky.light.intensity.toFixed(2), sky: +sky.hemi.intensity.toFixed(2), exposure: +renderer.toneMappingExposure.toFixed(2), rim: +KIT.uRim.value.toFixed(2), tint: '#' + KIT.uSkyTint.value.getHexString() });
    }
  }
  stats.compiled = renderer.info.programs.length - plain;
  return stats;
}
