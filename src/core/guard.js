import { note } from './diag.js';

const told = new Set();

/** Notes a subsystem's error once, so a system that throws every frame doesn't flood the log. */
export function report(name, err) {
  if (told.has(name)) return;
  told.add(name);
  note('error', name + ' threw: ' + (err instanceof Error ? err.stack || err.name + ': ' + err.message : String(err)).slice(0, 800));
}

/** Wraps each system's update so a throw skips that system for the frame instead of ending the frame loop. */
export function guardUpdates(systems, method = 'update') {
  for (const [name, sys] of Object.entries(systems)) {
    const fn = sys?.[method];
    if (typeof fn !== 'function' || !Object.isExtensible(sys)) continue;
    sys[method] = function (...args) {
      try {
        return fn.apply(this, args);
      } catch (err) {
        report(name + '.' + method, err);
      }
    };
  }
}

/** The frame callback, rescheduled when a frame throws past every guard so the loop never stops for good. */
export function keepAlive(frame) {
  const loop = (now) => {
    try {
      frame(now);
    } catch (err) {
      report('frame', err);
      requestAnimationFrame(loop);
    }
  };
  return loop;
}
