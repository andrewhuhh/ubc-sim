// The photobooth: the player card's size, the backdrops behind the avatar and the poses it can strike. Pure data, so
// tools can read it. A backdrop names kit tokens (src/ui/kit/tokens.css): the flat colour, and the tag's fill and ink.

/** The card in pixels, and the largest piece of it drawn at once (the size the dressing room's target is warmed at). */
export const CARD_SHOT = { w: 720, h: 900, tile: 288 };

export const BACKDROPS = [
  { id: 'navy', name: 'Navy', bg: '--ui-navy', tag: '--ui-gold', ink: '--ui-navy' },
  { id: 'blue', name: 'Blue', bg: '--ui-ink-blue', tag: '--ui-gold', ink: '--ui-navy' },
  { id: 'gold', name: 'Gold', bg: '--ui-gold', tag: '--ui-navy', ink: '--ui-white' },
  { id: 'paper', name: 'Paper', bg: '--ui-paper', tag: '--ui-navy', ink: '--ui-white' },
  { id: 'indigo', name: 'Indigo', bg: '--ui-app-me', tag: '--ui-gold', ink: '--ui-navy' },
  { id: 'green', name: 'Green', bg: '--ui-ink-green', tag: '--ui-gold', ink: '--ui-navy' },
];

/**
 * Each pose: `stance` lays that stance's keys (player/posedata.js STANCE) over the idle, `wave` starts a wave, `emote` plays that emote
 * (player/emotedata.js); `t` is how many seconds in the shot is taken and `yaw` where the camera stands (0 is the front), `pad` how
 * loosely it frames a pose that reaches out.
 */
export const BOOTH_POSES = [
  { id: 'hero', name: 'Hero', stance: 'hero', t: 1.2, yaw: 0.35 },
  { id: 'relaxed', name: 'Relax', stance: 'relaxed', t: 1.2, yaw: 0.4 },
  { id: 'crossed', name: 'Cross', stance: 'crossed', t: 1.2, yaw: 0.35 },
  { id: 'wave', name: 'Wave', wave: true, t: 0.75, yaw: 0.35 },
  { id: 'cheer', name: 'Cheer', emote: 'cheer', t: 0.75, yaw: 0.3, pad: 0.98 },
  { id: 'point', name: 'Point', emote: 'point', t: 0.9, yaw: 1, pad: 1.02 },
];
