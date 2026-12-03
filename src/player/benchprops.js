import * as THREE from 'three';

const templates = new Map();
const mat = (color, options) => new THREE.MeshStandardMaterial({ color, ...options });

function mesh(parent, geometry, material, x, y, z) {
  const part = new THREE.Mesh(geometry, material);
  part.position.set(x, y, z);
  part.castShadow = true;
  part.userData.shared = true;
  parent.add(part);
  return part;
}

export function makeBenchProp(kind) {
  if (templates.has(kind)) return templates.get(kind).clone();
  const grip = new THREE.Group(), model = new THREE.Group();
  grip.add(model);
  if (kind === 'book') {
    const jacket = mat('#29655c'), paper = mat('#f5e9ce'), ribbon = mat('#c9623d');
    const cover = new THREE.BoxGeometry(0.15, 0.005, 0.21);
    const pages = new THREE.BoxGeometry(0.144, 0.012, 0.2);
    for (const side of [-1, 1]) {
      const leaf = new THREE.Group();
      leaf.rotation.z = side * 0.15;
      model.add(leaf);
      mesh(leaf, cover, jacket, side * 0.075, 0, 0);
      mesh(leaf, pages, paper, side * 0.073, 0.008, 0);
      if (side === 1) mesh(leaf, new THREE.BoxGeometry(0.009, 0.002, 0.17), ribbon, 0.024, 0.015, -0.025);
    }
    model.rotation.x = -0.5;
  } else if (kind === 'phone') {
    mesh(model, new THREE.BoxGeometry(0.078, 0.156, 0.011), mat('#26323e'), 0, 0, 0);
    const glass = mat('#689cad', { emissive: '#294457', roughness: 0.3 });
    mesh(model, new THREE.PlaneGeometry(0.068, 0.136), glass, 0, 0, -0.0058).rotation.y = Math.PI;
    model.rotation.x = 0.37;
  } else if (kind === 'cup') {
    const lid = mat('#423737');
    mesh(model, new THREE.CylinderGeometry(0.046, 0.032, 0.128, 16), mat('#fff1d7'), 0, -0.005, 0);
    mesh(model, new THREE.CylinderGeometry(0.043, 0.038, 0.05, 16), mat('#b77545'), 0, -0.007, 0);
    mesh(model, new THREE.CylinderGeometry(0.049, 0.049, 0.009, 16), lid, 0, 0.06, 0);
    mesh(model, new THREE.CylinderGeometry(0.042, 0.046, 0.009, 16), lid, 0, 0.068, 0);
  } else {
    return null;
  }
  templates.set(kind, grip);
  return grip.clone();
}
