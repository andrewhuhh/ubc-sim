// The "Fare paid" status chip: shows while the bus pass (economy/prices.js FARE) is live, with the real time left.
import { icon } from './kit/icons.js';
import { passUntil } from '../economy/wallet.js';
import { now, formatDuration } from '../core/realtime.js';

export function fareChip(host) {
  const el = document.createElement('div');
  el.id = 'fare-chip';
  el.className = 'ui-chip sm';
  el.hidden = true;
  el.innerHTML = icon('bus') + '<span>Fare paid</span><b></b>';
  host.append(el);
  const time = el.querySelector('b');
  const tick = () => {
    const left = passUntil() - now();
    el.hidden = left <= 0;
    if (left > 0) time.textContent = formatDuration(left, Math.ceil);
  };
  tick();
  setInterval(tick, 1000);
}
