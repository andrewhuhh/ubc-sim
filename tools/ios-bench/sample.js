import { onStage, stageTimes } from './core/bootclock.js';
import { EDGES, bucket, histPct } from './core/playhist.js';
import { CANVAS_ARM, LEAN, QUALITY } from './core/quality.js';
import { allowLeave } from './core/keyguard.js';
import { iosBrowser } from './net/bootprogress.js';

const run = window.benchRun;
const gaps = new Uint32Array(EDGES.length);
let start = null, frames = 0, work = 0, worst = 0, over50 = 0, tris = 0, calls = 0, uploads = 0;
allowLeave();
Object.assign(run, { sha: document.baseURI.split('/r/')[1].slice(0, 12), browser: iosBrowser(navigator.userAgent), arm: CANVAS_ARM, lean: LEAN, tier: QUALITY.tier, latePrograms: 0 });
onStage((name, at) => {
  run.last = name;
  run.ms = stageTimes();
  if (name === 'finish') {
    run.unlockMs = Math.round(at);
    const resources = performance.getEntriesByType('resource').filter((r) => r.encodedBodySize > 0);
    run.cachedFiles = resources.length ? resources.filter((r) => r.transferSize === 0).length : null;
    run.files = resources.length;
  }
  window.benchSave();
});

export function sample(renderer, prof) {
  if (run.outcome !== 'interrupted') return;
  const info = renderer.info;
  run.latePrograms += prof.shaders;
  if (start == null) {
    start = prof.start;
    run.firstPlayMs = Math.round(start + prof.work);
    run.last = 'play';
    run.programs = info.programs.length;
    run.textures = info.memory.textures;
    run.geometries = info.memory.geometries;
    window.benchSave();
    return;
  }
  const wall = prof.start - start;
  gaps[bucket(prof.gap)]++;
  worst = Math.max(worst, prof.gap);
  if (prof.gap > 50) over50++;
  work += prof.work;
  uploads += prof.tex + prof.buf;
  tris += info.render.triangles;
  calls += info.render.calls;
  frames++;
  if (wall < 30000 || (wall < 60000 && run.last === '30s')) return;
  Object.assign(run, {
    last: wall >= 60000 ? '60s' : '30s', frames, wallMs: Math.round(wall), over50,
    fps: Math.round(1e4 * frames / wall) / 10, meanWorkMs: Math.round(10 * work / frames) / 10,
    p50Ms: Math.round(histPct(gaps, frames, 0.5, worst)), p95Ms: Math.round(histPct(gaps, frames, 0.95, worst)), maxMs: Math.round(worst),
    uploadsKB: Math.round(uploads / 1024), draws: Math.round(calls / frames), triangles: Math.round(tris / frames),
    buffer: renderer.domElement.width + 'x' + renderer.domElement.height,
  });
  if (wall >= 60000) window.benchStop('complete');
  else window.benchSave();
}
