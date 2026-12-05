import { POSTERS } from '../../net/protocol.js';
import { account } from '../../net/account.js';
import { icon } from '../kit/icons.js';
import { listDrafts, deleteDraft, DRAFTS_MAX } from '../posters/drafts.js';

/**
 * The Posters app: your saved drafts (ui/posters/drafts.js) with Edit, Delete and Place, and New. Drawing needs nothing;
 * Place needs what the server asks (activities/posters/posters.js blocked), and an email links to Settings.
 * open() brings the phone back on this app after the editor closes.
 */
export function postersApp({ posters, phone, close, open }) {
  let el = null, drafts = [], urls = [], armed = null, gen = 0;
  const btn = (act, name, label, id, off = false, cls = 'icon sm') => '<button type="button" class="ui-btn ' + cls + '" data-act="' + act + '"' + (id ? ' data-id="' + id + '"' : '') + ' aria-label="' + label + '" title="' + label + '"' + (off ? ' disabled' : '') + '>' + icon(name, 'sm') + '</button>';
  const render = () => {
    if (!el) return;
    const me = posters.mine, why = posters.blocked();
    for (const u of urls) URL.revokeObjectURL(u);
    urls = drafts.map((d) => URL.createObjectURL(d.image));
    el.innerHTML = '<div class="ph-posters">'
      + (me ? '<p class="ph-posters-line">' + me.left + ' left, ' + me.live + ' of ' + POSTERS.live + ' up</p>' : '')
      + (why === 'email_required' ? '<button type="button" class="ui-btn ph-posters-email" data-act="email">' + icon('mail', 'sm') + '<span>Add email to pin</span></button>' : '')
      + '<button type="button" class="ph-go" data-act="new"' + (drafts.length >= DRAFTS_MAX ? ' disabled' : '') + '>New poster</button>'
      + '<div class="ph-posters-grid">' + drafts.map((d, i) => '<div class="ph-posters-draft"><img src="' + urls[i] + '" alt="">'
        + '<div class="ph-posters-acts">' + btn('edit', 'pencil', 'Edit', d.id)
        + (armed === d.id ? btn('delete', 'trash-2', 'Confirm', d.id, false, 'icon sm danger') : btn('arm', 'trash-2', 'Delete', d.id))
        + btn('place', 'map-pin', 'Place', d.id, !!why) + '</div></div>').join('') + '</div>'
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
    id: 'posters', name: 'Posters', icon: icon('image'), color: '#b5482f',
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
