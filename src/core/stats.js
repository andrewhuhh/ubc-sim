import { saves } from '../net/saves.js';

const subs = new Set();
const load = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
let data = load(saves.get('stats'));
let timer = 0;

function save() {
  clearTimeout(timer);
  timer = 0;
  saves.set('stats', data);
}

function changed(key) {
  if (!timer) timer = setTimeout(save, 2000);
  for (const fn of subs) fn(key, data[key]);
}

saves.onReplace('stats', (v) => {
  clearTimeout(timer);
  timer = 0;
  data = load(v);
  for (const fn of subs) fn(null, undefined);
});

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
addEventListener('pagehide', () => { if (timer) save(); });
