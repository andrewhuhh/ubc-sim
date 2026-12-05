import { DECOR_PIECES } from '../../activities/residences/decordata.js';
import { decorCap } from '../../activities/residences/decorfit.js';
import { decorPrice } from '../../economy/prices.js';
import { money } from '../../economy/format.js';
import { home, keyOpens, buyDecor } from '../../economy/home.js';
import { onEconomy } from '../../net/ledger.js';
import { icon } from '../kit/icons.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/phone/decor.css', document.baseURI).href;
document.head.append(styles);

const ERR = { funds: 'Not enough on your meal plan', full: 'Your room can\'t take any more', locked: 'Rent a room first' };
/** A piece's swatch: its biggest box's colour, or its bedding's. */
const swatch = (p) => p.colors?.[0] || p.boxes.reduce((a, b) => (b[3] * b[4] * b[5] > a[3] * a[4] * a[5] ? b : a))[6];

/**
 * The Decor app: the furniture catalogue (activities/residences/decordata.js) with each piece's price and how many you own,
 * and Arrange, which starts decorating (activities/residences/decor.js) in your own room. A piece bought in the room goes
 * straight into your hands.
 */
export function decorApp({ decor, units, close, toast, sound }) {
  let el = null;
  const render = () => {
    if (!el) return;
    const h = home(), list = h.decor || [], live = keyOpens(), out = list.filter((e) => e.s != null).length;
    const owned = (id) => list.filter((e) => e.id === id).length;
    el.innerHTML = '<div class="ph-decor">'
      + '<p class="ph-decor-line">' + (live ? out + ' of ' + decorCap(h.unit) + ' out in your room' : h.unit ? 'Renew your lease to decorate' : 'Rent a room to decorate') + '</p>'
      + '<button type="button" class="ph-go" data-act="arrange"' + (units.inside && list.length ? '' : ' disabled') + '>Arrange</button>'
      + '<ul class="ui-items">' + DECOR_PIECES.map((p) => '<li class="ui-item"><span class="ui-item-icon" style="--c:' + swatch(p) + '"></span><span class="ui-item-text"><b>' + p.name + '</b>'
        + (owned(p.id) ? '<small>' + owned(p.id) + ' owned</small>' : '') + '</span><button type="button" class="ui-btn sm" data-act="buy" data-id="' + p.id + '"' + (live ? '' : ' disabled') + '>' + money(decorPrice(p.id)) + '</button></li>').join('')
      + '</ul></div>';
  };
  onEconomy(() => !el?.hidden && render());
  return {
    id: 'decor', name: 'Decor', icon: icon('armchair'), color: '#8a5a3c',
    render(root) {
      el = root;
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b || b.disabled) return;
        if (b.dataset.act === 'arrange') {
          close();
          decor.start();
          return;
        }
        const r = buyDecor(b.dataset.id);
        if (!r.ok) return toast(ERR[r.err] || 'Can\'t buy that now', 2000);
        sound?.chime?.([784, 988]);
        if (!units.inside) return toast('Delivered to your room', 1800);
        close();
        decor.start(r.i);
      });
    },
    onOpen: render,
  };
}
