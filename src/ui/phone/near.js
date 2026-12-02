// The Near me app (Tab): players the region says are near you, nearest first, with add-friend and message.
import { ICONS } from './icons.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const fmtDist = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km');
const swatch = (c) => '<i class="ui-swatch"' + (/^#[0-9a-f]{6}$/i.test(c) ? ' style="--c:' + c + '"' : '') + '></i>';
const btn = (act, code, text, extra = '') => '<button type="button" class="ui-btn sm" data-act="' + act + '" data-code="' + esc(code) + '"' + extra + '>' + text + '</button>';

export function nearApp({ mp, social, player, message, toast, tip }) {
  let el = null, timer = 0, html = '';
  const draw = () => {
    const net = mp.net, me = player.pos;
    const rows = [...net.peers.values()].map((p) => ({ p, d: p.state ? Math.hypot(p.state.x - me.x, p.state.z - me.z) : Infinity })).sort((a, b) => a.d - b.d);
    const row = ({ p, d }) => {
      const rel = social.relation(p.code);
      const acts = !p.code || !social.ready || rel === 'blocked' ? '' :
        (rel === 'friend' ? '' : rel === 'outgoing' ? btn('add', p.code, 'Requested', ' disabled') : btn(rel === 'incoming' ? 'accept' : 'add', p.code, rel === 'incoming' ? 'Accept' : 'Add')) +
        btn('message', p.code, 'Message');
      const info = [d < Infinity ? fmtDist(d) : '…', rel === 'friend' ? 'friend' : '', p.away ? 'away' : ''].filter(Boolean).join(' · ');
      return '<li class="ui-row' + (rel === 'friend' ? ' friend' : '') + '">' + swatch(p.look?.topColor) + '<span class="fr-name"><b>' + esc(p.name) + '</b><small>' + info + '</small></span><span class="fr-acts">' + acts + '</span></li>';
    };
    const empty = net.status === 'off' ? 'Multiplayer is off.' : 'Nobody nearby.';
    const next = '<h3 class="ui-h">' + rows.length + ' nearby · ' + esc(mp.code ? 'Private room ' + mp.code : 'World') + '</h3>' +
      (rows.length ? '<ul class="ui-group fr-list">' + rows.map(row).join('') + '</ul>' : '<p class="ph-empty">' + empty + '</p>');
    if (next !== html) el.innerHTML = html = next;
  };
  return {
    id: 'near',
    name: 'Near me',
    icon: ICONS.near,
    color: '#ff9f0a',
    render(root) {
      el = root;
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('button[data-act]');
        if (!b) return;
        const code = b.dataset.code;
        if (b.dataset.act === 'message') return message(code);
        b.disabled = true;
        const err = await social.act(b.dataset.act === 'accept' ? 'accept' : 'add', code);
        if (err) toast(err === 'rate_limited' ? 'Too many requests. Try later.' : "Couldn't send the request", 1800);
        html = '';
        draw();
      });
      social.listen('friends', () => { if (!el.hidden) { html = ''; draw(); } });
    },
    onOpen() {
      html = '';
      draw();
      tip(el);
      clearInterval(timer);
      timer = setInterval(draw, 1000);
    },
    onLeave: () => clearInterval(timer),
  };
}
