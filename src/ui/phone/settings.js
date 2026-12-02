import { ICONS } from './icons.js';

export const settingsApp = ({ sync }) => ({
  id: 'settings',
  name: 'Settings',
  icon: ICONS.settings,
  color: '#8e8e93',
  render(el) {
    const tabs = [...el.querySelectorAll('[data-tab]')];
    for (const tab of tabs) {
      tab.addEventListener('click', () => {
        for (const t of tabs) t.classList.toggle('on', t === tab);
        for (const pane of el.querySelectorAll('[data-pane]')) pane.hidden = pane.dataset.pane !== tab.dataset.tab;
      });
    }
  },
  onOpen: sync,
});
