// Newsletter photos for the browser (server/newsphotos.js): the account's photos sent this fortnight and whether it may
// send one, sending, withdrawing, and reporting a published one. Asked only when the Photos app opens a photo or the
// player presses something; never polled.
import { API, NEWSPHOTO } from './protocol.js';
import { call } from './account.js';

/** { can, why?, next?, left, photos: [{ id, state, caption, week, at, unpick? }] }, or null offline. */
export const fetchMine = () => call('GET', NEWSPHOTO.path + '/mine').then((r) => (r.ok ? r.data : null), () => null);

/** Sends a photo (base64 WebP or JPEG) with a caption. Resolves { photo } or { error, why?, next? }. */
export const sendPhoto = (image, caption) => call('POST', NEWSPHOTO.path, { image, caption, consent: true })
  .then((r) => (r.ok ? r.data : { error: r.data?.error || 'offline', why: r.data?.why, next: r.data?.next }), () => ({ error: 'offline' }));

/** Withdraws a photo: { state, unpick? } or null. */
export const withdrawPhoto = (id) => call('POST', NEWSPHOTO.path + '/withdraw', { id }).then((r) => (r.ok ? r.data : null), () => null);

/** Reports a published photo: true when the server took it. */
export const reportPhoto = (id, reason, note) => call('POST', NEWSPHOTO.path + '/' + id + '/report', { reason, note }).then((r) => r.ok, () => false);

/** A published photo's image URL. */
export const photoUrl = (id) => API + NEWSPHOTO.path + '/' + id;
