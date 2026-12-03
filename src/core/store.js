const PREFIX = 'ubcsim.';

export const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem(PREFIX + k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); } catch {}
  },
  del(k) {
    try { localStorage.removeItem(PREFIX + k); } catch {}
  },
  /** The keys that start with `start`, without the prefix. */
  keys(start) {
    const out = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k?.startsWith(PREFIX + start)) out.push(k.slice(PREFIX.length));
      }
    } catch {}
    return out;
  },
};
