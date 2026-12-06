// The poster editor's colour wheel: a disc picks hue (angle) and saturation (radius), a slider below picks brightness.
import { hexToHsv, hsvToHex } from './postercore.js';

/**
 * @param {(hex: string, done: boolean) => void} onPick called while a drag moves (done false) and once when it ends (done true)
 * @returns {{ el: HTMLElement, set: (hex: string) => void }}
 */
export function colourWheel(onPick) {
  const el = document.createElement('div');
  el.className = 'pw';
  el.innerHTML = '<div class="pw-disc" role="slider" aria-label="Colour"><i class="pw-dim"></i><i class="pw-knob"></i></div>'
    + '<input type="range" class="ui-slider pw-v" min="0" max="100" step="1" aria-label="Brightness">';
  const disc = el.querySelector('.pw-disc'), dim = el.querySelector('.pw-dim'), knob = el.querySelector('.pw-knob'), val = el.querySelector('.pw-v');
  let hsv = { h: 0, s: 0, v: 0 }, drag = null;

  const draw = () => {
    const a = hsv.h * Math.PI / 180;
    knob.style.left = 50 + 50 * hsv.s * Math.cos(a) + '%';
    knob.style.top = 50 + 50 * hsv.s * Math.sin(a) + '%';
    knob.style.background = hsvToHex(hsv);
    dim.style.opacity = String(1 - hsv.v);
    val.style.setProperty('--pw-full', hsvToHex({ ...hsv, v: 1 }));
    val.value = String(Math.round(hsv.v * 100));
  };
  const pick = (done) => {
    draw();
    onPick(hsvToHex(hsv), done);
  };
  const aim = (e) => {
    const r = disc.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    hsv = { ...hsv, h: (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, s: Math.min(1, Math.hypot(dx, dy) / (r.width / 2)) };
  };
  disc.addEventListener('pointerdown', (e) => {
    if (drag !== null || e.button > 0) return;
    e.preventDefault();
    drag = e.pointerId;
    disc.setPointerCapture(e.pointerId);
    if (hsv.v < 0.15) hsv.v = 1;
    aim(e);
    pick(false);
  });
  disc.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag) return;
    aim(e);
    pick(false);
  });
  const end = (e) => {
    if (e.pointerId !== drag) return;
    drag = null;
    pick(true);
  };
  disc.addEventListener('pointerup', end);
  disc.addEventListener('pointercancel', end);
  val.addEventListener('input', () => {
    hsv.v = val.value / 100;
    pick(false);
  });
  val.addEventListener('change', () => pick(true));

  return {
    el,
    set(hex) {
      const next = hexToHsv(hex);
      hsv = { h: next.s && next.v ? next.h : hsv.h, s: next.v ? next.s : hsv.s, v: next.v };
      draw();
    },
  };
}
