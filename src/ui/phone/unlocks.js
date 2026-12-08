// The home tiles an account earns (EARNED in ui/phone/homeplan.js): Decor once it has had a residence (a lease, a bought
// unit or decor it owns), Posters once it has bought or pinned one (the ledger's wallet.posters), drawn a draft, looked
// at a poster up close (grant('posters')) or read the guidebook article that introduces it (watchGuide). Remembered on
// this device (ubcsim.phoneEarned, the earned ids), so a tile never goes away once earned.
import { store } from '../../core/store.js';
import { economy, onEconomy } from '../../net/ledger.js';
import { account, onAccount } from '../../net/account.js';
import { listDrafts } from '../posters/drafts.js';
import { earnedBy, INTRODUCED } from './homeplan.js';

export function phoneUnlocks({ phone }) {
  const got = new Set(store.get('phoneEarned', []));
  const grant = (id) => {
    if (!got.has(id)) {
      got.add(id);
      store.set('phoneEarned', [...got]);
    }
    phone.showApp(id, true);
  };
  const drafts = () => listDrafts(account.id || 'guest').then((d) => d.length && grant('posters'), () => {});
  for (const id of got) phone.showApp(id, true);
  for (const id of earnedBy(economy())) grant(id);
  onEconomy((s) => { for (const id of earnedBy(s)) grant(id); });
  onAccount(drafts);
  drafts();
  /** Earns the tile a guidebook article introduces (homeplan.js INTRODUCED) when the Tips app at el shows it. */
  const watchGuide = (el) => el.addEventListener('guidetopic', (e) => { if (INTRODUCED[e.detail]) grant(INTRODUCED[e.detail]); });
  return { grant, watchGuide };
}
