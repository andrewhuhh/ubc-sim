// Newsletter photos (AGA-542), isolated. ui=newsphoto&arg=<submit|form|sent|picked|asked|closed>: the Photos app open on
// one photo with its "Submit to newsletter" panel: the button (submit), the caption and consent form (form), Submitted
// with Withdraw (sent), Picked (picked), Withdrawal asked (asked) and closed with its reason (closed, sent 3 this week).
// ui=modphotos&arg=<week|focus|reject|picked|helper|signedout>: the staff gallery (mod/photos.html, ui/modphotos.js) as
// an admin sees this week (week), opened on one photo from its #ops link (focus), Reject pressed (reject), the picked
// tab (picked), as a helper (helper, no Pick) and signed out. Stand-in routes answer; the photos are drawn on canvases.

/** A stand-in campus photo: sky, hills, a lake and a sun, in a palette picked by `n`. */
export function scene(n = 0, w = 640, h = 360) {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d');
  const skies = [['#2f6fd0', '#b9d4ee'], ['#e9775a', '#f6d29b'], ['#1d2b55', '#5b6fa8'], ['#6aa9d9', '#dcebf5']];
  const [top, low] = skies[n % skies.length];
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, top);
  sky.addColorStop(0.65, low);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255, 244, 210, 0.9)';
  g.beginPath();
  g.arc(w * (0.2 + 0.2 * n), h * 0.3, h * 0.08, 0, Math.PI * 2);
  g.fill();
  for (const [y, col] of [[0.62, '#4f7f57'], [0.72, '#3b6b45'], [0.84, '#2c5a76']]) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 16) g.lineTo(x, h * y - 18 * Math.sin(x / 70 + n * 2 + y * 9));
    g.lineTo(w, h);
    g.fill();
  }
  return c;
}

const jsonRes = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export async function newsPhoto(arg = 'submit', frames) {
  localStorage.clear();
  const now = Date.now(), id = '3f9a0c11d2e4b5a6';
  const state = { submit: null, form: null, sent: 'pending', picked: 'picked', asked: 'picked', closed: null }[arg] ?? null;
  const mine = {
    can: arg !== 'closed', ...(arg === 'closed' ? { why: 'week', next: now + 2 * 86400e3 } : {}), left: arg === 'closed' ? 0 : 2,
    photos: state ? [{ id, state, caption: 'Rose Garden at golden hour', week: '2026-12-06', at: now - 3600e3, ...(arg === 'asked' ? { unpick: true } : {}) }] : [],
  };
  const real = window.fetch;
  window.fetch = async (url, o) => (new URL(url, location.href).pathname.startsWith('/api/photos') ? jsonRes(mine) : real(url, o));
  await new Promise((done) => {
    const del = indexedDB.deleteDatabase('ubcsim');
    del.onsuccess = del.onerror = del.onblocked = done;
  });
  const photos = await import('../src/ui/phone/photos.js');
  const big = scene(0, 1280, 720), thumb = scene(0, 240, 135).toDataURL('image/jpeg', 0.8);
  const blob = await new Promise((done) => big.toBlob(done, 'image/jpeg', 0.8));
  await photos.add({ blob, thumb, w: 1280, h: 720, at: now - 3 * 3600e3, where: 'Nitobe Memorial Garden', ...(state ? { nl: id } : {}) });
  const [{ Phone }, { photosApp }, { TOUCH }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/roll.js'), import('../src/core/quality.js')]);
  if (TOUCH) {
    document.documentElement.classList.add('touch');
    document.body.classList.add('touch');
  }
  const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
  document.body.append(root);
  const noop = () => {};
  const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, isOut: () => true, putAway: noop, buzz: noop, play: noop });
  phone.addApp(photosApp());
  phone.openApp('photos');
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  await wait(300);
  root.querySelector('[data-id]')?.click();
  await wait(400);
  if (arg === 'form') {
    root.querySelector('[data-act="nl-open"]')?.click();
    await wait(200);
    const input = root.querySelector('[data-nl="caption"]');
    if (input) input.value = 'Rose Garden at golden hour';
  }
  const pane = root.querySelector('.pr-nl')?.closest('.ph-body, .ph-app, .ph-screen');
  if (pane) pane.scrollTop = pane.scrollHeight;
  await frames(6);
}

export async function modPhotos(arg = 'week', frames) {
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'src/ui/modphotos.css' });
  document.head.append(link);
  await new Promise((done) => (link.onload = link.onerror = done));
  document.documentElement.style.overflow = document.body.style.overflow = 'auto';
  const stage = document.getElementById('stage');
  stage.style.cssText = 'position: static; display: block';
  const app = Object.assign(document.createElement('main'), { id: 'app' });
  stage.append(app);
  const now = Date.now();
  const p = (n, o) => ({ id: n.toString(16).padStart(16, 'a'), week: '2026-12-06', state: 'pending', caption: '', w: 1280, h: 720, why: null, note: null, reviewed_at: null, picked_at: null, created_at: now - n * 47 * 60e3, image: true, unpick: false, by: null, reports: 0, role: null, ...o });
  const photos = [
    p(1, { name: 'Juniper', code: 'JUNI4K2', caption: 'Rose Garden at golden hour' }),
    p(2, { name: 'maya.k', code: 'MAYA7Q1', caption: 'Wreck Beach stairs, all 473 of them' }),
    p(3, { name: 'Koerner Ghost', code: 'KGHO2P8', state: 'picked', caption: 'Library at night', picked_at: now - 600e3, reviewed_at: now - 600e3, by: { name: 'Andrew', code: 'ANDR0W1' } }),
    p(4, { name: 'Priya', code: 'PRIY3N5', state: 'picked', unpick: true, picked_at: now - 900e3, by: { name: 'Andrew', code: 'ANDR0W1' } }),
    p(5, { name: 'Kai', code: 'KAI9X2M', state: 'rejected', why: 'quality', note: 'blurry', caption: 'my bike', by: { name: 'Sam Mod', code: 'MODR8K1' } }),
    p(6, { name: 'Bus 99 Survivor', code: 'B99S4V1', state: 'removed', why: 'inappropriate', image: false, by: { name: 'Sam Mod', code: 'MODR8K1' } }),
  ];
  const picks = photos.filter((x) => x.state === 'picked');
  const meta = { week: '2026-12-06', picked: picks.length, cap: 12, pick: arg !== 'helper' };
  const fetch = async (url) => {
    if (arg === 'signedout') return jsonRes({ error: 'not_found' }, 404);
    const q = new URL(url, location.href).searchParams;
    if (q.has('id')) return jsonRes({ ...meta, photo: photos.find((x) => x.id === q.get('id')) || photos[1] });
    return q.get('tab') === 'picked' ? jsonRes({ ...meta, tab: 'picked', photos: picks }) : jsonRes({ ...meta, tab: 'week', photos });
  };
  const art = photos.map((_, i) => scene(i, 640, 360).toDataURL('image/jpeg', 0.85));
  const { mountPhotoGallery } = await import('../src/ui/modphotos.js');
  const view = mountPhotoGallery(app, arg === 'focus' ? photos[1].id : null, { fetch, image: (id) => art[photos.findIndex((x) => x.id === id)] || art[0] });
  await view.load();
  if (arg === 'picked') {
    app.querySelector('[data-tab="picked"]').click();
    await new Promise((done) => setTimeout(done, 50));
  }
  if (arg === 'reject') app.querySelector('[data-act="reject"]').click();
  await Promise.all([...app.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
  await frames(2);
}
