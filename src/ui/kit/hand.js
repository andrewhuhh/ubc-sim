import { armLook } from '../../player/look.js';

// The stylized hand (Varsity kit) the notebook and the phone are held with, drawn in the wearer's skin, sleeve and cuff.
const HAND = '<path class="sl" d="M0 320 4 150Q8 122 26 112L58 118Q60 160 66 320Z"/><path class="ss" d="M0 320 4 150Q8 122 26 112L30 113Q16 130 18 320Z"/><path class="cf" d="M24 104 60 110 59 124 21 118Z"/>'
  + '<path class="sk" d="M24 108C21 96 22 86 25 78Q20 70 27 60Q22 50 31 42Q28 30 40 22Q46 13 60 12V110Z"/><path class="sh" d="M24 108C21 96 22 86 25 78Q20 70 27 60Q22 50 31 42Q28 30 40 22L44 22Q34 30 37 42Q30 50 33 60Q28 70 32 78Q30 92 34 109Z"/>'
  + '<path class="sh" d="M31 42Q44 38 60 40V43Q44 41 33 45ZM27 60Q44 56 60 58V61Q44 59 29 63ZM25 78Q44 74 60 76V79Q44 77 27 81Z"/>'
  + '<g transform="translate(52 78) rotate(-38)"><rect class="sk" x="-10" y="-10" width="46" height="20" rx="10"/><rect class="sh" x="-10" y="3" width="46" height="7" rx="3.5"/><ellipse class="nl" cx="27" cy="-2" rx="6.5" ry="5"/></g>';

export const hand = (cls) => '<svg class="ui-hand ' + cls + '" viewBox="0 0 100 220" aria-hidden="true">' + HAND + '</svg>';

export function dressHand(el, look) {
  const a = armLook(look), bare = a.kind !== 'long';
  el.style.setProperty('--hand-skin', a.hand);
  el.style.setProperty('--hand-sleeve', bare ? a.skin : a.sleeve);
  el.style.setProperty('--hand-cuff', bare ? a.skin : a.cuff);
}
