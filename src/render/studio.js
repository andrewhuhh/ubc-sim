import * as THREE from 'three';

const W = 256, H = 192;
const PHOTO_W = 240, PHOTO_H = 180;
const enc = (v) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));

const BACKDROPS = {
  sea: { sky: ['#bfe1ee', '#e9f4ef'], far: '#4d8fa6', near: '#2f6f84', floor: ['#d9c79c', '#b8a578'], horizon: 0.42 },
  fresh: { sky: ['#a9c79a', '#d6e4bf'], far: '#5f8a5a', near: '#3f6a45', floor: ['#7d8f5a', '#55663c'], horizon: 0.38, pads: '#4f8a3e' },
  shore: { sky: ['#dfe6e8', '#f2efe6'], far: '#8fa7ad', near: '#6d8a92', floor: ['#cdb88f', '#a8936b'], horizon: 0.36, pebbles: true },
  forest: { sky: ['#3d5a3a', '#7f9a67'], far: '#4b5f36', near: '#3a4a2a', floor: ['#6b5638', '#4a3a26'], horizon: 0.5, leaves: true },
};

function seeded(s) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
    return (h >>> 0) / 4294967296;
  };
}

export class Studio {
  constructor(renderer) {
    this.renderer = renderer;
    const s = (this.scene = new THREE.Scene());
    s.add(new THREE.HemisphereLight('#ffffff', '#9aa6b4', 2.2));
    const sun = new THREE.DirectionalLight('#ffffff', 2.4);
    sun.position.set(1.5, 3, -2);
    this.rim = new THREE.DirectionalLight('#ffe6bf', 0);
    this.rim.position.set(-2.5, 1.5, 2.5);
    s.add(sun, this.rim);
    this.cam = new THREE.PerspectiveCamera(26, W / H, 0.01, 100);
    this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType });
    this.px = new Float32Array(W * H * 4);
    this.cv = document.createElement('canvas');
    this.cv.width = W;
    this.cv.height = H;
  }

  shoot(object, { elev = 0.35, rim = 0 } = {}) {
    const r = this.renderer, cam = this.cam;
    this.scene.add(object);
    this.rim.intensity = rim;
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const t = Math.tan((cam.fov * Math.PI) / 360);
    const fit = Math.max(size.y / 2 / t, size.x / 2 / t / cam.aspect, size.z / 2 / t / cam.aspect) * 1.18 + Math.max(size.x, size.z) / 2;
    cam.position.set(c.x, c.y + Math.sin(elev) * fit, c.z - Math.cos(elev) * fit);
    cam.lookAt(c);
    const prev = r.getRenderTarget(), clear = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    r.setRenderTarget(this.rt);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(this.scene, cam);
    r.readRenderTargetPixels(this.rt, 0, 0, W, H, this.px);
    r.setRenderTarget(prev);
    r.setClearColor(clear, alpha);
    this.scene.remove(object);
    const g = this.cv.getContext('2d'), img = g.createImageData(W, H), px = this.px;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = ((H - 1 - y) * W + x) * 4, o = (y * W + x) * 4, a = Math.min(1, px[i + 3]);
        const un = a > 0 ? 1 / a : 0;
        img.data[o] = enc(px[i] * un);
        img.data[o + 1] = enc(px[i + 1] * un);
        img.data[o + 2] = enc(px[i + 2] * un);
        img.data[o + 3] = Math.round(a * 255);
      }
    }
    g.putImageData(img, 0, 0);
    return this.cv;
  }

  icon(object, opts) {
    const cv = this.shoot(object, opts);
    this.half ??= Object.assign(document.createElement('canvas'), { width: W / 2, height: H / 2 });
    const g = this.half.getContext('2d');
    g.clearRect(0, 0, W / 2, H / 2);
    g.drawImage(cv, 0, 0, W / 2, H / 2);
    return this.half.toDataURL();
  }

  photo(object, { backdrop = 'sea', elev = 0.3, seed = '', canvas = false } = {}) {
    const subject = this.shoot(object, { elev, rim: 2.2 });
    const b = BACKDROPS[backdrop] || BACKDROPS.sea, rand = seeded(seed + backdrop);
    const cv = document.createElement('canvas');
    cv.width = PHOTO_W;
    cv.height = PHOTO_H;
    const g = cv.getContext('2d'), hz = PHOTO_H * b.horizon, fy = PHOTO_H * 0.66;
    let grad = g.createLinearGradient(0, 0, 0, hz);
    grad.addColorStop(0, b.sky[0]);
    grad.addColorStop(1, b.sky[1]);
    g.fillStyle = grad;
    g.fillRect(0, 0, PHOTO_W, hz);
    grad = g.createLinearGradient(0, hz, 0, fy);
    grad.addColorStop(0, b.far);
    grad.addColorStop(1, b.near);
    g.fillStyle = grad;
    g.fillRect(0, hz, PHOTO_W, PHOTO_H - hz);
    g.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    g.lineWidth = 1;
    for (let i = 0; i < 7; i++) {
      const y = hz + 5 + i * 6 + rand() * 4, x = rand() * PHOTO_W;
      g.beginPath();
      g.moveTo(x - 30, y);
      g.quadraticCurveTo(x, y - 2, x + 30, y);
      g.stroke();
    }
    if (b.pads) {
      g.fillStyle = b.pads;
      for (let i = 0; i < 4; i++) {
        const x = rand() * PHOTO_W, y = hz + 8 + rand() * (fy - hz - 12), rx = 10 + rand() * 8;
        g.beginPath();
        g.ellipse(x, y, rx, rx * 0.35, 0, 0.3, Math.PI * 2 - 0.1);
        g.lineTo(x, y);
        g.fill();
      }
    }
    grad = g.createLinearGradient(0, fy, 0, PHOTO_H);
    grad.addColorStop(0, b.floor[0]);
    grad.addColorStop(1, b.floor[1]);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, fy + 6);
    g.bezierCurveTo(PHOTO_W * 0.3, fy - 6, PHOTO_W * 0.7, fy + 10, PHOTO_W, fy - 2);
    g.lineTo(PHOTO_W, PHOTO_H);
    g.lineTo(0, PHOTO_H);
    g.fill();
    if (b.pebbles || b.leaves) {
      const cols = b.leaves ? ['#8a5a2b', '#a8742f', '#5e6b2e', '#3f2e1c'] : ['#8d8578', '#b7ab96', '#6f6a60', '#e3d8c2'];
      for (let i = 0; i < 40; i++) {
        g.fillStyle = cols[i % cols.length];
        const x = rand() * PHOTO_W, y = fy + rand() * (PHOTO_H - fy), s = 1.5 + rand() * (b.leaves ? 4 : 3);
        g.beginPath();
        g.ellipse(x, y, s, s * (b.leaves ? 0.45 : 0.7), rand() * Math.PI, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.save();
    g.filter = 'blur(6px)';
    g.fillStyle = 'rgba(0, 0, 0, 0.3)';
    g.beginPath();
    g.ellipse(PHOTO_W / 2, PHOTO_H * 0.8, PHOTO_W * 0.3, 9, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.save();
    g.shadowColor = 'rgba(0, 0, 0, 0.35)';
    g.shadowBlur = 10;
    g.shadowOffsetY = 4;
    g.drawImage(subject, 0, 0, W, H, 4, 2, PHOTO_W - 8, PHOTO_H - 8);
    g.restore();
    grad = g.createRadialGradient(PHOTO_W / 2, PHOTO_H / 2, PHOTO_H * 0.35, PHOTO_W / 2, PHOTO_H / 2, PHOTO_W * 0.7);
    grad.addColorStop(0, 'rgba(255, 236, 200, 0)');
    grad.addColorStop(1, 'rgba(60, 40, 20, 0.35)');
    g.fillStyle = grad;
    g.fillRect(0, 0, PHOTO_W, PHOTO_H);
    g.fillStyle = 'rgba(255, 214, 160, 0.08)';
    g.fillRect(0, 0, PHOTO_W, PHOTO_H);
    return canvas ? cv : cv.toDataURL('image/jpeg', 0.85);
  }
}
