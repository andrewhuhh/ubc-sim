const KEY = 'ubcsim.stats';
const subs = new Set();
let data = {};
try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && typeof v === 'object') data = v; } catch {}
let timer = 0;

function save() {
  clearTimeout(timer);
  timer = 0;
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {}
}

function changed(key) {
  if (!timer) timer = setTimeout(save, 2000);
  for (const fn of subs) fn(key, data[key]);
}

export function stat(key, n = 1) {
  if (!(n > 0)) return;
  data[key] = (data[key] || 0) + n;
  changed(key);
}

export function best(key, v) {
  if (!(v > (data[key] ?? -Infinity))) return;
  data[key] = v;
  changed(key);
}

export const stats = () => data;
export const onStat = (fn) => subs.add(fn);
addEventListener('pagehide', save);
