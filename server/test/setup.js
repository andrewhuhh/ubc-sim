import { applyD1Migrations, env, runInDurableObject } from 'cloudflare:test';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

/**
 * TEST_CLOCK=<ISO time> npm test runs each test file as if the wall clock read that time when the file started: Date
 * moves on from it in real time, Durable Object alarms set on the shifted clock fire when it reaches them, and the
 * runtime's own stamp of a socket's last automatic ping reply reads on the shifted clock too. Use it to
 * pin a run inside or outside a frenzy start (frenzy.js) and other wall-clock schedules.
 */
if (env.TEST_CLOCK) {
  const RealDate = Date;
  const shift = RealDate.parse(env.TEST_CLOCK) - RealDate.now();
  if (Number.isNaN(shift)) throw new Error('bad TEST_CLOCK ' + env.TEST_CLOCK);
  globalThis.Date = class extends RealDate {
    constructor(...a) {
      super(...(a.length ? a : [RealDate.now() + shift]));
    }
    static now() {
      return RealDate.now() + shift;
    }
  };
  const [storage, ctx] = await runInDurableObject(env.REGION.get(env.REGION.idFromName('test-clock')), (r, state) => [Object.getPrototypeOf(state.storage), Object.getPrototypeOf(state)]);
  const { getWebSocketAutoResponseTimestamp } = ctx;
  ctx.getWebSocketAutoResponseTimestamp = function (...a) {
    const t = getWebSocketAutoResponseTimestamp.apply(this, a);
    return t == null ? t : new Date(t.getTime() + shift);
  };
  const { setAlarm, getAlarm } = storage;
  storage.setAlarm = function (t, ...rest) {
    return setAlarm.call(this, +t - shift, ...rest);
  };
  storage.getAlarm = async function (...a) {
    const t = await getAlarm.apply(this, a);
    return t == null ? t : t + shift;
  };
}
