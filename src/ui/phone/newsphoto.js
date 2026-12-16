// "Submit to newsletter" in the Photos app's photo view (ui/phone/roll.js): the button, the caption and consent form,
// and the photo's state once sent (Submitted, Picked, Not picked) with Withdraw (server/newsphotos.js). A photo
// remembers its submission by id in its Photos record (`nl`). Sending re-encodes the photo only when it is over the
// server's size limits (NEWSPHOTO), on the press, never before.
import { NEWSPHOTO } from '../../net/protocol.js';
import { fetchMine, sendPhoto, withdrawPhoto } from '../../net/newsphotos.js';
import { phoneShortcutAttr } from './shortcuts.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const clock = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', weekday: 'short', hour: 'numeric', minute: '2-digit' });
/** Re-encode steps for a photo over the limits: longest side and quality. */
const STEPS = [[1600, 0.85], [1600, 0.75], [1280, 0.75], [1024, 0.7], [800, 0.7]];

/** Why sending is closed, as the line under the button. */
export function refusal(why, next) {
  if (why === 'new') return 'Opens once your account is a day old';
  if (why === 'muted') return "Not while you're muted";
  if (why === 'vpn') return 'Sign in to send photos';
  if (why === 'offence') return 'Not available after a recent offence';
  if (why === 'week') return NEWSPHOTO.week + ' sent this week' + (next ? ' · more ' + clock.format(next) : '');
  if (why === 'hour') return 'One an hour' + (next ? ' · next ' + clock.format(next) : '');
  return '';
}

const ERRORS = { caption_blocked: "That caption isn't allowed", no_links: 'No links in captions', too_long: 'Caption too long', bad_image: "This photo can't be sent", offline: 'Offline', banned: 'Not available' };
const STATES = { pending: 'Submitted', picked: 'Picked for the newsletter', rejected: 'Not picked', removed: 'Not picked' };

const base64 = (blob) => new Promise((done) => {
  const r = new FileReader();
  r.onload = () => done(String(r.result).split(',')[1] || null);
  r.onerror = () => done(null);
  r.readAsDataURL(blob);
});
const encode = (c, type, q) => new Promise((done) => c.toBlob(done, type, q));

/** The photo as base64 the server takes: as stored when it fits NEWSPHOTO, else re-encoded smaller; null when it can't be. */
export async function uploadOf(rec) {
  const b = rec.blob;
  if (!b) return null;
  if (/^image\/(jpeg|webp)$/.test(b.type) && b.size <= NEWSPHOTO.bytes && rec.w <= NEWSPHOTO.w && rec.h <= NEWSPHOTO.h) return base64(b);
  const bmp = await createImageBitmap(b).catch(() => null);
  if (!bmp) return null;
  const c = document.createElement('canvas');
  for (const [max, q] of STEPS) {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    let out = await encode(c, 'image/webp', q);
    if (!out || out.type !== 'image/webp') out = await encode(c, 'image/jpeg', q);
    if (out && out.size <= NEWSPHOTO.bytes) {
      bmp.close?.();
      return base64(out);
    }
  }
  bmp.close?.();
  return null;
}

/**
 * The panel's state and drawing. `save(id, patch)` updates a Photos record (photos.js update); `redraw()` draws the
 * open photo again. html(rec) is the panel for that photo; act(button, rec) handles its presses and returns true when
 * the press was the panel's.
 */
export function newsPanel({ save, redraw }) {
  let mine = null, asking = null, form = null, busy = false, error = '', draft = '';
  const load = () => (asking ??= fetchMine().then((m) => {
    mine = m;
    asking = null;
    redraw();
  }));
  const sentOf = (rec) => (rec.nl && mine?.photos.find((p) => p.id === rec.nl)) || null;

  const html = (rec) => {
    if (!mine) {
      load();
      return '';
    }
    const sent = sentOf(rec), err = error ? '<small class="pr-nl-err" role="status">' + esc(error) + '</small>' : '';
    if (sent && STATES[sent.state]) {
      const open = sent.state === 'pending' || (sent.state === 'picked' && !sent.unpick);
      return '<div class="pr-nl"><div class="pr-nl-state"><b>' + (sent.unpick ? 'Withdrawal asked' : STATES[sent.state]) + '</b>'
        + (sent.caption ? '<small>' + esc(sent.caption) + '</small>' : '') + '</div>'
        + (open ? '<button type="button" class="ui-btn sm" data-act="nl-withdraw"' + (busy ? ' disabled' : '') + '>Withdraw</button>' : '') + err + '</div>';
    }
    if (form === rec.id) {
      return '<div class="pr-nl pr-nl-form"><label class="ui-field">Caption<input class="ui-input" data-nl="caption" maxlength="' + NEWSPHOTO.caption + '" value="' + esc(draft) + '"' + (busy ? ' disabled' : '') + ' placeholder="Optional" autocomplete="off"></label>'
        + '<small class="pr-nl-consent">' + esc(NEWSPHOTO.consent) + '</small>'
        + '<div class="pr-nl-acts"><button type="button" class="ui-btn sm ghost" data-act="nl-cancel"' + phoneShortcutAttr('weapon3') + (busy ? ' disabled' : '') + '>Cancel</button>'
        + '<button type="button" class="ui-btn sm primary" data-act="nl-send"' + (busy ? ' disabled' : '') + '>' + (busy ? 'Sending' : 'Submit') + '</button></div>' + err + '</div>';
    }
    const why = mine.can ? '' : refusal(mine.why, mine.next);
    return '<div class="pr-nl"><button type="button" class="ui-btn sm" data-act="nl-open"' + phoneShortcutAttr('weapon2') + (mine.can ? '' : ' disabled') + '>Submit to newsletter</button>'
      + (why ? '<small class="pr-nl-why">' + esc(why) + '</small>' : '') + err + '</div>';
  };

  const send = async (rec, root) => {
    const caption = (draft = root.querySelector('[data-nl="caption"]')?.value ?? draft).trim();
    busy = true;
    error = '';
    redraw();
    const image = await uploadOf(rec);
    const r = image ? await sendPhoto(image, caption) : { error: 'bad_image' };
    busy = false;
    if (r.photo) {
      form = null;
      draft = '';
      mine = { ...mine, photos: [r.photo, ...mine.photos] };
      await save(rec.id, { nl: r.photo.id });
      fetchMine().then((m) => { if (m) (mine = m), redraw(); });
      return;
    }
    if (r.error === 'not_eligible') {
      form = null;
      mine = { ...mine, can: false, why: r.why, next: r.next };
    } else error = ERRORS[r.error] || "Couldn't send. Try again";
    redraw();
  };

  const withdraw = async (rec) => {
    busy = true;
    error = '';
    redraw();
    const r = await withdrawPhoto(rec.nl);
    busy = false;
    if (!r) error = "Couldn't withdraw. Try again";
    else mine = { ...mine, photos: mine.photos.map((p) => (p.id === rec.nl ? { ...p, state: r.state, ...(r.unpick ? { unpick: true } : {}) } : p)) };
    if (r?.state === 'withdrawn') {
      await save(rec.id, { nl: null });
      fetchMine().then((m) => { if (m) (mine = m), redraw(); });
    }
    redraw();
  };

  return {
    html,
    /** Keeps the caption typed so far across redraws. */
    type(v) {
      draft = String(v);
    },
    /** Forgets the account's answer, so the next photo opened asks again. */
    reset() {
      mine = null;
      form = null;
      error = '';
    },
    act(b, rec, root) {
      const a = b.dataset.act;
      if (!a?.startsWith('nl-') || busy) return !!a?.startsWith('nl-');
      if (a === 'nl-open') (form = rec.id), (error = ''), (draft = ''), redraw();
      else if (a === 'nl-cancel') (form = null), (error = ''), redraw();
      else if (a === 'nl-send') send(rec, root);
      else if (a === 'nl-withdraw') withdraw(rec);
      return true;
    },
  };
}
