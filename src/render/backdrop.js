// The Closet's backdrop: a flat coloured wall dropped behind your own avatar while you dress, so the look reads the
// way a portrait does. It is one quad that stands behind the avatar as seen from the camera and turns with it. Client
// only, as the ring light is: peers never see it. Its material has the same program parameters as the ground-slam
// ring (player/traverse.js), which the loader already warms, so it adds no program.
import * as THREE from 'three';

/** The wall's size in metres, how far behind the avatar it stands, how far it sinks below the feet, and its fade (1/s). */
const WALL = { w: 16, h: 9, back: 2.6, sink: 1.5, ease: 8 };

export class Backdrop {
  constructor(scene) {
    this.material = new THREE.MeshBasicMaterial({ color: '#002145', transparent: true, opacity: 0, side: THREE.DoubleSide });
    this.material.userData.plain = true;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(WALL.w, WALL.h).translate(0, WALL.h / 2 - WALL.sink, 0), this.material);
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
    this.on = false;
    this.k = 0;
    scene.add(this.mesh);
  }

  /** Shows the wall in color (any THREE colour value), or takes it away with null. */
  set(color) {
    this.on = color != null;
    if (this.on) this.material.color.set(color);
  }

  /** Stands the wall behind at (the avatar's feet) as camera sees it; call every frame. */
  update(dt, camera, at) {
    this.k += ((this.on ? 1 : 0) - this.k) * (1 - Math.exp(-WALL.ease * dt));
    if (this.k < 0.004 && !this.on) this.k = 0;
    this.mesh.visible = this.k > 0;
    if (!this.mesh.visible) return;
    this.material.opacity = this.k > 0.996 ? 1 : this.k;
    const dx = at.x - camera.position.x, dz = at.z - camera.position.z, d = Math.hypot(dx, dz) || 1;
    this.mesh.position.set(at.x + (dx / d) * WALL.back, at.y, at.z + (dz / d) * WALL.back);
    this.mesh.rotation.y = Math.atan2(-dx, -dz);
  }
}
