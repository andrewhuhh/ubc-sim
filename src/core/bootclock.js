// Every load's coarse boot stages, cheap enough to run always: one performance.now() per stage end. Stage ends come
// from the bootMark/bootFrame names in core/bootperf.js (MARK_STAGE), the shell (shell, name) and loaded() (finish).
// A stage's time is the wall time from the previous stage's end to its own, so the stages add up to the load. The
// beacon (net/bootbeacon.js) reports them and the loader (ui/loader.js) turns them into progress and an estimate.
import { BOOT } from '../net/protocol.js';

/** In boot order. shell: page, styles and the shell module; name: the name step (0 when it isn't asked); code: the game's
 * modules after the name; start: renderer, baked textures, avatar; data: the campus tiles and terrain; terrain: prepared
 * data and the terrain mesh; world: the rest of the world build; interiors: physics, colliders, interiors, sky, map;
 * systems: every activity and UI system; link: the warm-up's programs compiled and linked; warm: the rest of the warm-up
 * (the forced draw of everything, where ANGLE D3D11 builds its draw-time variants, and the look previews); frame: the first frames; finish: settle, the late warm-up. */
export const STAGES = BOOT.stages;
const MARK_STAGE = { code: 'code', startup: 'start', 'fetch+parse': 'data', terrain: 'terrain', pois: 'world', 'map image': 'interiors', systems: 'systems', link: 'link', 'first frame': 'warm', shaders: 'frame' };

const ends = {}, subs = [];
let part = 0;
let hidden = 0, hiddenAt = typeof document !== 'undefined' && document.hidden ? 0 : -1;
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (ends.finish != null) return;
    if (document.hidden) hiddenAt = performance.now();
    else if (hiddenAt >= 0) hidden += performance.now() - hiddenAt, hiddenAt = -1;
  });
}

/** Ends a stage (once) and every earlier stage that never ended, at time t (ms since navigation start). */
export function stageEnd(stage, t = performance.now()) {
  const i = STAGES.indexOf(stage);
  if (i < 0 || ends[stage] != null) return;
  for (let j = 0; j <= i; j++) ends[STAGES[j]] ??= t;
  part = 0;
  for (const f of subs) f(stage, t);
}

/** Ends the stage a bootMark/bootFrame name closes, if any. */
export const markStage = (name, t) => MARK_STAGE[name] && stageEnd(MARK_STAGE[name], t);

/** Sets how far the current stage is, 0 to 1, where a step can count its own work; it never goes back within a stage. */
export function setPart(p) {
  part = Math.max(part, Math.min(1, p));
}

/** How far the current stage is by its own count, 0 when it doesn't count. */
export const stagePart = () => part;

/** Calls f(stage, t) at each stage end from now on. */
export const onStage = (f) => subs.push(f);

/** The first stage that hasn't ended, or null once loaded. */
export const currentStage = () => STAGES.find((s) => ends[s] == null) ?? null;

/** The end time of a stage, or null. */
export const stageAt = (stage) => ends[stage] ?? null;

/** { stage: ms } for every ended stage. */
export function stageTimes() {
  const out = {};
  let prev = 0;
  for (const s of STAGES) {
    if (ends[s] == null) break;
    out[s] = Math.max(0, Math.round(ends[s] - prev));
    prev = ends[s];
  }
  return out;
}

/** Ms the page spent hidden while loading. */
export const hiddenMs = () => Math.round(hidden + (hiddenAt >= 0 ? performance.now() - hiddenAt : 0));
