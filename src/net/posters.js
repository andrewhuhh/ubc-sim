// The poster routes (server/posters.js) for the browser: lists per tile, images, placing, taking down and reporting.
import { API, POSTERS } from './protocol.js';
import { call } from './account.js';

/** The live posters of list tiles [[tx, tz], ...], with the caller's stock, live count and `verified` as `me`. */
export async function listPosters(tiles) {
  const r = await call('GET', POSTERS.path + '?me=1&tiles=' + tiles.map((t) => t.join(':')).join(','));
  return r.ok ? r.data : null;
}

/** A poster's image as an ImageBitmap, or null; a print bought on the Marketplace asks with its listing m (blank once revoked). */
export async function posterImage(id, m) {
  try {
    const res = await fetch(API + POSTERS.path + '/' + id + (m ? '?m=' + m : ''), { credentials: 'same-origin' });
    return res.ok ? await createImageBitmap(await res.blob()) : null;
  } catch {
    return null;
  }
}

/**
 * A hung print's image and, for one bought on the Marketplace (listing m), its number in the edition and the artist:
 * { img, no, of, by }, or null when the poster is gone, hidden or its image revoked.
 */
export async function printImage(id, m) {
  try {
    const res = await fetch(API + POSTERS.path + '/' + id + (m ? '?m=' + m : ''), { credentials: 'same-origin' });
    if (!res.ok) return null;
    const h = res.headers, by = h.get('X-Print-By');
    return { img: await createImageBitmap(await res.blob()), no: Number(h.get('X-Print-No')) || 0, of: Number(h.get('X-Print-Of')) || 0, by: by ? decodeURIComponent(by) : '' };
  } catch {
    return null;
  }
}

const base64 = async (blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Pins a poster: { room, x, y, z, n, spin } and its image blob. Resolves with the server's answer ({ status, ok, data }). */
export async function placePoster(spot, blob) {
  return call('POST', POSTERS.path, { ...spot, image: await base64(blob) }).catch(() => ({ status: 0, ok: false, data: null }));
}

/** Takes one of your posters down for good. */
export const takeDown = (id) => call('DELETE', POSTERS.path + '/' + id).catch(() => ({ ok: false }));

/** Reports someone else's poster. */
export const reportPoster = (id) => call('POST', POSTERS.path + '/' + id + '/report').catch(() => ({ ok: false }));

/** Your posters a print for your room can show (server/prints.js), [{ id, at, sold, of }] newest first (sold of its edition of prints on the Marketplace), or null. */
export async function listPrints() {
  const r = await call('GET', '/home/prints').catch(() => null);
  return r?.ok ? r.data.posters : null;
}

/** Adds a print of your poster to your home, packed away. Resolves with the server's answer ({ ok, data }); data.i is the print's decor index. */
export const addPrint = (poster) => call('POST', '/home/prints', { poster }).catch(() => ({ ok: false, data: null }));

/** Throws print i (a home.decor index) out of your home. */
export const dropPrint = (i) => call('POST', '/home/prints/drop', { i }).catch(() => ({ ok: false, data: null }));
