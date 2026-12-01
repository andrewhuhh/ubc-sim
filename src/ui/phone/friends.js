import { ICONS } from './icons.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const fmtDist = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km');
const swatch = (c) => '<i class="ui-swatch"' + (/^#[0-9a-f]{6}$/i.test(c) ? ' style="--c:' + c + '"' : '') + '></i>';

export function friendsApp({ mp, player, wave, locate }) {
  let el = null, timer = 0, html = '';
  const draw = () => {
    const net = mp.net, me = player.pos;
    const peers = [...net.peers.values()].sort((a, b) => a.name.localeCompare(b.name));
    const row = (p) => {
      const d = p.state ? Math.hypot(p.state.x - me.x, p.state.z - me.z) : null;
      return '<li class="ui-row">' + swatch(p.look?.topColor) + '<span class="fr-name"><b>' + esc(p.name) + '</b><small>' + (p.away ? 'away' : d != null ? fmtDist(d) + ' away' : 'joining…') + '</small></span>' +
        '<span class="fr-acts"><button type="button" class="ui-btn sm" data-act="wave" data-id="' + esc(p.id) + '">Wave</button>' +
        (d == null ? '' : '<button type="button" class="ui-btn sm" data-act="locate" data-id="' + esc(p.id) + '">Map</button>') + '</span></li>';
    };
    const empty = net.status === 'off' ? 'Multiplayer is off. Turn it on in Settings, under Online.' : 'Nobody else is here yet. Send someone an invite link from Settings, under Online.';
    const next = '<h3 class="ui-h">' + (peers.length + 1) + ' online · ' + esc(mp.code ? 'Private room ' + mp.code : 'World') + '</h3>' +
      '<ul class="ui-group fr-list"><li class="ui-row self">' + swatch(mp.look.topColor) + '<span class="fr-name"><b>' + esc(mp.look.name) + '</b><small>you</small></span></li>' + peers.map(row).join('') + '</ul>' +
      (peers.length ? '' : '<p class="ph-empty">' + empty + '</p>');
    if (next !== html) el.innerHTML = html = next;
  };
  return {
    id: 'friends',
    name: 'Friends',
    icon: ICONS.friends,
    color: '#34c759',
    render(root) {
      el = root;
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-act]');
        const peer = b && mp.net.peers.get(b.dataset.id);
        if (!peer) return;
        if (b.dataset.act === 'wave') wave(peer);
        else locate(peer);
      });
    },
    onOpen() {
      draw();
      clearInterval(timer);
      timer = setInterval(draw, 1000);
    },
    onLeave: () => clearInterval(timer),
  };
}
