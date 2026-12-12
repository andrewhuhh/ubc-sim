// The face of a numbered Marketplace print (server/market.js editions): the poster's image on a paper mat with the
// artist's signature and the print's number in the edition under it. A print of your own poster has neither and is
// the image alone (residences/units.js hangPrints).
import { POSTERS } from '../../net/protocol.js';

const W = POSTERS.w, H = POSTERS.h;
/** The mat (px of the POSTERS.w x POSTERS.h face): the image's width, its top margin, and the baseline of the line under it. */
const MAT = { w: 330, top: 16, base: 493, paper: '#fbf7ee', ink: '#1f2a3a' };

/** Fits text into `max` px at the context's font, ending in an ellipsis when cut. */
function fit(g, text, max) {
  let s = [...text];
  if (g.measureText(text).width <= max) return text;
  while (s.length > 1 && g.measureText(s.join('') + '…').width > max) s = s.slice(0, -1);
  return s.join('') + '…';
}

/**
 * Draws `img` onto `canvas` as print `no` of `of` signed `by`: matted, the signature at the lower left and "no / of"
 * at the lower right. With no number it draws the image edge to edge.
 */
export function drawPrint(canvas, img, { no = 0, of = 0, by = '' } = {}) {
  const g = canvas.getContext('2d');
  canvas.width = W;
  canvas.height = H;
  if (!no) return g.drawImage(img, 0, 0, W, H);
  const w = MAT.w, h = Math.round((w * H) / W), x = (W - w) / 2;
  g.fillStyle = MAT.paper;
  g.fillRect(0, 0, W, H);
  g.drawImage(img, x, MAT.top, w, h);
  g.fillStyle = MAT.ink;
  g.textBaseline = 'alphabetic';
  g.font = 'bold 20px system-ui, sans-serif';
  g.textAlign = 'right';
  const num = no + ' / ' + of;
  g.fillText(num, x + w, MAT.base);
  g.font = 'italic 24px Georgia, "Times New Roman", serif';
  g.textAlign = 'left';
  if (by) g.fillText(fit(g, by, w - g.measureText(num).width - 24), x, MAT.base);
}
