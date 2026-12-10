// The staff print review page (mod/print.html, ui/modprint.js), isolated: ui=modprint&arg=<staff|reject|decided|signedout>.
// staff: a pending listing as a mod sees it; reject: Reject pressed (the reasons); decided: a listing another mod already
// approved; signedout: the one line a visitor who isn't signed-in staff gets. A stand-in fetch answers the listing
// route; the art is drawn on a canvas.
export async function modPrint(arg = 'staff', frames) {
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'src/ui/modprint.css' });
  document.head.append(link);
  await new Promise((done) => (link.onload = link.onerror = done));
  document.documentElement.style.overflow = document.body.style.overflow = 'auto';
  const stage = document.getElementById('stage');
  stage.style.cssText = 'position: static; display: block';
  const app = Object.assign(document.createElement('main'), { id: 'app' });
  stage.append(app);
  const art = document.createElement('canvas');
  art.width = 384;
  art.height = 512;
  const g = art.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, '#2f6fd0');
  sky.addColorStop(0.6, '#b9d4ee');
  g.fillStyle = sky;
  g.fillRect(0, 0, 384, 512);
  for (const [y, c] of [[300, '#5c9a5a'], [350, '#3f8a4a'], [410, '#2d7a3c']]) {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(0, 512);
    for (let x = 0; x <= 384; x += 16) g.lineTo(x, y - 40 * Math.sin(x / 60 + y));
    g.lineTo(384, 512);
    g.fill();
  }
  const now = Date.now();
  const print = { id: '9affe1c8fd7b4918', poster: 'p1', c: 500, state: 'pending', why: null, created_at: now - 42 * 60e3, reviewed_at: null, code: 'JUNI4K2', name: 'Juniper', role: null, reports: 1, rejected: 0, others: { pending: 1 }, by: null };
  const listing = arg === 'decided' ? { ...print, state: 'open', reviewed_at: now - 3 * 60e3, by: { name: 'Sam Mod', code: 'MODR8K1' } } : print;
  const fetch = async () => (arg === 'signedout'
    ? new Response(JSON.stringify({ error: 'not_found' }), { status: 404, headers: { 'Content-Type': 'application/json' } })
    : new Response(JSON.stringify({ print: listing }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  const { mountPrintReview } = await import('../src/ui/modprint.js');
  const view = mountPrintReview(app, print.id, { fetch, art: () => art.toDataURL() });
  await view.load();
  if (arg === 'reject') app.querySelector('[data-act="reject"]').click();
  await Promise.all([...app.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
  await frames(2);
}
