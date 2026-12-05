import { POSTERS } from '../../net/protocol.js';
import { account } from '../../net/account.js';
import { icon } from '../kit/icons.js';

/** The Posters app: how many you hold and have up, and Make a poster (activities/posters/posters.js begin). */
export function postersApp({ posters, phone, close }) {
  let el = null;
  const render = () => {
    const me = posters.mine;
    const verified = me ? me.verified : !!account.email;
    el.innerHTML = '<div class="ph-posters">'
      + '<b class="ph-posters-n">' + (me ? me.left : '-') + '</b><p class="ph-posters-line">posters left</p>'
      + (me ? '<p class="ph-posters-line">' + me.live + ' of ' + POSTERS.live + ' up</p>' : '')
      + (verified ? '<button type="button" class="ph-go" data-make' + (me && me.left > 0 && me.live < POSTERS.live ? '' : ' disabled') + '>Make a poster</button>'
        : '<p class="ph-posters-line">Add an email to pin posters</p><button type="button" class="ph-go" data-email>Add email</button>')
      + '</div>';
  };
  return {
    id: 'posters', name: 'Posters', icon: icon('image'), color: '#b5482f',
    render(root) {
      el = root;
      render();
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b || b.disabled) return;
        if ('email' in b.dataset) return phone.openApp('settings', 'account');
        if (!('make' in b.dataset)) return;
        close();
        posters.begin();
      });
    },
    onOpen: () => {
      render();
      posters.refresh(true).then(() => el && render());
    },
  };
}
