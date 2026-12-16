import { icon } from '../kit/icons.js';
import { setPhoneShortcut } from './shortcuts.js';

export function shopLink(phone, to, context) {
  const link = document.createElement('button');
  link.type = 'button';
  link.className = 'ph-shop-link';
  link.dataset.link = to;
  link.hidden = true;
  setPhoneShortcut(link, '9');
  link.innerHTML = to === 'shop' ? icon('shopping-bag', 'sm') + 'Shop' : icon('shirt', 'sm') + 'Closet';
  phone.title.parentElement.prepend(link);
  link.addEventListener('click', () => {
    const from = phone.app, direct = phone.direct, scroll = phone.body.scrollTop;
    phone.openApp(to, {
      ...context(),
      back() {
        phone.openApp(from, { resume: true }, direct);
        phone.body.scrollTop = scroll;
        return true;
      },
    });
  });
  return { link, show(on) { link.hidden = !on || !phone.shown(to); } };
}
