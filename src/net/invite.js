// Share invite link (INVITE in net/protocol.js, server/invite.js). shareInvite copies the player's link, or opens the
// share sheet on a touch device that has one, and renewInvite replaces the link (Settings > Online); warm() fetches the token ahead, so the tap shares at once and keeps the
// browser's user gesture. InviteLanding lands a newcomer who came on a link beside the inviter, once they first play.
import { account, call, onAccount } from './account.js';
import { inviteToken, inviteUrl, landing, withoutInvite } from './invitelink.js';

let mine = null, asking = null, failed = -Infinity;
/** How long (ms) after a failed fetch warm() waits before asking again. */
const RETRY = 30e3;

/** The player's link token, fetched once and again when it is near its end; null while offline or on failure. */
export function warm() {
  if (mine && mine.expires - Date.now() > 3600e3) return Promise.resolve(mine.token);
  if (!account.online || Date.now() - failed < RETRY) return Promise.resolve(null);
  return (asking ||= call('POST', '/invite', {}).then((r) => {
    if (r.ok && r.data?.token) mine = r.data;
    else failed = Date.now();
    return mine?.token ?? null;
  }, () => { failed = Date.now(); return null; }).finally(() => { asking = null; }));
}

/** Replaces the player's link (the old one stops working) and shares the new one. */
export async function renewInvite({ toast, room = null }) {
  const r = account.online ? await call('POST', '/invite', { fresh: true }).catch(() => null) : null;
  if (!r?.ok || !r.data?.token) return toast(r?.status === 429 ? 'Too many new links. Try later.' : "Couldn't make a new link", 1800);
  mine = r.data;
  return shareInvite({ toast, room });
}

const sheet = () => typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches;

/** Shares the player's link from a tap: the share sheet on touch, else the clipboard. room: the private room's code, or null. */
export async function shareInvite({ toast, room = null }) {
  const token = mine?.token ?? (await warm());
  if (!token) return toast('Invites need you online', 1600);
  const url = inviteUrl(location.origin + location.pathname, token, room);
  if (sheet()) {
    try {
      await navigator.share({ title: 'UBC Simulator', url });
      return;
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
  }
  const copied = await navigator.clipboard?.writeText(url).then(() => true, () => false);
  toast(copied ? 'Invite link copied' : url, copied ? 1400 : 6000);
}

export class InviteLanding {
  /** ctx: { room: () => this client's room, at: () => [x, z], land: ({ x, z, heading }), toast } */
  constructor(ctx) {
    this.ctx = ctx;
    this.token = inviteToken(location.search);
    this.plan = null;
    if (!this.token) return;
    const go = (a) => {
      if (!a.online || this.asked) return;
      this.asked = true;
      off();
      try { history.replaceState(history.state, '', location.pathname + withoutInvite(location.search) + location.hash); } catch {}
      call('GET', '/invite?t=' + this.token).then((r) => { this.res = r; }, () => {});
    };
    const off = onAccount(go);
    go(account);
  }

  /** Each frame with `playing` (in play and outdoors): lands once, the first time both hold. */
  update(playing) {
    if (!this.res || !playing) return;
    const plan = landing(this.res, this.ctx.room(), this.ctx.at());
    this.res = null;
    this.token = null;
    if (!plan) return;
    if (plan.land) {
      this.ctx.land(plan);
      this.ctx.toast('Joined ' + plan.name, 1800);
    } else if (plan.away) this.ctx.toast(plan.name + " isn't around right now", 1800);
    else if (plan.gone === 'expired') this.ctx.toast('That invite has expired', 1800);
  }
}
