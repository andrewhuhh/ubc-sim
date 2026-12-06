// Pure helpers for the poster editor: the undo history, the WebP size loop, text wrapping and colour maths. No DOM, so node can test them.

/** A bounded undo history. `now` is the current state; `undo` steps back to the one before it. */
export class History {
  constructor(limit = 30) {
    this.limit = limit;
    this.past = [];
  }

  reset(state) {
    this.past = [state];
  }

  push(state) {
    this.past.push(state);
    if (this.past.length > this.limit + 1) this.past.shift();
  }

  get now() {
    return this.past[this.past.length - 1];
  }

  get canUndo() {
    return this.past.length > 1;
  }

  undo() {
    if (!this.canUndo) return null;
    this.past.pop();
    return this.now;
  }
}

/**
 * Encodes at falling quality until the result fits.
 * @param {(q: number) => Promise<Blob | null>} encode
 * @returns {Promise<Blob | null>} the first blob at most `max` bytes, or null when even `floor` is too big
 */
export async function encodeWithin(encode, max, { start = 0.85, floor = 0.4, step = 0.05 } = {}) {
  for (let q = start; q >= floor - 1e-9; q -= step) {
    const blob = await encode(Math.round(q * 100) / 100);
    if (!blob) return null;
    if (blob.size <= max) return blob;
  }
  return null;
}

/**
 * Splits text into lines no wider than `width`, keeping its own line breaks and breaking a word that is too long.
 * @param {(s: string) => number} measure
 */
export function wrapLines(text, width, measure) {
  const out = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      if (!word) continue;
      const next = line + word;
      if (measure(next) <= width || !line.trim()) {
        line = next;
      } else {
        out.push(line.trimEnd());
        line = word.trimStart();
      }
      while (measure(line) > width && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && measure(line.slice(0, cut)) > width) cut--;
        out.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}

/** '#rrggbb' from a 3- or 6-digit hex code with or without '#', or null when it isn't one. */
export function parseHex(s) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(s ?? '').trim());
  if (!m) return null;
  const h = m[1].toLowerCase();
  return '#' + (h.length === 3 ? h.replace(/./g, '$&$&') : h);
}

/** { h: 0-360, s: 0-1, v: 0-1 } of a '#rrggbb' colour. */
export function hexToHsv(hex) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
  return { h, s: max ? d / max : 0, v: max };
}

/** '#rrggbb' of an HSV colour (h in degrees, s and v 0-1). */
export function hsvToHex({ h, s, v }) {
  const f = (k) => {
    const x = (k + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(x, 4 - x, 1))));
  };
  return '#' + [f(5), f(3), f(1)].map((c) => c.toString(16).padStart(2, '0')).join('');
}
