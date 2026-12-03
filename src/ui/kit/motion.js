// Shared enter and exit motion for UI built in JS. Durations and curves come from the tokens in
// src/ui/kit/tokens.css, so reduced motion (which zeroes them) applies here too. The same presets
// exist in CSS as .ui-in-* classes in kit.css for UI that only needs to enter.
const PRESETS = {
  fade: { frames: [{ opacity: 0 }, { opacity: 1 }], dur: '--ui-dur-2' },
  rise: { frames: [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], dur: '--ui-dur-3' },
  pop: { frames: [{ opacity: 0, transform: 'scale(0.92)' }, { opacity: 1, transform: 'none' }], dur: '--ui-dur-3', ease: '--ui-ease-spring' },
  slide: { frames: [{ opacity: 0, transform: 'translateX(12px)' }, { opacity: 1, transform: 'none' }], dur: '--ui-dur-3' },
  sheet: { frames: [{ transform: 'translateY(100%)' }, { transform: 'none' }], dur: '--ui-dur-4' },
};

const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const ms = (name) => parseFloat(token(name)) || 0;

function run(el, name, out) {
  const p = PRESETS[name];
  const duration = ms(p.dur) * (out ? 0.75 : 1);
  if (!duration || !el.animate) return Promise.resolve();
  const easing = token(out ? '--ui-ease-in' : p.ease ?? '--ui-ease-out');
  return el.animate(out ? [...p.frames].reverse() : p.frames, { duration, easing, fill: out ? 'forwards' : 'none' }).finished.catch(() => {});
}

export const enter = (el, name = 'rise') => run(el, name, false);

// Plays the preset backwards, runs hide (by default el.hidden = true), then drops the held end frame.
export async function exit(el, name = 'rise', hide = () => { el.hidden = true; }) {
  await run(el, name, true);
  hide();
  el.getAnimations?.().forEach((a) => a.cancel());
}
