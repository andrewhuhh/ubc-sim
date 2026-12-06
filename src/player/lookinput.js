// Mouse and touch look: every pointer delta that turns the camera (on foot, riding, driving, aiming, the drone)
// passes through lookDelta with the player's sensitivity and Invert Y (Settings, Controls). Pure: imports nothing.

/** Sensitivity multiplier on the default feel, for the Look and Touch sensitivity sliders. */
export const SENS = { min: 0.1, max: 3, step: 0.05 };

/** A saved sensitivity, clamped to SENS; anything unreadable is the default 1. */
export const sensitivity = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.max(SENS.min, Math.min(SENS.max, Math.round(n / SENS.step) / Math.round(1 / SENS.step))) : 1;
};

/** The slider's readout: 1.0×, 0.25×. */
export const sensLabel = (v) => (Math.round(v * 100) % 10 ? v.toFixed(2) : v.toFixed(1)) + '×';

/** Pointer pixels to camera radians: k is the input's base rate, sens the player's multiplier. Positive dy pitches down unless invertY. */
export function lookDelta(dx, dy, k, sens = 1, invertY = false) {
  const s = k * sens;
  return { yaw: dx * s, pitch: (invertY ? -dy : dy) * s };
}
