import * as THREE from 'three';

/**
 * The ray a player aims at things in the world with: the screen centre, or a free cursor that moved in the last
 * few seconds. `ctx` has the `camera` and, once known, the `canvas`.
 */
export class Aim {
  constructor(ctx) {
    this.ctx = ctx;
    this.caster = new THREE.Raycaster();
    this.pointer = null;
    addEventListener('pointermove', (e) => { this.pointer = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  }

  /** A click or tap on the scene while the cursor is free, as { x, y }, or null. It also remembers the point. */
  click(e) {
    if (document.pointerLockElement || e.target.id !== 'scene') return false;
    this.pointer = { x: e.clientX, y: e.clientY, t: performance.now() };
    return true;
  }

  ray(cursor = false) {
    const cam = this.ctx.camera, p = this.pointer;
    if ((cursor || (!document.pointerLockElement && p && performance.now() - p.t < 4000)) && p) {
      const r = this.ctx.canvas?.getBoundingClientRect() ?? { left: 0, top: 0, width: innerWidth, height: innerHeight };
      this.caster.setFromCamera(new THREE.Vector2(((p.x - r.left) / r.width) * 2 - 1, -((p.y - r.top) / r.height) * 2 + 1), cam);
    } else {
      cam.updateMatrixWorld();
      this.caster.ray.origin.setFromMatrixPosition(cam.matrixWorld);
      cam.getWorldDirection(this.caster.ray.direction);
    }
    return this.caster.ray;
  }
}
