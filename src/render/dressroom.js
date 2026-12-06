// The dressing room draws the Closet app's character stage, portraits and the closet thumbnails into 2D canvases. In the
// game it borrows the world renderer (host): each draw renders into an offscreen target, tone maps it into a second
// one and reads that back without waiting on the GPU, so the page keeps one WebGL context. Without a host (the bake
// tools) it makes a small renderer of its own, renders into the corner of its canvas and copies that corner. Thumbs is the thumbnail queue: tiles ask for a key, the ones on screen are
// rendered a few per frame inside a time budget, and finished images stay in an LRU cache.
import * as THREE from 'three';
import { PAINT, setReadableGlow } from './paint.js';

/** Lighting presets: page background, hemisphere sky and ground, key light (colour, strength, elevation), rim and floor. */
export const LIGHTS = {
  day: { name: 'Day', bg: ['#cfe6f5', '#f4efe2'], sky: '#e4f1ff', ground: '#8d8f7a', hemi: 1.5, key: '#fff4e2', keyI: 2.7, elev: 0.95, rim: '#cfe6ff', rimI: 0.7, floor: '#e3dccb', shade: [0.93, 0.97, 1.08] },
  night: { name: 'Night', bg: ['#0c1430', '#232c4c'], sky: '#4a5f9c', ground: '#0b0f1a', hemi: 1, key: '#a9bcff', keyI: 1.5, elev: 0.75, rim: '#ffb25e', rimI: 1.9, floor: '#232a40', shade: [0.85, 0.92, 1.2] },
  studio: { name: 'Studio', bg: ['#ececef', '#c9cad1'], sky: '#ffffff', ground: '#86868c', hemi: 1.35, key: '#ffffff', keyI: 2.4, elev: 0.55, rim: '#ffffff', rimI: 1.6, floor: '#d6d6dc', shade: [1, 1, 1] },
  golden: { name: 'Golden', bg: ['#ffcf8f', '#8b5d8c'], sky: '#ffd9a8', ground: '#5d3f60', hemi: 0.95, key: '#ff9f45', keyI: 3.1, elev: 0.17, rim: '#ff6f61', rimI: 1.1, floor: '#c79772', shade: [1.05, 0.95, 1.02] },
};

let R = null, HOST = null;

/** Draws with renderer (the world's) from now on, instead of a context of the dressing room's own. */
export function host(renderer) {
  HOST = { renderer, scene: null, cam: null, target: null, out: null, quad: null };
}

/** The renderer draws go through, and the target it renders a shot into (null without a host), sized at least w by h. */
export function stage(w = 1, h = 1) {
  if (!HOST) return { renderer: room().renderer, target: null };
  const H = HOST;
  if (!H.target || H.target.width < w || H.target.height < h) {
    const W = Math.max(w, H.target?.width || 0), Hh = Math.max(h, H.target?.height || 0);
    H.target?.dispose();
    H.out?.dispose();
    H.target = new THREE.WebGLRenderTarget(W, Hh, { type: THREE.HalfFloatType, samples: 4 });
    H.out = new THREE.WebGLRenderTarget(W, Hh);
  }
  return { renderer: H.renderer, target: H.target };
}

const TONE = {
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: [
    'uniform sampler2D tSrc; varying vec2 vUv;',
    '#include <tonemapping_pars_fragment>',
    'void main() {',
    '  vec4 c = texture2D(tSrc, vUv);',
    '  vec3 rgb = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);',
    '  gl_FragColor = vec4(sRGBTransferOETF(vec4(ACESFilmicToneMapping(rgb), 1.0)).rgb, c.a);',
    '}',
  ].join('\n'),
};

/** The shot in the host's target, tone mapped into its out target and read back into out (w by h) when the GPU is done. */
function readBack(out, w, h) {
  const H = HOST, { renderer } = H;
  if (!H.quad) {
    H.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ ...TONE, uniforms: { tSrc: { value: null } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending }));
    H.quad.frustumCulled = false;
    H.scene = new THREE.Scene().add(H.quad);
    H.cam = new THREE.Camera();
  }
  H.quad.material.uniforms.tSrc.value = H.target.texture;
  H.out.viewport.set(0, 0, H.out.width, H.out.height);
  renderer.setRenderTarget(H.out);
  renderer.render(H.scene, H.cam);
  const buf = new Uint8Array(w * h * 4);
  const read = renderer.readRenderTargetPixelsAsync(H.out, 0, 0, w, h, buf);
  return read.then(() => {
    const img = new ImageData(w, h), row = w * 4;
    for (let y = 0; y < h; y++) img.data.set(buf.subarray((h - 1 - y) * row, (h - y) * row), y * row);
    out.getContext('2d').putImageData(img, 0, 0);
  });
}

function room() {
  if (R) return R;
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);
  R = { canvas, renderer };
  return R;
}

/** The world's weather and lamp uniforms are shared with these materials, so each draw sets its own and puts them back. */
const SAVED = { cloud: 0, wet: 0, rim: 0, read: 0, lamp: new THREE.Color(), sky: new THREE.Color(), shade: new THREE.Color() };
function swapPaint(L) {
  SAVED.cloud = PAINT.uCloud.value;
  SAVED.wet = PAINT.uWet.value;
  SAVED.rim = PAINT.uRim.value;
  SAVED.lamp.copy(PAINT.uLampColor.value);
  SAVED.sky.copy(PAINT.uSkyTint.value);
  SAVED.shade.copy(PAINT.uShadeTint.value);
  SAVED.read = setReadableGlow(0);
  PAINT.uCloud.value = 0;
  PAINT.uWet.value = 0;
  PAINT.uRim.value = 0.35;
  PAINT.uLampColor.value.setRGB(0, 0, 0);
  PAINT.uSkyTint.value.set(L.sky);
  PAINT.uShadeTint.value.setRGB(...L.shade);
}
function restorePaint() {
  PAINT.uCloud.value = SAVED.cloud;
  PAINT.uWet.value = SAVED.wet;
  PAINT.uRim.value = SAVED.rim;
  PAINT.uLampColor.value.copy(SAVED.lamp);
  PAINT.uSkyTint.value.copy(SAVED.sky);
  PAINT.uShadeTint.value.copy(SAVED.shade);
  setReadableGlow(SAVED.read);
}

/**
 * Renders scene through cam into the 2D canvas out (at its pixel size), lit with preset L. With a host the canvas fills
 * a frame or so later: the returned promise settles then (without one it's filled on return).
 */
export function draw(out, scene, cam, L) {
  const w = out.width, h = out.height;
  if (!w || !h) return Promise.resolve();
  if (HOST) {
    const { renderer, target } = stage(w, h), was = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    target.viewport.set(0, 0, w, h);
    target.scissor.set(0, 0, w, h);
    target.scissorTest = true;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    swapPaint(L);
    renderer.render(scene, cam);
    restorePaint();
    target.scissorTest = false;
    const done = readBack(out, w, h);
    renderer.setRenderTarget(was);
    renderer.setClearColor(clear, alpha);
    return done;
  }
  const { canvas, renderer } = room();
  if (canvas.width < w || canvas.height < h) renderer.setSize(Math.max(canvas.width, w), Math.max(canvas.height, h), false);
  renderer.setViewport(0, 0, w, h);
  renderer.setScissor(0, 0, w, h);
  renderer.setScissorTest(true);
  renderer.clear();
  swapPaint(L);
  renderer.render(scene, cam);
  restorePaint();
  renderer.setScissorTest(false);
  const g = out.getContext('2d');
  g.clearRect(0, 0, w, h);
  g.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
  return Promise.resolve();
}

/** A light rig for a preset: hemisphere, key and rim. aim(angle) turns the key light around the subject (radians, 0 = front). */
export class LightRig {
  constructor() {
    this.group = new THREE.Group();
    this.hemi = new THREE.HemisphereLight();
    this.key = new THREE.DirectionalLight();
    this.rim = new THREE.DirectionalLight();
    this.key.target.position.set(0, 1, 0);
    this.rim.target.position.set(0, 1, 0);
    this.group.add(this.hemi, this.key, this.rim, this.key.target, this.rim.target);
    this.angle = 0.6;
    this.set(LIGHTS.studio);
  }

  set(L) {
    this.L = L;
    this.hemi.color.set(L.sky);
    this.hemi.groundColor.set(L.ground);
    this.hemi.intensity = L.hemi;
    this.key.color.set(L.key);
    this.key.intensity = L.keyI;
    this.rim.color.set(L.rim);
    this.rim.intensity = L.rimI;
    this.aim(this.angle);
  }

  aim(a) {
    this.angle = a;
    const e = this.L.elev, c = Math.cos(e);
    this.key.position.set(Math.sin(a) * c * 5, 1 + Math.sin(e) * 5, Math.cos(a) * c * 5);
    this.rim.position.set(-Math.sin(a) * 4, 2.6, -Math.cos(a) * 4);
  }
}

/** Frames a camera on box from the front (+z), turned yaw around it and looking down by elev; back looks from behind. */
export function frame(cam, box, { yaw = 0.45, elev = 0.18, pad = 1.12, back = false } = {}) {
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const t = Math.tan((cam.fov * Math.PI) / 360);
  const d = Math.max(s.y / 2 / t, Math.max(s.x, s.z) / 2 / t / cam.aspect) * pad + Math.max(s.x, s.z) / 2;
  const a = yaw + (back ? Math.PI : 0);
  cam.position.set(c.x + Math.sin(a) * Math.cos(elev) * d, c.y + Math.sin(elev) * d, c.z + Math.cos(a) * Math.cos(elev) * d);
  cam.lookAt(c);
  cam.near = d / 20;
  cam.far = d * 4;
  cam.updateProjectionMatrix();
}

const PUMP_MS = 5;

/**
 * Thumbnails on demand. want(canvas, key, make) fills the canvas from the cache, or queues it: make() returns
 * { object, box?, view? } (object: a THREE.Object3D with userData.dispose; box: the part to frame, defaults to the
 * object's bounds; view: frame() options) and is only called once the canvas is on screen.
 */
export class Thumbs {
  constructor({ size = 144, cap = 400 } = {}) {
    this.size = size;
    this.cap = cap;
    this.cache = new Map();
    this.jobs = new Map();
    this.raf = 0;
    this.scene = new THREE.Scene();
    this.lights = new LightRig();
    this.lights.set(LIGHTS.studio);
    this.lights.aim(0.7);
    this.scene.add(this.lights.group);
    this.cam = new THREE.PerspectiveCamera(24, 1, 0.01, 50);
    this.io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((list) => {
      for (const e of list) {
        const job = this.jobs.get(e.target);
        if (job) job.vis = e.isIntersecting;
      }
      this.pump();
    }, { rootMargin: '120px' }) : null;
  }

  want(cv, key, make) {
    cv.dataset.thumb = key;
    const hit = this.cache.get(key);
    if (hit) {
      this.cache.delete(key);
      this.cache.set(key, hit);
      this.jobs.delete(cv);
      this.io?.unobserve(cv);
      return this.paint(cv, hit);
    }
    this.jobs.set(cv, { key, make, vis: !this.io });
    this.io?.observe(cv);
    cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
    this.pump();
  }

  /** Renders key's thumbnail into the cache now if it isn't there yet, visible or not, so later want() calls paint at once. */
  prime(key, make) {
    if (this.cache.has(key)) return;
    this.shoot({ key, make });
  }

  /** Draws the cached image img into cv, once it's filled (a host's draw lands a frame or so later). */
  paint(cv, img) {
    const key = cv.dataset.thumb, put = () => {
      if (cv.dataset.thumb !== key) return;
      const g = cv.getContext('2d');
      g.clearRect(0, 0, cv.width, cv.height);
      g.drawImage(img, 0, 0, cv.width, cv.height);
    };
    if (img.pending) img.pending.then(put);
    else put();
  }

  pump() {
    if (this.raf || !this.jobs.size) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      const t0 = performance.now();
      for (const [cv, job] of this.jobs) {
        if (!cv.isConnected) {
          this.jobs.delete(cv);
          this.io?.unobserve(cv);
          continue;
        }
        if (!job.vis) continue;
        this.jobs.delete(cv);
        this.io?.unobserve(cv);
        if (cv.dataset.thumb !== job.key) continue;
        this.paint(cv, this.cache.get(job.key) || this.shoot(job));
        if (performance.now() - t0 > PUMP_MS) break;
      }
      if ([...this.jobs.values()].some((j) => j.vis)) this.pump();
    });
  }

  shoot(job) {
    const out = Object.assign(document.createElement('canvas'), { width: this.size, height: this.size });
    const shot = job.make();
    if (shot?.object) {
      shot.object.updateMatrixWorld(true);
      frame(this.cam, shot.box || new THREE.Box3().setFromObject(shot.object), shot.view);
      this.scene.add(shot.object);
      const done = draw(out, this.scene, this.cam, LIGHTS.studio);
      if (HOST) out.pending = done.finally(() => { out.pending = null; });
      this.scene.remove(shot.object);
      shot.object.userData.dispose?.();
    }
    this.cache.set(job.key, out);
    if (this.cache.size > this.cap) this.cache.delete(this.cache.keys().next().value);
    return out;
  }
}
