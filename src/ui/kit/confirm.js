export const CONFIRM = 'Click to confirm';

export function guardRepeat(e) {
  if (e.key === 'Enter' && e.repeat) e.preventDefault();
}
