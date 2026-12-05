// Bakes a poster's weathering into its texture: fresh paper on day one, then fading, yellowing, stains, creases and
// torn corners as it nears the end of its week. Each poster tears the same way every time (seeded by its id).
import { POSTERS } from '../../net/protocol.js';

const W = POSTERS.w, H = POSTERS.h;

/** A small deterministic random sequence from a string. */
export function seeded(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** How worn a poster is, 0 when pinned to 1 when it expires. */
export const wearOf = (at, exp, now) => Math.max(0, Math.min(1, (now - at) / Math.max(1, exp - at)));

/** The paper tint a far sheet takes at a wear, as [r, g, b] 0..1: off-white going to faded yellow-grey. */
export const sheetTint = (wear) => [0.95 - 0.12 * wear, 0.93 - 0.14 * wear, 0.88 - 0.24 * wear];

/** A jagged tear across a corner: points from one edge to the other, cut out of the sheet. */
function tear(g, r, cx, cy, sx, sy, size) {
  g.beginPath();
  g.moveTo(cx, cy);
  g.lineTo(cx + sx * size, cy);
  const n = 5;
  for (let i = 1; i < n; i++) {
    const t = i / n, j = (r() - 0.5) * size * 0.35;
    g.lineTo(cx + sx * size * (1 - t) + sx * j, cy + sy * size * t + sy * j);
  }
  g.lineTo(cx, cy + sy * size);
  g.closePath();
  g.fill();
}

/**
 * Draws `img` (the poster's image) onto `canvas` (POSTERS.w x POSTERS.h) worn to `wear` (0..1), with the two pins
 * that hold it at the top corners. Transparent pixels are torn away (the material's alphaTest drops them).
 */
export function bakeWear(canvas, img, wear, id) {
  const g = canvas.getContext('2d'), r = seeded(id);
  canvas.width = W;
  canvas.height = H;
  g.clearRect(0, 0, W, H);
  g.drawImage(img, 0, 0, W, H);
  if (wear > 0.05) {
    g.globalCompositeOperation = 'saturation';
    g.fillStyle = 'rgba(128, 128, 128, ' + (0.55 * wear).toFixed(3) + ')';
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = 'rgba(236, 214, 160, ' + (0.6 * wear).toFixed(3) + ')';
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'screen';
    g.fillStyle = 'rgba(200, 196, 186, ' + (0.28 * wear).toFixed(3) + ')';
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'multiply';
    for (let i = 0, n = Math.round(10 * wear); i < n; i++) {
      const x = r() * W, y = r() * H, s = 12 + r() * 50 * wear;
      const grad = g.createRadialGradient(x, y, 0, x, y, s);
      grad.addColorStop(0, 'rgba(170, 140, 90, ' + (0.35 * wear).toFixed(3) + ')');
      grad.addColorStop(1, 'rgba(170, 140, 90, 0)');
      g.fillStyle = grad;
      g.fillRect(x - s, y - s, 2 * s, 2 * s);
    }
    g.globalCompositeOperation = 'source-over';
    for (let i = 0, n = Math.round(4 * wear); i < n; i++) {
      const vertical = r() < 0.5, at = (0.25 + r() * 0.5) * (vertical ? W : H);
      for (const [shade, off] of [['rgba(60, 50, 40, 0.18)', 0], ['rgba(255, 255, 255, 0.22)', 1.5]]) {
        g.strokeStyle = shade;
        g.lineWidth = 1.5;
        g.beginPath();
        let x = vertical ? at + off : 0, y = vertical ? 0 : at + off;
        g.moveTo(x, y);
        for (let k = 1; k <= 8; k++) {
          const t = k / 8, j = (r() - 0.5) * 6;
          if (vertical) g.lineTo(at + off + j, t * H); else g.lineTo(t * W, at + off + j);
        }
        g.stroke();
      }
    }
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000';
    const corners = [[0, H, 1, -1], [W, H, -1, -1]];
    corners.forEach(([cx, cy, sx, sy], i) => {
      if (i < 2 && r() < wear * 1.2 - 0.15) tear(g, r, cx, cy, sx, sy, (0.08 + r() * 0.22 * wear) * W);
    });
    for (let i = 0, n = Math.round(14 * wear * wear); i < n; i++) {
      const side = Math.floor(r() * 3), t = 0.1 + r() * 0.8, s = 4 + r() * 16 * wear;
      const x = side === 0 ? 0 : side === 1 ? W : t * W, y = side === 2 ? H : t * H;
      g.beginPath();
      g.arc(x, y, s, 0, Math.PI * 2);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }
  const pins = [[22, 20, '#c8312a'], [W - 22, 20, '#2f6bb3']];
  for (const [x, y, c] of pins) {
    g.fillStyle = 'rgba(0, 0, 0, 0.3)';
    g.beginPath();
    g.arc(x + 2, y + 3, 7, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, y, 7, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255, 255, 255, 0.55)';
    g.beginPath();
    g.arc(x - 2, y - 2, 2.2, 0, Math.PI * 2);
    g.fill();
  }
  return canvas;
}
