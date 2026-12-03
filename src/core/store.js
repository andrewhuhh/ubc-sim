const PREFIX = 'ubcsim.';
/** The page's localStorage, taken when this module loads (null where reading it throws). */
const ls = (() => {
  try {
    return localStorage;
  } catch {
    return null;
  }
})();

export const store = {
  get(k, d) {
    try {
      const v = ls.getItem(PREFIX + k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try { ls.setItem(PREFIX + k, JSON.stringify(v)); } catch {}
  },
  del(k) {
    try { ls.removeItem(PREFIX + k); } catch {}
  },
  /** The keys that start with `start`, without the prefix. */
  keys(start) {
    const out = [];
    try {
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i);
        if (k?.startsWith(PREFIX + start)) out.push(k.slice(PREFIX.length));
      }
    } catch {}
    return out;
  },
};
