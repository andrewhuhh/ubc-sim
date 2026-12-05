// A state button that undoes itself (kit.css .ui-btn.undo): it reads as the state ("Requested") and offers the undo
// ("Cancel request") on hover or keyboard focus, so a mouse click undoes at once. A tap arms it first ("Cancel?") and a
// second tap within ARM_MS undoes. The armed key lives here so it survives the caller's redraws.
const ARM_MS = 3000;
let armed = null;

const isArmed = (key) => armed?.key === key && performance.now() < armed.until;

/** The button's markup: label is the state, undo the hover label, ask the armed label; attrs go on the button as is. */
export function undoBtn(key, { label, undo, ask }, cls = '', attrs = '') {
  return '<button type="button" class="ui-btn undo' + cls + (isArmed(key) ? ' armed' : '') + '"' + attrs + ' aria-label="' + undo + '">' +
    '<span>' + label + '</span><span aria-hidden="true">' + undo + '</span><span aria-hidden="true">' + ask + '</span></button>';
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
