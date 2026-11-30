import * as THREE from 'three';

export const DEFAULT_LOOK = {
  name: 'Thunderbird',
  build: 'broad',
  top: 'hoodie',
  hair: 'short',
  topColor: '#002145',
  pantsColor: '#2f3a4a',
  skin: '#e0b48f',
  hairColor: '#2b1d14',
};

export const SWATCHES = {
  topColor: ['#002145', '#0055b7', '#f2a900', '#c8102e', '#2e7d4f', '#6b4fa0', '#e9e4da', '#1d1d1f'],
  pantsColor: ['#2f3a4a', '#1d1d1f', '#5b4a3a', '#7a8a99', '#3c5a40', '#c9b99a'],
  skin: ['#f3d2b8', '#e0b48f', '#c48d64', '#9c6a45', '#6e4a2f', '#4a3121'],
  hairColor: ['#1b1410', '#2b1d14', '#5a3a22', '#a0703f', '#d9b46c', '#b5452a', '#9aa3ad', '#e8e1d4'],
};

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

function nameSprite(text) {
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d');
  const font = '600 34px system-ui, -apple-system, Segoe UI, sans-serif';
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 36;
  cv.width = w;
  cv.height = 56;
  g.font = font;
  g.fillStyle = 'rgba(0, 33, 69, 0.78)';
  g.beginPath();
  g.roundRect(0, 0, w, 56, 28);
  g.fill();
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, 30);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set((w / 56) * 0.26, 0.26, 1);
  return s;
}

export class Avatar {
  constructor(look) {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.phase = 0;
    this.pose = { l0: 0, l1: 0, a0: 0, a1: 0, az: 0 };
    this.setLook(look);
  }

  setLook(look) {
    this.look = { ...DEFAULT_LOOK, ...look };
    const L = this.look;
    this.body.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material?.map) o.material.map.dispose();
    });
    this.body.clear();
    const slim = L.build === 'slim';
    const top = std(L.topColor);
    const topDark = std(new THREE.Color(L.topColor).multiplyScalar(0.72));
    const pants = std(L.pantsColor);
    const skin = std(L.skin, { roughness: 0.7 });
    const hair = std(L.hairColor, { roughness: 0.9 });
    const shoe = std('#f1f0ec');
    const dark = std('#18181c');
    const hipY = 0.86;
    const sw = slim ? 0.4 : 0.48;
    this.legs = [];
    this.arms = [];
    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * (slim ? 0.095 : 0.11), hipY, 0);
      leg.add(box(0.17, 0.8, 0.2, pants, 0, -0.4, 0));
      leg.add(box(0.19, 0.1, 0.3, shoe, 0, -0.81, 0.04));
      this.body.add(leg);
      this.legs.push(leg);

      const arm = new THREE.Group();
      arm.position.set(side * (sw / 2 + 0.075), hipY + 0.56, 0);
      if (L.top === 'hoodie') {
        arm.add(box(0.14, 0.6, 0.16, top, 0, -0.3, 0));
      } else {
        arm.add(box(0.15, 0.22, 0.17, top, 0, -0.11, 0));
        arm.add(box(0.12, 0.4, 0.13, skin, 0, -0.42, 0));
      }
      arm.add(box(0.12, 0.1, 0.13, skin, 0, -0.66, 0));
      this.body.add(arm);
      this.arms.push(arm);
    }
    this.body.add(box(sw, 0.6, 0.26, top, 0, hipY + 0.3, 0));
    if (L.top === 'hoodie') {
      this.body.add(box(sw * 0.72, 0.2, 0.12, topDark, 0, hipY + 0.57, -0.17));
      this.body.add(box(sw * 0.62, 0.15, 0.02, topDark, 0, hipY + 0.13, 0.135));
      this.body.add(box(0.02, 0.16, 0.02, shoe, -0.06, hipY + 0.47, 0.14));
      this.body.add(box(0.02, 0.16, 0.02, shoe, 0.06, hipY + 0.47, 0.14));
    } else {
      this.body.add(box(sw * 0.38, 0.09, 0.02, std('#f2a900'), 0, hipY + 0.42, 0.135));
    }
    this.body.add(box(0.12, 0.08, 0.12, skin, 0, hipY + 0.64, 0));

    const head = new THREE.Group();
    head.position.set(0, hipY + 0.84, 0);
    head.add(box(0.3, 0.32, 0.3, skin));
    head.add(box(0.05, 0.065, 0.02, dark, -0.07, 0.02, 0.151));
    head.add(box(0.05, 0.065, 0.02, dark, 0.07, 0.02, 0.151));
    if (L.hair !== 'none') {
      head.add(box(0.32, 0.1, 0.32, hair, 0, 0.16, 0));
      head.add(box(0.32, 0.2, 0.08, hair, 0, 0.05, -0.13));
    }
    if (L.hair === 'long') {
      head.add(box(0.32, 0.46, 0.08, hair, 0, -0.08, -0.15));
      head.add(box(0.04, 0.3, 0.24, hair, -0.165, -0.01, -0.03));
      head.add(box(0.04, 0.3, 0.24, hair, 0.165, -0.01, -0.03));
    }
    if (L.hair === 'bun') {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), hair);
      bun.position.set(0, 0.2, -0.15);
      bun.castShadow = true;
      head.add(bun);
    }
    this.body.add(head);
    this.head = head;

    if (this.tag) {
      this.root.remove(this.tag);
      this.tag.material.map.dispose();
    }
    this.tag = nameSprite(L.name || 'Thunderbird');
    this.tag.position.y = 2.2;
    this.root.add(this.tag);
  }

  setVisible(v) {
    this.body.visible = v;
    this.tag.visible = v;
  }

  animate(dt, mode, speed) {
    const t = { l0: 0, l1: 0, a0: 0, a1: 0, az: 0, lean: 0 };
    let snap = false;
    if (mode === 'walk') {
      this.phase += dt * (2.2 + speed * 1.35);
      const amp = Math.min(1, speed / 4) * (speed > 6 ? 1.05 : 0.7);
      const s = Math.sin(this.phase) * amp;
      Object.assign(t, { l0: s, l1: -s, a0: -s * 0.9, a1: s * 0.9, az: 0.06, lean: speed > 6 ? 0.18 : 0.04 });
    } else if (mode === 'air') {
      Object.assign(t, { l0: -0.7, l1: 0.25, a0: -2.4, a1: -2.2, az: 0.25 });
    } else if (mode === 'climb') {
      this.phase += dt * 9;
      const s = Math.sin(this.phase);
      Object.assign(t, { l0: -0.4 + s * 0.5, l1: -0.4 - s * 0.5, a0: -2.9 + s * 0.35, a1: -2.9 - s * 0.35 });
      snap = true;
    } else if (mode === 'ride') {
      this.phase += dt * speed * 1.6;
      const s = Math.sin(this.phase) * 0.35;
      Object.assign(t, { l0: -1.25 + s, l1: -1.25 - s, a0: -1.15, a1: -1.15, lean: 0.25 });
      snap = true;
    } else if (mode === 'swim') {
      this.phase += dt * 4;
      Object.assign(t, { l0: Math.sin(this.phase * 2) * 0.4, l1: -Math.sin(this.phase * 2) * 0.4, a0: -this.phase, a1: -this.phase - Math.PI, lean: 1.1 });
      snap = true;
    } else {
      this.phase += dt;
      Object.assign(t, { a0: Math.sin(this.phase * 1.5) * 0.04, a1: -Math.sin(this.phase * 1.5) * 0.04, az: 0.05 });
    }
    const k = snap ? 1 : 1 - Math.exp(-14 * dt);
    for (const key of Object.keys(t)) this.pose[key] = (this.pose[key] ?? 0) + (t[key] - (this.pose[key] ?? 0)) * k;
    const p = this.pose;
    this.legs[0].rotation.x = p.l0;
    this.legs[1].rotation.x = p.l1;
    this.arms[0].rotation.x = p.a0;
    this.arms[1].rotation.x = p.a1;
    this.arms[0].rotation.z = -p.az;
    this.arms[1].rotation.z = p.az;
    this.body.rotation.x = p.lean;
    this.body.position.y = mode === 'walk' ? Math.abs(Math.cos(this.phase)) * 0.04 * Math.min(1, speed / 4) : 0;
  }
}

function tube(a, b, r, mat) {
  const d = new THREE.Vector3().subVectors(b, a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 8), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.castShadow = true;
  return m;
}

export function makeBike() {
  const group = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color: '#0055b7', roughness: 0.35, metalness: 0.5 });
  const tire = new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.9 });
  const metal = new THREE.MeshStandardMaterial({ color: '#c9c9c9', roughness: 0.3, metalness: 0.8 });
  const seat = new THREE.MeshStandardMaterial({ color: '#222222', roughness: 0.8 });
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const wheels = [];
  for (const z of [-0.52, 0.52]) {
    const w = new THREE.Group();
    w.position.set(0, 0.34, z);
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.045, 8, 24).rotateY(Math.PI / 2), tire);
    t.castShadow = true;
    w.add(t);
    for (let i = 0; i < 4; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.6, 0.012), metal);
      spoke.rotation.x = (i / 4) * Math.PI;
      w.add(spoke);
    }
    group.add(w);
    wheels.push(w);
  }
  const R = V(0, 0.34, -0.52), F = V(0, 0.34, 0.52), BB = V(0, 0.32, -0.05), S = V(0, 0.9, -0.2), HT = V(0, 0.95, 0.38), HB = V(0, 0.7, 0.43);
  for (const [a, b] of [[BB, S], [S, HT], [BB, HB], [R, BB], [R, S], [HB, F], [HT, HB]]) group.add(tube(a, b, 0.025, frame));
  group.add(tube(HT, V(0, 1.06, 0.36), 0.02, metal));
  group.add(tube(V(-0.27, 1.06, 0.36), V(0.27, 1.06, 0.36), 0.018, metal));
  group.add(tube(S, V(0, 0.95, -0.21), 0.018, metal));
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.05, 0.27), seat);
  saddle.position.set(0, 0.97, -0.22);
  saddle.castShadow = true;
  group.add(saddle);
  group.userData.wheels = wheels;
  return group;
}
