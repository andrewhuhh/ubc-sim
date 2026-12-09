import { economy, act } from '../net/ledger.js';

/** Each vehicle's name in the Marketplace, the B picker and toasts. */
export const CAR_NAME = { motorcycle: 'Motorcycle', compact: 'Hatchback', sedan: 'Sedan', minivan: 'Minivan', pickup: 'Pickup', suv: 'SUV', ev: 'Electric', coupe: 'Sports coupe' };

/** The personal vehicles the account owns (economy/actions.js `garage`): [{ id, paint, got, keys, spot? }]. */
export const cars = () => economy().garage?.cars || [];

/** Buys vehicle `id` in paint `paint`; it waits at the parkade nearest `at` ([x, z]). Returns { ok, c, spot } or { ok: false, err }. */
export const buyCar = (id, paint, at) => act({ t: 'mktbuy', car: id, paint, at });

/** Takes the keys to car `id` from the attendant at its parkade. Returns { ok, id } or { ok: false, err }. */
export const takeKeys = (id) => act({ t: 'carkeys', id });
