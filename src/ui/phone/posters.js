import { POSTERS } from '../../net/protocol.js';
import { account, serverNow } from '../../net/account.js';
import { icon } from '../kit/icons.js';
import { CONFIRM } from '../kit/confirm.js';
import { ICONS } from './icons.js';
import { listDrafts, deleteDraft, DRAFTS_MAX } from '../posters/drafts.js';

const soon = (ms) => (ms >= 86400e3 ? Math.floor(ms / 86400e3) + 'd ' + Math.floor((ms % 86400e3) / 3600e3) + 'h' : ms >= 3600e3 ? Math.floor(ms / 3600e3) + 'h' : Math.max(1, Math.ceil(ms / 60e3)) + 'm');

/**
 * The Posters app: your stock (posters in hand, and which of your POSTERS.live slots are up, with when the oldest comes
 * down once all are), your saved drafts (ui/posters/drafts.js) with Edit, Put up and Delete, and New. Drawing needs nothing;
 * Put up needs what the server asks (activities/posters/posters.js blocked), and an email links to Settings.
 * open() brings the phone back on this app after the editor closes.
 */
export function postersApp({ posters, phone, close, open }) {
  let el = null, drafts = [], urls = [], armed = null, gen = 0;
  const act = (a, name, label, id, off = false, cls = '') => '<button type="button" class="ph-pst-act' + cls + '" data-act="' + a + '" data-id="' + id + '" aria-label="' + label + '" title="' + (a === 'delete' ? 'Delete draft' : label) + '"' + (off ? ' disabled' : '') + '>' + icon(name, 'sm') + '<span>' + label + '</span></button>';
  const stock = (me) => {
    const wait = me.live >= POSTERS.live && me.next ? soon(me.next - serverNow()) : '';
    return '<div class="ph-pst-stock">'
      + '<div class="ph-pst-row" role="img" aria-label="' + me.left + ' in hand"><span class="ph-pst-k">In hand</span><span class="ph-pst-pips">'
      + (me.left ? '<i></i>'.repeat(me.left) : '<small>Sold at the Bookstore</small>') + '</span><b>' + me.left + '</b></div>'
      + '<div class="ph-pst-row" role="img" aria-label="' + me.live + ' of ' + POSTERS.live + ' up' + (wait ? ', next slot in ' + wait : '') + '"><span class="ph-pst-k">Up</span><span class="ph-pst-slots">'
      + Array.from({ length: POSTERS.live }, (_, i) => '<i' + (i < me.live ? ' class="on"' : '') + '>' + (i < me.live ? icon('poster', 'sm') : '') + '</i>').join('')
      + (wait ? '<small>' + icon('timer', 'sm') + wait + '</small>' : '') + '</span><b>' + me.live + '/' + POSTERS.live + '</b></div>'
      + '</div>';
  };
  const render = () => {
    if (!el) return;
    const me = posters.mine, why = posters.blocked();
    for (const u of urls) URL.revokeObjectURL(u);
    urls = drafts.map((d) => URL.createObjectURL(d.image));
    el.innerHTML = '<div class="ph-posters">'
      + (me ? stock(me) : '')
      + (why === 'email_required' ? '<button type="button" class="ui-btn ph-posters-email" data-act="email">' + icon('mail', 'sm') + '<span>Add email to pin</span></button>' : '')
      + '<button type="button" class="ph-go" data-act="new"' + (drafts.length >= DRAFTS_MAX ? ' disabled' : '') + '>New poster</button>'
      + '<div class="ph-posters-grid">' + drafts.map((d, i) => '<div class="ph-posters-draft"><img src="' + urls[i] + '" alt="">'
        + '<div class="ph-pst-acts">' + act('edit', 'pencil', 'Edit', d.id) + act('place', 'poster', 'Put up', d.id, !!why)
        + (armed === d.id ? act('delete', 'trash-2', CONFIRM, d.id, false, ' del armed') : act('arm', 'trash-2', 'Delete', d.id, false, ' del')) + '</div></div>').join('') + '</div>'
      + '</div>';
  };
  const load = async () => {
    const n = ++gen, got = await listDrafts(account.id || 'guest').catch(() => []);
    if (n !== gen) return;
    drafts = got;
    render();
  };
  const edit = async (draft) => {
    close();
    await posters.make(draft);
    open();
  };
  return {
    id: 'posters', name: 'Posters', icon: ICONS.posters,
    render(root) {
      el = root;
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('button');
        if (!b || b.disabled) return;
        const act = b.dataset.act, draft = drafts.find((d) => d.id === b.dataset.id);
        if (act !== 'arm') armed = null;
        if (act === 'email') return phone.openApp('settings', 'account');
        if (act === 'new') return edit(null);
        if (!draft) return render();
        if (act === 'edit') return edit(draft);
        if (act === 'arm') return (armed = draft.id), render();
        if (act === 'delete') return deleteDraft(draft.id).catch(() => {}).then(load);
        if (act === 'place') {
          close();
          posters.place(draft);
        }
      });
    },
    onOpen: () => {
      armed = null;
      load();
      posters.refresh(true).then(render);
    },
  };
}
