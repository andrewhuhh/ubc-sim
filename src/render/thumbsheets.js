// Baked thumbnail sheets (tools/bake-thumbs.mjs), loaded on demand: a set's index.json once, then each sheet's WebP
// the first time one of its cells is asked for. paint() copies a cell into a canvas with no GPU draw. A missing index,
// sheet or cell (an offline load, a stale bake) just reports false, and the caller renders the thumbnail live. Keeps
// the `keep` latest sheets decoded. Parcels (one sheet per box theme) and the inventory (clothing per theme and wear
// band, other items per category) each have a set.
import { fetchRelease } from '../core/loading.js';

export class ThumbSheets {
  /** index: the set's index.json path (its sheets sit beside it). */
  constructor(index, keep = 2) {
    this.url = index;
    this.dir = index.slice(0, index.lastIndexOf('/') + 1);
    this.keep = keep;
    this.index = null;
    this.sheets = new Map();
  }

  /** Resolves once sheet id's image is decoded or known to be missing. */
  load(id) {
    this.index ??= fetchRelease(this.url, true).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    let s = this.sheets.get(id);
    if (s) {
      this.sheets.delete(id);
      this.sheets.set(id, s);
    } else {
      s = { img: null, cells: null };
      s.ready = this.index.then((index) => {
        const t = index?.v === 2 && index.sheets?.[id];
        if (!t) return;
        return fetchRelease(this.dir + t.file, true).then((r) => (r.ok ? r.blob() : null)).then((b) => b && createImageBitmap(b)).then((img) => {
          if (!img) return;
          if (this.sheets.get(id) !== s) return img.close();
          s.img = img;
          s.cols = index.cols;
          s.size = index.size;
          s.cells = new Map(t.keys.map((k, i) => [k, i]));
        });
      }).catch(() => {}).then(() => { s.done = true; });
      this.sheets.set(id, s);
      for (const [k, old] of this.sheets) {
        if (this.sheets.size <= this.keep) break;
        if (k !== id) {
          old.img?.close();
          this.sheets.delete(k);
        }
      }
    }
    return s.ready;
  }

  /** Whether id's sheet has been asked for and has finished loading (or failed). */
  settled(id) {
    return !!this.sheets.get(id)?.done;
  }

  has(id, key) {
    return !!this.sheets.get(id)?.cells?.has(key);
  }

  /** Draws id's cell key into cv. Returns false when the sheet or the cell isn't there. */
  paint(cv, id, key) {
    const s = this.sheets.get(id), i = s?.cells?.get(key);
    if (i === undefined || !s.img) return false;
    const n = s.size, g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(s.img, (i % s.cols) * n, Math.floor(i / s.cols) * n, n, n, 0, 0, cv.width, cv.height);
    return true;
  }
}
