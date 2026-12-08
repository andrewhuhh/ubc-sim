import { account, call } from './account.js';

export async function campusIdentity(body) {
  if (!account.online) return null;
  return call(body ? 'PUT' : 'GET', '/identity', body).catch(() => null);
}
