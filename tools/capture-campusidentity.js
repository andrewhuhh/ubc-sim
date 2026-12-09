import { Phone } from '../src/ui/phone/phone.js';
import { profileApp } from '../src/ui/phone/profile.js';
import { TOUCH } from '../src/core/quality.js';
import { starterLook } from '../src/player/look.js';
import { account } from '../src/net/account.js';
import { PROGRAM } from '../src/player/campusidentity.js';

/**
 * A stranger's profile card head (ui/phone/profile.js): a level 8 Dev with a program and standing (staff), a level 8 Dev
 * with no identity (staffbare), a level 8 player with both (player) or with neither (playerbare), or a Dev with an
 * identity and no level (staffnolv), a Dev with a program, standing and she/her (staffpronouns), or a player whose pronouns are
 * Other (playerother). Throws when a badge sits loose on the card, a level chip sits off the avatar, or Other pronouns show.
 */
export async function profileCard(view = 'staff', frames) {
  const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
  document.body.append(root);
  if (TOUCH) for (const el of [document.documentElement, document.body]) el.classList.add('touch');
  const me = { ...starterLook('Sam', () => 0.42), name: 'Sam' }, them = { ...starterLook('Andrew', () => 0.17), name: 'Andrew' };
  const noop = () => {};
  const phone = new Phone({ root, place: 'UBC', name: () => me.name, look: () => me, pov: () => false, buzz: noop, isOut: () => true });
  phone.setStatus('', true);
  const pronouns = { staffpronouns: 'she/her', playerother: 'other' }[view];
  const staff = view.startsWith('staff'), identity = view.endsWith('bare') ? null : { standing: 'alum', program: 'philosophy-ba', ...(pronouns && { pronouns }) };
  account.staff = new Set(staff ? ['ANDREW2'] : []);
  account.contributors = new Set(view.endsWith('contrib') ? ['ANDREW2'] : []);
  const social = { ready: true, code: 'SAMPLE1', listen: noop, friends: new Map(), online: new Map(), relation: () => null,
    player: async () => ({ code: 'ANDREW2', level: view === 'staffnolv' ? undefined : 8, identity, races: [], fish: [] }) };
  account.online = true;
  const profile = profileApp({ social, me: () => me, people: { find: () => null }, safety: { isMuted: () => false, reported: new Set() } });
  phone.addApp(profile);
  profile.show({ code: 'ANDREW2', name: 'Andrew', look: them });
  phone.openApp('profile');
  for (let i = 0; i < 30 && !root.querySelector('.pf-lv, .identity-program'); i++) await frames(2);
  await document.fonts.ready;
  await frames(5);
  const loose = root.querySelector('.pf > .ui-badge') || [...root.querySelectorAll('.pf .ui-badge')].find((c) => /^L(v|evel)\b/.test(c.textContent) !== c.matches('.pf-av > .pf-lv'));
  if (loose) throw new Error('profile chip out of place: ' + loose.textContent);
  const row = [...root.querySelectorAll('.pf > .identity-tags > .ui-badge')].map((c) => c.textContent);
  if (row.some((t) => /^other$/i.test(t)) || (pronouns === 'she/her' && row.indexOf('she/her') !== row.length - (staff ? 2 : 1))) throw new Error('pronouns out of place: ' + row.join(', '));
}

export async function campusIdentity(view = 'join', frames) {
  const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
  document.body.append(root);
  if (TOUCH) for (const el of [document.documentElement, document.body]) el.classList.add('touch');
  const me = { ...starterLook('Sam', () => 0.42), name: 'Sam' };
  const noop = () => {};
  const phone = new Phone({ root, place: 'UBC', name: () => me.name, look: () => me, pov: () => false, buzz: noop, isOut: () => true });
  phone.setStatus('', true);
  if (view === 'join' || view === 'join-chosen' || view === 'search') {
    document.body.classList.add('intro');
    phone.onboard(true);
    phone.rise();
    if (view === 'join-chosen') phone.identityDraft = { standing: 'exchange', program: 'computer-science-ba', pronouns: 'they/them' };
    phone.renderStep(4);
    if (view === 'search') {
      const input = root.querySelector('[role=combobox]');
      input.focus();
      input.value = 'Computer Science';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  } else {
    const program = view === 'long' ? Object.values(PROGRAM).reduce((a, b) => a.name.length > b.name.length ? a : b).id : view === 'joint' ? 'biomedical-engineering-basc' : 'computer-science-bsc';
    const tags = { standing: 'visitor', program, pronouns: 'she/her', chosen: 3, revision: 2, nextChange: view === 'locked' ? Date.now() + 7 * 864e5 : 0 };
    const realFetch = window.fetch;
    window.fetch = (url, options) => new URL(url, location.href).pathname === '/api/identity'
      ? Promise.resolve(Response.json(tags)) : realFetch(url, options);
    const social = { ready: true, code: 'SAMPLE1', listen: noop, friends: new Map(), online: new Map(), relation: () => null,
      player: async () => ({ identity: { standing: tags.standing, program: tags.program, pronouns: tags.pronouns }, races: [], fish: [] }) };
    account.online = true;
    const profile = profileApp({ social, me: () => me, people: { find: () => null }, safety: { isMuted: () => false, reported: new Set() } });
    phone.addApp(profile);
    profile.show(['public', 'joint', 'long'].includes(view) ? { code: 'SAMPLE2', name: 'Robin', look: me } : { self: true });
    phone.openApp('profile');
    await frames(3);
    if (view === 'edit' || view === 'locked') {
      root.querySelector('[data-act="edit"]').click();
      root.querySelector('[data-act="identity"]').click();
      for (let i = 0; i < 30 && !root.querySelector('[data-identity="standing"]'); i++) await frames(2);
      if (!root.querySelector('[data-identity="standing"]') || (view === 'locked') !== root.querySelector('[data-identity="standing"]').disabled) throw new Error('identity editor state not reached');
    }
  }
  await document.fonts.ready;
  await frames(5);
  const tags = root.querySelector('.identity-tags');
  if (tags && [...tags.children].some((n) => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1)) throw new Error('profile tag text overflows');
}
