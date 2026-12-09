// The dorm visit routes (server/visit.js, VISIT in protocol.js) for the browser. Each resolves with the server's answer,
// { ok: true, ... } or { ok: false, err } ('off' while visits are off, 'net' when the server can't be reached).
import { call } from './account.js';

const post = (op, body) => call('POST', '/visit/' + op, body).then((r) => r.data || { ok: false, err: 'net' }, () => ({ ok: false, err: 'net' }));

/** Invites friend or party member `code` into your room: { ok, id, expires }. */
export const inviteVisit = (code) => post('invite', { code });
/** Asks friend `code`, who is at home, to invite you. */
export const askVisit = (code) => post('ask', { code });
/** Takes invite `id`: { ok, room (a pass), owner: [code, name], home }. */
export const goVisit = (id) => post('go', { id });
/** Sends guest `code` out of your room. */
export const removeVisit = (code) => post('remove', { code });
/** Your party's roster while you host (the region's read, AGA-478): { ok, members: [[code, name, on]] }. */
export const partyVisit = () => post('party', {});
