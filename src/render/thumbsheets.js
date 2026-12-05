// Baked thumbnail sheets (tools/bake-thumbs.mjs), loaded on demand: a set's index.json once, then each sheet's WebP
// the first time one of its cells is asked for. paint() copies a cell into a canvas with no GPU draw. A missing index,
// sheet or cell (an offline load, a stale bake) reports false, and the caller draws placeholder(): screens never render
// a baked kind live. Keeps the `keep` latest sheets decoded. Parcels (one sheet per box theme) and the inventory
// (clothing per theme and wear band, other items per category, each also at detail size) each have a set; sheets()
// shares one loader per set between screens.
import { fetchRelease } from '../core/loading.js';

const SHARED = new Map(), MISSING = new Set();

/** The shared loader for a set's index. */
export function sheets(index, keep = 2) {
  let s = SHARED.get(index);
  if (!s) SHARED.set(index, (s = new ThumbSheets(index, keep)));
  s.keep = Math.max(s.keep, keep);
  return s;
}

/** A neutral stand-in for a cell no sheet has (logged once per key, so a stale bake shows up). */
export function placeholder(cv, key) {
  const g = cv.getContext('2d'), w = cv.width, h = cv.height, r = Math.min(w, h) * 0.22;
  g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(128, 128, 140, 0.28)';
  g.beginPath();
  g.roundRect(w / 2 - r, h / 2 - r, r * 2, r * 2, r * 0.35);
  g.fill();
  if (!MISSING.has(key)) {
    MISSING.add(key);
    console.warn('thumbs: no baked cell for ' + key + ' (node tools/thumbs-check.mjs)');
  }
}

/**
 * Paints a baked cell into cv once its sheet is in: a placeholder if the sheet lacks it, blank while it loads. Resolves
 * once it's painted.
 */
export function paintCell(cv, set, sheet, key) {
  const mark = sheet + ':' + key;
  if (cv.dataset.thumb === mark) return set.load(sheet);
  cv.dataset.thumb = mark;
  const step = () => {
    if (cv.dataset.thumb !== mark || set.paint(cv, sheet, key)) return;
    if (set.settled(sheet)) placeholder(cv, set.url + ' ' + mark);
    else cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
  };
  step();
  return set.load(sheet).then(step);
}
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
