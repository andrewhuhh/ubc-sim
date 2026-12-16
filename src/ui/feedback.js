// The feedback panel: a small dialog with a text box, an optional kind and Send, opened by the feedback key, the HUD
// button or the Settings entry. It posts to /api/feedback (server/feedback.js) with context the player doesn't type:
// build, quality tier, GPU, device, state and place. While it is up it takes every key (the game sees none) and Esc
// closes it. Kudos makes the text optional. Campus fix (a place that differs from the real campus) adds a Place line,
// filled in with where the player stands and sent as ctx.spot. The stylesheet loads at import; the dialog is built on the first open.
import { FEEDBACK } from '../net/protocol.js';
import { call } from '../net/account.js';
import { build } from '../core/version.js';
import { TOUCH } from '../core/quality.js';
import { bindings as K, refresh } from '../core/bindings.js';
import { unlockPointer } from '../core/escape.js';
import { dialog } from './kit/overlay.js';
import { icon } from './kit/icons.js';

const KINDS = [['bug', 'triangle-alert', 'Bug'], ['idea', 'lightbulb', 'Idea'], ['other', 'message-square', 'Other'], ['kudos', 'thumbs-up', 'Kudos'], ['campus', 'map-pin', 'Campus fix']];
const FIXED = { bug: 'Fixed: the bug you reported', idea: 'Done: your idea', other: 'Fixed: what you reported', campus: 'Fixed: the place you reported' };
const PLACEHOLDER = { kudos: 'Anything to add? (optional)', campus: 'What differs from the real place?' };
const SENT = { kudos: 'Kudos sent. Thanks!', campus: 'Campus fix sent. Thanks!' };
const MAC = /Mac|iPhone|iPad/.test(navigator.platform || '');
const ESC_KEY = TOUCH ? '' : '<kbd class="ui-key sm fb-esc">Esc</kbd>';
const SEND_KEYS = TOUCH ? '' : '<span class="fb-send" hidden><kbd class="ui-key sm">' + (MAC ? '\u2318' : 'Ctrl') + '</kbd><kbd class="ui-key sm">Enter</kbd></span>';
const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);
let panel = null;

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/feedback.css', document.baseURI).href;
document.head.append(styles);

// Registered at import, ahead of the game's key listeners, so the open panel takes keys before any of them.
addEventListener('keydown', (e) => {
  if (!panel) return;
  if (panel.open) {
    e.stopImmediatePropagation();
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.repeat && !e.isComposing && !panel.send.disabled) panel.send.click();
    return;
  }
  if (e.repeat || isTyping(e) || !K.is(e, 'feedback') || !panel.ctx.can()) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  panel.show();
}, true);

/**
 * ctx: { can() (true while the panel may open from the key), context() ({ tier, gpu, state, place, room, pos }),
 * opened() and closed() (the game clears held keys and relocks the pointer), toast(text) }.
 */
export class Feedback {
  constructor(ctx) {
    this.ctx = ctx;
    this.open = false;
    this.scrim = null;
    panel = this;
  }

  build() {
    const scrim = this.scrim = document.createElement('div');
    scrim.className = 'ui-scrim fb';
    scrim.hidden = true;
    scrim.innerHTML = '<div class="ui-dialog" role="dialog" aria-modal="true" aria-labelledby="fb-h" data-esc-close>'
      + '<div class="ui-dialog-head"><h2 id="fb-h">Feedback</h2>' + ESC_KEY + '<button type="button" class="ui-x in" data-close="x" aria-label="Close">' + icon('x') + '</button></div>'
      + '<div class="ui-dialog-body"><div class="ui-seg fb-kind" role="radiogroup" aria-label="Kind">'
      + KINDS.map(([id, ic, label]) => '<button type="button" role="radio" aria-checked="false" data-kind="' + id + '">' + icon(ic, 'sm') + '<span>' + label + '</span></button>').join('')
      + '</div><label class="ui-field fb-spot" hidden>Place<input class="ui-input" maxlength="' + FEEDBACK.spot + '" autocomplete="off"></label>'
      + '<label class="ui-field fb-msg"><textarea class="ui-input fb-text" maxlength="' + FEEDBACK.max + '" rows="5" aria-label="Feedback" placeholder="What happened?" spellcheck="true"></textarea>'
      + '<small class="fb-hint" aria-live="polite"></small></label></div>'
      + '<div class="ui-dialog-foot">' + SEND_KEYS + '<button type="button" class="ui-btn primary" data-close="send" disabled>Send</button></div></div>';
    document.body.append(scrim);
    this.text = scrim.querySelector('textarea');
    this.hint = scrim.querySelector('.fb-hint');
    this.field = scrim.querySelector('.fb-msg');
    this.spot = scrim.querySelector('.fb-spot input');
    this.send = scrim.querySelector('[data-close="send"]');
    this.keys = scrim.querySelector('.fb-send');
    this.kinds = [...scrim.querySelectorAll('[data-kind]')];
    for (const b of this.kinds) b.addEventListener('click', () => this.pick(this.kind === b.dataset.kind ? null : b.dataset.kind));
    this.text.addEventListener('input', () => this.count());
  }

  pick(kind) {
    this.kind = kind;
    for (const b of this.kinds) {
      b.classList.toggle('on', b.dataset.kind === kind);
      b.setAttribute('aria-checked', String(b.dataset.kind === kind));
    }
    this.spot.parentElement.hidden = kind !== 'campus';
    if (kind === 'campus' && !this.spot.value) this.spot.value = (this.ctx.context().place || '').split(', ')[0].slice(0, FEEDBACK.spot);
    this.text.placeholder = PLACEHOLDER[kind] || 'What happened?';
    this.send.textContent = kind === 'kudos' ? 'Send kudos' : 'Send';
    this.count();
  }

  say(text, bad = false) {
    this.hint.textContent = text;
    this.field.classList.toggle('bad', bad);
  }

  count() {
    const n = this.text.value.length;
    this.send.disabled = this.kind !== 'kudos' && !this.text.value.trim();
    if (this.keys) this.keys.hidden = this.send.disabled;
    this.say(n > FEEDBACK.max * 0.8 ? n + ' / ' + FEEDBACK.max : '');
  }

  payload() {
    const c = this.ctx.context();
    return {
      text: this.text.value.trim().slice(0, FEEDBACK.max),
      ...(this.kind ? { kind: this.kind } : {}),
      ctx: { sha: build.sha || 'dev', dev: TOUCH ? 'touch' : 'desktop', view: innerWidth + 'x' + innerHeight, ...c, ...(this.kind === 'campus' && this.spot.value.trim() ? { spot: this.spot.value.trim() } : {}) },
    };
  }

  async submit() {
    this.send.disabled = true;
    if (this.keys) this.keys.hidden = true;
    this.say('Sending');
    const r = await call('POST', FEEDBACK.path, this.payload()).catch(() => null);
    this.count();
    if (r?.ok) {
      const sent = SENT[this.kind] || 'Feedback sent. Thanks!';
      this.text.value = this.spot.value = '';
      this.pick(null);
      this.say('');
      this.ctx.toast(sent);
      return true;
    }
    const err = r?.data?.error;
    if (err === 'rate_limited') this.say('Too many sent. Try again in ' + Math.max(1, Math.ceil((r.data.retryAt - Date.now()) / 60e3)) + ' min', true);
    else if (err === 'too_long') this.say('Too long', true);
    else this.say(r?.status === 401 ? 'Offline. Try again later' : "Couldn't send. Try again", true);
    return false;
  }

  async show() {
    if (this.open) return;
    if (!this.scrim) this.build();
    this.open = true;
    unlockPointer();
    this.ctx.opened();
    refresh(this.scrim);
    this.count();
    const shown = dialog(this.scrim, { confirm: (v) => (v === 'send' ? this.submit() : true) });
    if (!TOUCH) requestAnimationFrame(() => this.text.focus({ preventScroll: true }));
    await shown;
    this.open = false;
    this.ctx.closed();
  }
}

/** The notice for one fixed item ({ kind, text }) of the player's. */
export const fixedLine = (it) => (FIXED[it.kind] || FIXED.other) + (it.text ? ' (' + it.text + ')' : '') + '. Thanks!';

/** The fixed notices (posted through Notices.post): one per item the server says was fixed and not yet told. Never rejects. */
export async function greetFixed(post) {
  const r = await call('POST', FEEDBACK.fixed).catch(() => null);
  for (const it of r?.ok && Array.isArray(r.data.items) ? r.data.items : []) post({ icon: 'circle-check', label: fixedLine(it) });
}
