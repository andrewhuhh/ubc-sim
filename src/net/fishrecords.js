// A fishing spot's records (server/fishboard.js), read by the signboard at the spot.
import { account, call } from './account.js';

/** The spot's records ({ big, small, rare }, each { name, id, kg, cm, shiny, at, me } or null), or null offline or on failure. */
export const fishRecords = (zone) => (account.online ? call('GET', '/fish/records?zone=' + encodeURIComponent(zone)).then((r) => (r.ok ? r.data : null), () => null) : Promise.resolve(null));
