import { ICONS } from './icons.js';

const A = (href, text) => '<a href="' + href + '" target="_blank" rel="noopener">' + text + '</a>';
const row = (name, by) => '<div class="ui-row"><span>' + name + '</span><small>' + by + '</small></div>';
const OSM = A('https://www.openstreetmap.org/copyright', 'OpenStreetMap');
const HRDEM = A('https://open.canada.ca/data/en/dataset/957782bf-847c-4644-a757-e383c0057995', 'NRCan HRDEM') + ', ' + A('https://open.canada.ca/en/open-government-licence-canada', 'OGL-Canada');

export function aboutApp({ version }) {
  let ver = null;
  return {
    id: 'about',
    name: 'About',
    icon: ICONS.about,
    color: '#636366',
    render(el) {
      el.innerHTML =
        '<p class="ph-about-lead"><b>UBC Simulator</b><small>Unofficial fan project. Not affiliated with UBC.</small></p>' +
        '<h3 class="ui-h">Data</h3><div class="ui-group">' + row('Map data', '© ' + OSM + ' contributors, ODbL') + row('Elevation', HRDEM) + '</div>' +
        '<h3 class="ui-h">Code and assets</h3><div class="ui-group">' +
        row('three.js', 'MIT') + row('Trystero', 'MIT') + row('glsl-studies', 'Gökay Aydoğan, MIT') + row('Hash without Sine', 'David Hoskins, MIT') + row('Voronoi edges', 'Inigo Quilez, MIT') + row('Caveat font', 'OFL') +
        '</div><div class="ui-btns"><a class="ui-btn" href="THIRD_PARTY_NOTICES.md" target="_blank" rel="noopener">Full notices</a></div><p class="ph-about-ver"></p>';
      ver = el.querySelector('.ph-about-ver');
    },
    onOpen() {
      ver.textContent = 'Version ' + version();
    },
  };
}
