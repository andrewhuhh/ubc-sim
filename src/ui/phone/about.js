import { ICONS } from './icons.js';

const A = (href, text) => '<a href="' + href + '" target="_blank" rel="noopener">' + text + '</a>';
const row = (name, by) => '<div class="ui-row"><span>' + name + '</span><small>' + by + '</small></div>';
const OSM = A('https://www.openstreetmap.org/copyright', 'OpenStreetMap');
const HRDEM = A('https://open.canada.ca/data/en/dataset/957782bf-847c-4644-a757-e383c0057995', 'NRCan HRDEM') + ', ' + A('https://open.canada.ca/en/open-government-licence-canada', 'OGL-Canada');

export function aboutApp({ version, toast }) {
  let ver = null;
  return {
    id: 'about',
    parent: 'settings',
    name: 'About',
    icon: ICONS.about,
    render(el) {
      el.innerHTML =
        '<p class="ph-about-lead"><b>UBC Simulator</b><small>Made by andrew. Unofficial fan project, not affiliated with UBC.</small></p>' +
        '<h3 class="ui-h">Contact</h3><div class="ui-group">' + row('X', A('https://x.com/andrwhcom', '@andrwhcom')) + row('Discord', '<button type="button" class="ui-btn link" data-act="discord">andrewhuhh</button>') + '</div>' +
        '<h3 class="ui-h">Data</h3><div class="ui-group">' + row('Map data', '© ' + OSM + ' contributors, ODbL') + row('Elevation', HRDEM) + '</div>' +
        '<h3 class="ui-h">Code and assets</h3><div class="ui-group">' +
        row('three.js', 'MIT') + row('Trystero', 'MIT') + row('glsl-studies', 'Gökay Aydoğan, MIT') + row('Hash without Sine', 'David Hoskins, MIT') + row('Voronoi edges', 'Inigo Quilez, MIT') + row('Caveat font', 'OFL') +
        '</div><div class="ui-btns"><a class="ui-btn" href="https://github.com/andrewhuhh/ubc-sim/blob/main/THIRD_PARTY_NOTICES.md" target="_blank" rel="noopener">Full notices</a></div><p class="ph-about-ver"></p>';
      ver = el.querySelector('.ph-about-ver');
      el.querySelector('[data-act="discord"]').addEventListener('click', () => {
        navigator.clipboard?.writeText('andrewhuhh').then(() => toast('Discord copied', 1200), () => {});
      });
    },
    onOpen() {
      ver.textContent = 'Version ' + version();
    },
  };
}
