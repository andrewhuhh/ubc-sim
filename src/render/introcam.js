import * as THREE from 'three';
import { sunDirection } from './sky.js';
import { YEAR_DAYS } from '../core/gametime.js';
import { heightAt } from '../world/terrain.js';
import { TOUCH } from '../core/quality.js';

/**
 * The title-screen shots: a slow eased orbit around a landmark at golden hour. `at` is the point the camera looks at
 * (x, metres above the ground, z), `from` the heading in radians from it to the camera at the start of the sweep (0 is
 * +x, turning toward +z), `sweep` how far it turns, `r` the radius at both ends (a dolly when they differ), `h` the
 * camera's height above the ground under it. The id matches the still the inline script in index.html picks, which is
 * this shot at the start of its sweep. On a landscape screen the camera turns `shift` (or SHIFT) to the right so the
 * landmark sits left of centre, clear of the phone; the still is cropped toward it on narrow screens.
 */
export const SHOTS = {
  clock: { at: [-666.5, 15, -757.4], from: 3.0, sweep: 0.4, r: [58, 50], h: [4, 7], fov: 48 },
  chan: { at: [-779.5, 9, -1017.1], from: 2.0, sweep: -0.15, r: [80, 74], h: [16, 18], fov: 46, shift: 0.33 },
  fountain: { at: [-602.8, 3, -474.5], from: 1.35, sweep: -0.3, r: [32, 28], h: [3, 4], fov: 50 },
};

const PERIOD = 90, TRIAL = 1.5, SLOW_MS = 40, GOLDEN = 0.075, SEASON = 2.3, SHIFT = 0.18;
/** The ground round a shot's landmark (m) the live view shows at full resolution: its orbit (up to 80 m) and the grass ring past it. */
export const REACH = 128;
const UP = new THREE.Vector3(0, 1, 0);
const mode = new URLSearchParams(location.search).get('backdrop');
const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The evening hour on game day `day` when the sun stands at elevation `e` (its direction's y). */
function goldenHour(day, e) {
  let lo = 12, hi = 23.9;
  for (let i = 0; i < 24; i++) {
    const h = (lo + hi) / 2;
    if (sunDirection(h, day + h / 24).y > e) lo = h;
    else hi = h;
  }
  return (lo + hi) / 2;
}

/**
 * Drives the camera around the session's landmark while the title screen is up, and says when the live view may
 * replace the backdrop still: after warm-up, if a short trial at full frame rate holds SLOW_MS a frame. `?backdrop=live`
 * or `still` forces either. `view` is what the sky, lights and world centre on while the shot runs: a fixed early-fall
 * evening with a clear sky, so the live shot matches its still whatever the game's date and weather.
 */
export class IntroCam {
  constructor({ reveal }) {
    this.shot = mode !== 'still' ? SHOTS[document.documentElement.dataset.shot] || null : null;
    this.reveal = reveal;
    this.t = 0;
    this.trial = null;
    this.live = false;
    if (!this.shot) return;
    const [x, y, z] = this.shot.at;
    this.focus = new THREE.Vector3(x, heightAt(x, z) + y, z);
    this.ground = new THREE.Vector3(x, heightAt(x, z), z);
    this.aim = new THREE.Vector3();
    const day = (SEASON / 4) * YEAR_DAYS;
    this.hour = goldenHour(day, GOLDEN);
    this.view = { focus: this.ground, hour: this.hour, day: day + this.hour / 24, weather: 'clear', season: SEASON, snow: 0 };
  }

  /**
   * Holds the title camera on a fixed view instead of a shot (a bake: activities/hubs/hubview.js): place(camera) poses
   * it each frame, view is what the sky, lights and world centre on. The live view shows at once.
   */
  fixed(view, place) {
    this.shot = { place };
    this.view = view;
  }

  /**
   * Called once play is ready: on a `capable` preset, starts the frame-time trial that decides between the live view
   * and the still. Phones keep the still, and so does a shot whose landmark is outside `near`'s full-resolution cover
   * (world/nearcover.js), which is filled round the player's spawn, not the shot, so play starts with nothing to paint.
   */
  ready(capable, near) {
    if (!this.shot) return;
    if (mode === 'live' || this.shot.place) this.show();
    else if (capable && !TOUCH && near.holds(this.ground.x, this.ground.z, REACH)) this.trial = { left: TRIAL, times: [] };
  }

  /** Where the near ground cover centres while the title is up: a fixed view's focus (a bake), else the player. */
  near(player) {
    return this.shot?.place ? this.view.focus : player;
  }

  /** Whether the frame loop may idle at the background rate: the still covers the world, or the shot has ended. */
  get idle() {
    return !this.live && !this.trial;
  }

  show() {
    this.t = 0;
    this.trial = null;
    this.live = true;
    this.reveal();
  }

  /** Places `camera` on the shot while `on`; returns the view override, or null once the player takes over. */
  update(dt, ms, camera, on) {
    if (!this.shot || !on) {
      this.trial = null;
      this.live = false;
      return null;
    }
    if (this.trial) {
      const tr = this.trial;
      if (tr.last != null) tr.times.push(ms - tr.last);
      tr.last = ms;
      tr.left -= dt;
      if (tr.left <= 0 && tr.times.length > 4) {
        const sorted = tr.times.sort((a, b) => a - b);
        if (sorted[sorted.length >> 1] <= SLOW_MS) this.show();
        else this.trial = null;
      }
    }
    if (this.shot.place) {
      this.shot.place(camera);
      camera.updateMatrixWorld();
      return this.view;
    }
    if (!reduced) this.t += dt;
    const s = this.shot, e = 0.5 - 0.5 * Math.cos((2 * Math.PI * this.t) / PERIOD);
    const a = s.from + s.sweep * e, r = s.r[0] + (s.r[1] - s.r[0]) * e;
    const x = this.ground.x + Math.cos(a) * r, z = this.ground.z + Math.sin(a) * r;
    camera.position.set(x, heightAt(x, z) + s.h[0] + (s.h[1] - s.h[0]) * e, z);
    if (camera.fov !== s.fov) {
      camera.fov = s.fov;
      camera.updateProjectionMatrix();
    }
    this.aim.subVectors(this.focus, camera.position).applyAxisAngle(UP, camera.aspect > 1.2 ? -(s.shift ?? SHIFT) : 0).add(camera.position);
    camera.lookAt(this.aim);
    camera.updateMatrixWorld();
    return this.view;
  }
}
