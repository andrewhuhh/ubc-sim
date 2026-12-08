// Switch for the third survey pass. Keep the earlier aerial comparison reproducible.
const query = new URLSearchParams(globalThis.location?.search);
export const RELIEF = query.get('relief') !== '0' && query.get('mall') !== '0' && query.get('survey') !== '0';
