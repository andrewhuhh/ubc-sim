// A state button that undoes itself (kit.css .ui-btn.undo): it reads as the state ("Requested") and offers the undo
// ("Cancel request") on hover or keyboard focus, so a mouse click undoes at once. A tap arms it first and a
// second tap within ARM_MS undoes. The armed key lives here so it survives the caller's redraws.
import { CONFIRM } from './confirm.js';

const ARM_MS = 3000;
let armed = null;

const isArmed = (key) => armed?.key === key && performance.now() < armed.until;

/** The button's markup: label is the state, undo the hover label; attrs go on the button as is. */
export function undoBtn(key, { label, undo }, cls = '', attrs = '') {
  if (isArmed(key)) return '<button type="button" class="ui-btn undo armed' + cls + '"' + attrs + ' aria-description="' + undo + '">' + CONFIRM + '</button>';
  return '<button type="button" class="ui-btn undo' + cls + '"' + attrs + ' aria-label="' + undo + '">' +
    '<span>' + label + '</span><span aria-hidden="true">' + undo + '</span></button>';
}

/** For a click on an undo button: true when it should undo now, false when this tap only armed it (redraw to show it). */
export function confirmUndo(key, e) {
  const touch = e.pointerType ? e.pointerType !== 'mouse' : matchMedia('(hover: none)').matches;
  if (!touch || isArmed(key)) {
    armed = null;
    return true;
  }
  armed = { key, until: performance.now() + ARM_MS };
  return false;
}
