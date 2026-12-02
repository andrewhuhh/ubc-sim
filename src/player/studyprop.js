import * as THREE from 'three';

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
const box = (w, h, d, m) => {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.castShadow = true;
  return o;
};

/** The prop a studying avatar sits with (player/avatar.js studyProp): an open laptop or an open book, in the avatar's root space. */
export function makeStudyProp(kind) {
  const g = new THREE.Group();
  if (kind === 'book') {
    const cover = mat('#1c2f52', { roughness: 0.75 }), paper = mat('#efe6d2', { roughness: 0.9 });
    for (const sx of [-1, 1]) {
      const half = new THREE.Group();
      half.add(box(0.15, 0.008, 0.21, cover));
      const pages = box(0.142, 0.014, 0.2, paper);
      pages.position.y = 0.011;
      half.add(pages);
      half.position.x = sx * 0.075;
      half.rotation.z = -sx * 0.16;
      g.add(half);
    }
    g.position.set(0, 0.3, 0.36);
    g.rotation.x = 0.55;
    return g;
  }
  const shell = mat('#b9bec6', { roughness: 0.35, metalness: 0.6 });
  g.add(box(0.32, 0.016, 0.22, shell));
  const keys = box(0.28, 0.002, 0.1, mat('#2a2d33'));
  keys.position.set(0, 0.009, -0.03);
  g.add(keys);
  const lid = new THREE.Group();
  lid.position.set(0, 0.008, 0.11);
  lid.rotation.x = 0.32;
  const back = box(0.32, 0.01, 0.22, shell);
  back.position.z = 0.11;
  back.rotation.x = Math.PI / 2;
  back.position.set(0, 0.11, 0);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.29, 0.19), mat('#0e1622', { emissive: '#8fb4e8', emissiveIntensity: 0.55, roughness: 0.2 }));
  screen.position.set(0, 0.11, -0.006);
  screen.rotation.y = Math.PI;
  lid.add(back, screen);
  g.add(lid);
  g.position.set(0, 0.17, 0.34);
  return g;
}
