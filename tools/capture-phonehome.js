// Phone home-screen consolidation mocks (AGA-361): ui=phonehome&arg=<persona>.<before|after>[.<view>]. persona: new (fresh
// account), resident (a residence, posters, the Transcript revealed, friends, a request, unread and a pending transfer) or
// staff (a moderator with a residence and the Transcript). view: home (default), friends, near, party, people, settings,
// about, me, transcript, camera, photos, bank. before registers the apps as main.js does today; after as the prototype.
export async function phonehome(arg = 'new.before', frames) {
  const [persona, mode, view = 'home'] = String(arg).split('.');
  const after = mode === 'after', resident = persona !== 'new', staff = persona === 'staff', social1 = persona === 'resident';
  localStorage.clear();
  const [{ fresh }, { store }, { HOME }] = await Promise.all([import('../src/economy/actions.js'), import('../src/core/store.js'), import('../src/economy/prices.js')]);
  const until = Date.now() + 3 * HOME.week;
  const home = resident ? { ...fresh().home, unit: 'brock', since: until - 4 * HOME.week, until } : fresh().home;
  store.set('ledger.base', { ...fresh(), wallet: { cents: resident ? 9120 : 1500, owned: [] }, home });
  const { TOUCH } = await import('../src/core/quality.js');
  if (TOUCH) { document.documentElement.classList.add('touch'); document.body.classList.add('touch'); }
  const [{ Phone }, { ICONS }, { icon }, { nearApp }, { profileApp }, { friendsApp }, { partyApp }, { settingsApp }, { aboutApp }, { transcriptApp }, { photosApp }, { add }, { starterLook }, { account }, { weatherAt }, tsd] = await Promise.all([
    import('../src/ui/phone/phone.js'), import('../src/ui/phone/icons.js'), import('../src/ui/kit/icons.js'), import('../src/ui/phone/near.js'), import('../src/ui/phone/profile.js'),
    import('../src/ui/phone/friends.js'), import('../src/ui/phone/party.js'), import('../src/ui/phone/settings.js'), import('../src/ui/phone/about.js'), import('../src/ui/phone/transcript.js'),
    import('../src/ui/phone/roll.js'), import('../src/ui/phone/photos.js'), import('../src/player/look.js'), import('../src/net/account.js'), import('../src/core/gametime.js'), import('../src/activities/transcript/transcriptdata.js')]);
  let seed = 7;
  const rng = () => ((seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296;
  const NAMES = ['Thunderbird_22', 'maya.k', 'Koerner Ghost', 'Arjun', 'wreckbeach', 'Sophie L', 'nitobe_fan', 'Jordan', 'Bus 99 Survivor', 'Priya', 'Owen', 'Lena', 'Kai', 'Imogen', 'Dev', 'Aiyana'];
  const players = NAMES.map((name, i) => ({ code: 'CODE' + String(i).padStart(3, '0'), name, look: starterLook(name, rng), x: (i < 8 ? 6 : 140) + i * 9, z: 4, mode: ['walk', 'sit', 'ride', 'swim'][i % 4] }));
  const friendSet = new Set(resident ? players.slice(0, 3).map((p) => p.code) : []);
  const me = { ...starterLook(staff ? 'Moe' : resident ? 'Andrew' : 'Sam', rng), name: staff ? 'Moe' : resident ? 'Andrew' : 'Sam' };
  const myCode = staff ? 'MOE2K4Q' : 'ME7Q4KX';
  const now = Date.UTC(2026, 11, 7, 20, 0, 0);
  const passed = tsd.COURSES.filter((c, i) => i % 4 === 0).slice(0, 10).map((c, i) => [c.id, now - (20 - i) * 86400e3]);
  const credits = tsd.creditsOf(passed.map(([id]) => id)), got = new Set(passed.map(([id]) => id));
  const have = Object.fromEntries(tsd.COURSES.filter((c) => !got.has(c.id)).map((c, i) => [c.id, i % 3 ? Math.floor((c.need * (i % 5)) / 5) : 0]));
  const tbody = { revealed: resident, credits, year: tsd.yearOf(credits), alumAt: null, done: passed, fresh: [], have };
  const real = window.fetch;
  window.fetch = async (url, o) => (new URL(url, location.href).pathname.startsWith('/api/transcript') ? new Response(JSON.stringify(tbody), { headers: { 'Content-Type': 'application/json' } }) : real(url, o));
  const card = { code: myCode, standing: resident ? { year: tbody.year } : null, races: [], fish: [], peak: 18425, worth: 17204, flip: 0, wallet: 9120, bio: resident ? 'Koerner at 3am, Wreck Beach by noon' : '', tint: resident ? 'thunderbird' : null, stats: null };
  const listeners = [];
  const incoming = social1 ? [{ code: players[5].code, name: players[5].name, look: players[5].look }] : [];
  const social = {
    code: myCode, ready: true, friends: new Map(players.filter((p) => friendSet.has(p.code)).map((p) => [p.code, { ...p, since: Date.UTC(2026, 10, 3) }])),
    online: new Map(players.filter((p) => friendSet.has(p.code)).map((p) => [p.code, { room: 'ubc', x: p.x, z: p.z }])), incoming, outgoing: [], blocked: [],
    isFriend: (c) => friendSet.has(c), relation: (c) => (c === myCode ? 'self' : friendSet.has(c) ? 'friend' : null),
    name: (c) => players.find((p) => p.code === c)?.name || null, listen: (t, fn) => listeners.push(fn),
    player: async (c) => (c === myCode ? card : { code: c, races: [], fish: [], peak: 0 }),
  };
  account.staff = new Set(staff ? [myCode] : []);
  const peers = new Map(players.slice(0, 8).map((p, i) => [i, { code: p.code, name: p.name, look: p.look, state: { x: p.x, z: p.z, mode: p.mode } }]));
  const rows = new Map(players.slice(8).map((p, i) => [i, { tid: i, code: p.code, name: p.name, look: p.look, x: p.x, z: p.z }]));
  const mp = { code: null, net: { peers, status: 'live', population: players.length + 1 } };
  const list = { rows, summary: null, live: true, fresh: true, listen() {}, watch() {} };
  const find = (c) => { const p = players.find((q) => q.code === c); return p && { ...p, d: Math.hypot(p.x, p.z), here: true, where: null }; };
  const people = { dist: (x, z) => Math.hypot(x, z), find, peer: () => null };
  const party = { id: null, ready: true, canInvite: true, leading: false, size: 0, members: [], call: new Set(), has: () => false, peerOf: () => null,
    invites: new Map(social1 ? [[players[1].code, { name: players[1].name, n: 2 }]] : []), invite() {}, accept() {}, decline() {}, kick() {}, leave() {}, listen() {} };
  const doc = new DOMParser().parseFromString(await (await fetch('index.html')).text(), 'text/html');
  const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
  root.append(doc.querySelector('#phone > [data-app="settings"]'));
  document.body.append(root);
  const noop = () => {};
  const phone = new Phone({ root, place: 'UBC', name: () => me.name, look: () => me, rename: async () => true, setFun: noop, pov: () => false, setPov: noop, spawn: () => '', dressRandom: noop, play: noop, openBag: noop, isOut: () => true, putAway: noop, buzz: noop });
  phone.setClock('2:40 PM', weatherAt(now), '17', 14);
  const stub = (id, name, extra = {}) => ({ id, name, icon: ICONS[id] || icon(extra.glyph || 'circle'), ...extra });
  const profile = profileApp({ social, safety: { isMuted: () => false, reported: new Set() }, flip: { busy: false }, people, message: noop, call: noop, marks: { pinned: () => false }, ping: noop, toast: noop, done: noop,
    open: (id) => phone.openApp(id), me: () => me, transcript: () => (resident ? tsd.standingLabel({ year: tbody.year }) + ' · ' + credits + ' credits' : null) });
  const near = nearApp({ mp, social, list, people, profile: (code, from) => { profile.show(code ? { code } : { self: true }, from); phone.openApp('profile'); }, message: noop, toast: noop, me: () => me });
  const friends = friendsApp({ social, me: () => me, marks: { pinned: () => false }, message: noop, toast: noop, where: () => ({ room: 'ubc', x: 0, z: 0 }), ping: noop, call: noop, profile: (code, from) => { profile.show(code ? { code } : { self: true }, from); phone.openApp('profile'); } });
  const partyScreen = partyApp({ party, call: { on: false, muted: false }, net: mp.net, social, player: { pos: { x: 0, z: 0 } }, me: () => myCode, look: (c) => players.find((p) => p.code === c)?.look });
  const transcript = transcriptApp({ phone, post: noop });
  for (const p of [['Bike rack', 0, 0], ['Main Mall', 0, 0], ['Wreck Beach', 0, 0]].map(([where], i) => ({ i, where }))) {
    const c = Object.assign(document.createElement('canvas'), { width: 240, height: 160 }), g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 160); grd.addColorStop(0, ['#7fb2e5', '#f2a65a', '#5a7fb0'][p.i]); grd.addColorStop(1, ['#2e6b3f', '#6b4a2e', '#1f3a5f'][p.i]);
    g.fillStyle = grd; g.fillRect(0, 0, 240, 160); g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.arc(70 + p.i * 50, 60, 22, 0, 7); g.fill();
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
    if (resident) await add({ blob, thumb: c.toDataURL('image/jpeg', 0.8), w: 240, h: 160, at: now - (3 - p.i) * 3600e3, where: p.where, x: 0, z: 0 });
  }
  const bankStub = stub('bank', 'Bank', after ? { home: false } : {});
  const reg = {
    settings: () => settingsApp({ sync: noop }), camera: () => stub('camera', 'Camera'), photos: () => photosApp(), map: () => stub('map', 'Map'),
    profile: () => profile, me: () => ({ id: 'me', name: 'My profile', icon: ICONS.me, onOpen: () => { profile.show({ self: true }); phone.openApp('profile'); } }),
    mod: () => stub('mod', after ? 'Moderation' : 'Mod', { glyph: 'shield', hidden: true, ...(after ? { parent: 'settings' } : {}) }),
    near: () => near, friends: () => friends, party: () => partyScreen, messages: () => stub('messages', 'Messages'), bank: () => bankStub, look: () => stub('look', 'Closet'),
    study: () => stub('study', 'Study'), decor: () => stub('decor', 'Decor', { glyph: 'armchair', hidden: after && !resident }), posters: () => stub('posters', 'Posters', { hidden: after && !social1 }),
    derby: () => stub('derby', 'Fish Derby'), news: () => stub('news', 'Newsletter'), courier: () => stub('courier', 'Courier'), transcript: () => transcript,
    about: () => aboutApp({ version: () => '2026.12.07', toast: noop }), tips: () => stub('tips', 'Tips'),
    people: () => ({ id: 'people', name: 'People', icon: ICONS.people || ICONS.friends, tabs: ['friends', 'near', 'party'] }),
  };
  const ORDER = after
    ? ['settings', 'camera', 'photos', 'map', 'people', 'profile', 'me', 'messages', 'look', 'study', 'courier', 'news', 'tips', 'decor', 'posters', 'derby', 'near', 'friends', 'party', 'bank', 'mod', 'transcript', 'about']
    : ['look', 'settings', 'camera', 'photos', 'map', 'profile', 'me', 'mod', 'near', 'friends', 'party', 'messages', 'bank', '>look', 'study', 'decor', 'posters', 'derby', 'news', 'courier', 'transcript', 'about', 'tips'];
  for (const id of ORDER) id[0] === '>' ? phone.moveApp(id.slice(1)) : phone.addApp(reg[id]());
  if (staff) phone.showApp('mod', true);
  await transcript.load();
  for (const fn of listeners) fn();
  phone.badge('friends', incoming.length > 0);
  phone.badge('messages', social1);
  phone.badge('bank', social1);
  if (view === 'camera') {
    const { PhoneCamera } = await import('../src/ui/phone/camera.js');
    const cam = new PhoneCamera({ canvas: document.createElement('canvas'), camera: null, drone: { start: noop, stop: noop, reset: noop, fov: 60, edge: 0, roll: 0, dist: 0 }, held: { close: noop }, sound: null, lock: noop, busy: () => false, where: () => ({ name: 'Main Mall', x: 0, z: 0 }), site: () => null, photos: () => phone.openApp('photos') });
    root.hidden = true;
    document.getElementById('stage').style.background = 'linear-gradient(#8fb6d9, #c9d8e4 58%, #6d7f5a 58%, #4f5f3f)';
    cam.open();
    await cam.sync();
    cam.update(2);
  } else if (view === 'home') phone.home();
  else if (view === 'people') phone.openApp(after ? 'people' : 'friends');
  else if (view === 'me' || view === 'transcript') {
    phone.openApp('me');
    if (view === 'transcript') phone.openApp('transcript');
  } else phone.openApp(view);
  for (let i = 0; i < 40 && root.querySelector('canvas[data-face]:not([data-thumb]), canvas[data-cell]:not([data-thumb])'); i++) await frames(4);
  await new Promise((r) => setTimeout(r, 400));
  await frames(4);
}
