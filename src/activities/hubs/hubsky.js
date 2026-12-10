import * as THREE from 'three';
import { EYE } from './hubviewdata.js';

// A hub's window view as the realm shows it: the baked cube map (hubview.js) projected back out from the point it was
// baked at, so its ground lies on a ground plane at Level 1's floor and its skyline on a far sphere. From any floor the
// plaza and footpaths outside then sit where the real ground is; a plain scene.background only looks right from the bake
// point itself. One draw, behind everything (no depth), fogless and untoned like a background.

/** How far (m) the view's skyline stands from the bake point (drawn at the far plane whatever the camera's far). */
export const SKY_R = 260;
/** The ground plane's rings (m out from under the bake point): fine near the walls, where parallax shows most. */
const GROUND = [0, 4, 8, 12, 16, 20, 25, 30, 36, 44, 54, 66, 80, 100, 125, 160, 200];
/** The sphere's rings over the horizon (degrees), and its segments round. */
const RISE = [0, 2, 5, 9, 14, 20, 28, 38, 50, 63, 76, 90], ROUND = 64;

/** The view's mesh: ground rings at -EYE out to the sphere, the sphere above, all round the bake point at the origin. */
function skyGeometry() {
  const rings = [...GROUND.map((d) => [d, -EYE]), [SKY_R, -EYE], ...RISE.slice(1).map((a) => [SKY_R * Math.cos((a * Math.PI) / 180), SKY_R * Math.sin((a * Math.PI) / 180)])];
  const pos = [], index = [];
  for (const [r, y] of rings) {
    for (let k = 0; k <= ROUND; k++) {
      const a = (k / ROUND) * Math.PI * 2;
      pos.push(r * Math.cos(a), y, r * Math.sin(a));
    }
  }
  const n = ROUND + 1;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < ROUND; k++) {
      const a = i * n + k, b = a + 1, c = a + n, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  return geo;
}

/** The view's material: samples the cube map by the direction from the bake point (x mirrored, as a loaded cube map is). */
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    name: 'hub-sky',
    uniforms: { map: { value: null } },
    vertexShader: 'varying vec3 vDir;\nvoid main() {\n  vDir = position;\n  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );\n  gl_Position.z = gl_Position.w * 0.9999;\n}',
    fragmentShader: 'uniform samplerCube map;\nvarying vec3 vDir;\nvoid main() {\n  gl_FragColor = textureCube( map, vec3( -vDir.x, vDir.yz ) );\n  #include <colorspace_fragment>\n}',
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
}

/** The view's mesh on `material`, to be placed at the bake point (hubview.js facePoint) in the realm. */
export function hubSky(material) {
  const mesh = new THREE.Mesh(skyGeometry(), material);
  mesh.name = 'hub-sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.matrixAutoUpdate = false;
  return mesh;
}
