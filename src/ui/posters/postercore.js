// Pure helpers for the poster editor: the undo history, the WebP size loop and text wrapping. No DOM, so node can test them.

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
