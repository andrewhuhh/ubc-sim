// The weekly check-in (net/checkin.js, ui/phone/checkin.js) wired as main.js wires it, against a stand-in /api/checkin:
// ui=checkin&arg=<case>[.toast]. The phone's home screen (tools/capture-phonehome.js, the resident) with the week's
// widget for a case, after a GET and, where the case pays, a POST; `.toast` puts the phone away and shows what a paid
// visit says on the HUD toast instead. Cases: fresh (Sunday, nothing yet), today (three in a row, today taken), missed
// (two days missed, the sixth and seventh out of reach), best (the fifth just paid), late (a Wednesday start), device
// (another account on this device was paid today), full (no room for the box) and level0 (shown level 0: no widget).
// stats: the slots' states, the line, whether the widget shows and the note.
const CASES = {
  fresh: { view: { taken: 0, today: false, reachable: 7 } },
  today: { view: { taken: 2, today: false, reachable: 7 }, pay: 3 },
  missed: { view: { taken: 2, today: false, reachable: 5 } },
  best: { view: { taken: 4, today: false, reachable: 7 }, pay: 5 },
  late: { view: { taken: 0, today: false, reachable: 4 }, pay: 1 },
  device: { view: { taken: 2, today: false, reachable: 6 }, refuse: 'device' },
  full: { view: { taken: 3, today: false, reachable: 6 }, refuse: 'full' },
  level0: { view: { taken: 0, today: false, reachable: 7, level: false }, refuse: 'level' },
};

export async function checkin(arg = 'best', frames) {
  const [name = 'best', mode] = String(arg).split('.');
  const c = CASES[name];
  if (!c) throw new Error('checkin: no case ' + name);
  const [{ CHECKIN }, { Checkin }, { checkinWidget, checkinNote }] = await Promise.all([import('../src/economy/prices.js'), import('../src/net/checkin.js'), import('../src/ui/phone/checkin.js')]);
  const base = { level: true, visits: CHECKIN.length, day: Date.now() + 3600e3, week: Date.now() + 3 * 86400e3, ...c.view };
  const paid = c.pay && { ...base, taken: c.pay, today: true, got: { visit: c.pay, reward: { ...(CHECKIN[c.pay - 1].c ? { c: CHECKIN[c.pay - 1].c } : {}), ...(CHECKIN[c.pay - 1].box ? { boxes: ['tidewater' + { cloth: '-cloth', style: '', reserve: '-reserve' }[CHECKIN[c.pay - 1].box]] } : {}) } } };
  const real = window.fetch;
  window.fetch = async (url, o) => {
    const p = new URL(url, location.href).pathname;
    if (!p.startsWith('/api/checkin')) return real(url, o);
    const post = (o?.method || 'GET') === 'POST';
    const [status, body] = !post ? [c.view.level === false ? 200 : 200, base] : paid ? [200, paid] : [c.refuse === 'level' ? 403 : 409, { error: c.refuse, ...base }];
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  };
  await (await import('./capture-phonehome.js')).phonehome('resident', frames);
  const phone = window.__phone, notes = [];
  const card = checkinWidget({ relayout: () => phone.relayout() });
  const ck = new Checkin({ playing: () => true, changed: (view, why) => card.draw(view, why), got: (got, view) => notes.push(checkinNote(got, view)) });
  phone.addWidget(card.el);
  await ck.start();
  clearInterval(ck.timer);
  if (c.pay || c.refuse) await ck.claim();
  if (notes.length && mode !== 'toast') phone.notify(notes[0]);
  if (mode === 'toast') {
    const root = document.getElementById('phone');
    root.hidden = true;
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="toast" class="ui-toast"></div></div>');
    const { fillToast } = await import('../src/ui/toast.js');
    const el = document.getElementById('toast');
    fillToast(el, notes[0]?.label ?? '');
    document.getElementById('stage').style.background = 'linear-gradient(#8fb6d9, #c9d8e4 58%, #6d7f5a 58%, #4f5f3f)';
  }
  await new Promise((r) => setTimeout(r, 300));
  await frames(4);
  const slots = [...card.el.querySelectorAll('.ck-slot')].map((s) => s.className.replace('ck-slot ', ''));
  return { shown: !card.el.hidden, slots, line: card.el.querySelector('.ck-line').textContent, note: notes[0]?.label ?? null, why: ck.why };
}
