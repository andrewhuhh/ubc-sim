// Loads the baked thumbnail sheets (sheetdata.js) on demand: the index once, then a theme's WebP when one of its boxes
// is previewed. paint() copies a cell into a canvas with no GPU draw. A missing index, sheet or cell (an offline
// load, a stale bake) just reports false, and the caller renders the thumbnail live. Keeps the KEEP latest sheets decoded.
import { fetchRelease } from '../../core/loading.js';
import { SHEET } from './sheetdata.js';

const KEEP = 2;

export class ThumbSheets {
  constructor() {
    this.index = null;
    this.sheets = new Map();
  }

  /** Resolves once theme's sheet is decoded or known to be missing. */
  load(theme) {
    this.index ??= fetchRelease(SHEET.index, true).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    let s = this.sheets.get(theme);
    if (s) {
      this.sheets.delete(theme);
      this.sheets.set(theme, s);
    } else {
      s = { img: null, cells: null };
      s.ready = this.index.then((index) => {
        const t = index?.v === 1 && index.size === SHEET.size && index.themes?.[theme];
        if (!t) return;
        return fetchRelease(SHEET.dir + t.file, true).then((r) => (r.ok ? r.blob() : null)).then((b) => b && createImageBitmap(b)).then((img) => {
          if (!img) return;
          if (this.sheets.get(theme) !== s) return img.close();
          s.img = img;
          s.cols = index.cols;
          s.cells = new Map(t.keys.map((k, i) => [k, i]));
        });
      }).catch(() => {}).then(() => { s.done = true; });
      this.sheets.set(theme, s);
      for (const [k, old] of this.sheets) {
        if (this.sheets.size <= KEEP) break;
        if (k !== theme) {
          old.img?.close();
          this.sheets.delete(k);
        }
      }
    }
    return s.ready;
  }

  /** Whether theme's sheet has been asked for and has finished loading (or failed). */
  settled(theme) {
    return !!this.sheets.get(theme)?.done;
  }

  has(theme, key) {
    return !!this.sheets.get(theme)?.cells?.has(key);
  }

  /** Draws theme's cell key into cv. Returns false when the sheet or the cell isn't there. */
  paint(cv, theme, key) {
    const s = this.sheets.get(theme), i = s?.cells?.get(key);
    if (i === undefined || !s.img) return false;
    const n = SHEET.size, g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(s.img, (i % s.cols) * n, Math.floor(i / s.cols) * n, n, n, 0, 0, cv.width, cv.height);
    return true;
  }
}
