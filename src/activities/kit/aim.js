import * as THREE from 'three';

const TAP = 12, TAP_MS = 400, TAP_LIVE = 2000, SLOP = 56;
const scene = (e) => e.target?.id === 'scene' || !!e.target?.classList?.contains('t-zone');

/** How far a world point lies off a ray, as the tangent of the angle between them; Infinity behind or under 0.3 m ahead. */
export function off(ray, p) {
  const x = p.x - ray.origin.x, y = p.y - ray.origin.y, z = p.z - ray.origin.z;
  const along = x * ray.direction.x + y * ray.direction.y + z * ray.direction.z;
  return along < 0.3 ? Infinity : Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along)) / along;
}

/**
 * The ray a player aims at things in the world with: the screen centre, or a free cursor that moved in the last
 * few seconds. A finger on touch is not a cursor: a tap on the scene picks instead, and what it picked holds (focus()).
 * `ctx` has the `camera` and, once known, the `canvas`.
 */
export class Aim {
  constructor(ctx) {
    this.ctx = ctx;
    this.caster = new THREE.Raycaster();
    this.pointer = null;
    this.tap = null;
    this.held = null;
    const downs = new Map();
    addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') this.pointer = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && scene(e)) downs.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp }); });
    addEventListener('pointerup', (e) => {
      const d = downs.get(e.pointerId);
      downs.delete(e.pointerId);
      if (d && e.timeStamp - d.t < TAP_MS && Math.hypot(e.clientX - d.x, e.clientY - d.y) < TAP) this.tap = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    });
    addEventListener('pointercancel', (e) => downs.delete(e.pointerId));
  }

  /** A click or tap on the scene while the cursor is free, as { x, y }, or null. It also remembers the point. */
  click(e) {
    if (document.pointerLockElement || e.target.id !== 'scene') return false;
    this.pointer = { x: e.clientX, y: e.clientY, t: performance.now() };
    return true;
  }

  ray(cursor = false) {
    const p = this.pointer;
    if (p && (cursor || (!document.pointerLockElement && performance.now() - p.t < 4000))) return this.through(p);
    const cam = this.ctx.camera;
    cam.updateMatrixWorld();
    this.caster.ray.origin.setFromMatrixPosition(cam.matrixWorld);
    cam.getWorldDirection(this.caster.ray.direction);
    return this.caster.ray;
  }

  /** The ray through a point on screen, { x, y } in client pixels. */
  through(p) {
    const r = this.ctx.canvas?.getBoundingClientRect() ?? { left: 0, top: 0, width: innerWidth, height: innerHeight };
    this.caster.setFromCamera(new THREE.Vector2(((p.x - r.left) / r.width) * 2 - 1, -((p.y - r.top) / r.height) * 2 + 1), this.ctx.camera);
    return this.caster.ray;
  }

  /** How far off a thing's anchor a tap may land and still pick it, as a tangent: SLOP CSS pixels at the screen centre. */
  slop() {
    const h = this.ctx.canvas?.clientHeight || innerHeight;
    return (Math.tan(THREE.MathUtils.degToRad(this.ctx.camera.fov) / 2) * 2 * SLOP) / h;
  }

  /**
   * What the player aims at among one place's things this frame: pick(ray), or null for nothing. On touch a tap on the
   * scene picks under the finger with tapped(ray, slop()) instead, and what it picked holds until the next tap or until
   * `place` changes (falsy once the player has left); a tap on nothing lets go.
   */
  focus(place, pick, tapped = pick) {
    const tap = this.tap;
    this.tap = null;
    if (this.held && this.held.place !== place) this.held = null;
    if (!place) return null;
    if (tap && performance.now() - tap.t < TAP_LIVE) {
      const t = tapped(this.through(tap), this.slop());
      this.held = t ? { place, t } : null;
    }
    return this.held ? this.held.t : pick(this.ray());
  }
}
