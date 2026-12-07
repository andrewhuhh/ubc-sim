// Checks the rare sky events (core/gametime.js, tuned in core/skydata.js SKY) over a year of the server clock: the
// schedule is deterministic, each kind's rate and length stay in range, a kind never overlaps itself, a window only
// opens when its sky allows it and is live only while that sky holds (no aurora or meteors under cloud, no glowing sea
// in rain), a snowfall is the weather for its whole window and eases in like any spell, forced windows (staff, POST
// /api/admin/sky) apply and clear, and the fishing conditions carry the live ids (bioglow at sea only).
// Run: node tools/skyevents-check.mjs
import { SKY } from '../src/core/skydata.js';
import * as G from '../src/core/gametime.js';
import { conditions } from '../src/activities/fishing/fishloot.js';
import { ZONES } from '../src/activities/fishing/fishzones.js';
import { weatherMix } from '../src/render/weathermix.js';

const errors = [], fail = (m) => errors.length < 40 && errors.push(m);
const T0 = Date.UTC(2026, 0, 5), WEEK = 7 * 86400000, WEEKS = 52, END = T0 + WEEKS * WEEK, MIN = 60000;
const iso = (t) => new Date(t).toISOString().slice(0, 16);

const all = G.skyStarting(T0 - 1, END);
const again = G.skyStarting(T0 - 1, END);
if (JSON.stringify(all) !== JSON.stringify(again)) fail('the schedule is not deterministic');

const per = {}, last = {}, span = {};
for (const w of all) {
  const e = SKY.events[w.id];
  per[w.id] = (per[w.id] || 0) + 1;
  let mins = 0;
  for (let t = w.start; t < w.end; t += MIN) mins += !e.night || G.sunHeightAt(t) < SKY.dark;
  if (mins < e.mins[0] || mins > e.mins[1]) fail(w.id + ' at ' + iso(w.start) + ' shows ' + mins + ' min, outside ' + e.mins.join('-'));
  if (w.end - w.start > SKY.forcedMax) fail(w.id + ' at ' + iso(w.start) + ' runs past SKY.forcedMax');
  span[w.id] = (span[w.id] || 0) + (w.end - w.start) / MIN;
  if (last[w.id] && last[w.id].end > w.start) fail(w.id + ' at ' + iso(w.start) + ' overlaps the one before it');
  last[w.id] = w;
  const g = G.gameAt(w.start);
  if (e.seasons && !e.seasons.includes(g.season)) fail(w.id + ' at ' + iso(w.start) + ' starts in ' + g.season);
  if (e.night && G.sunHeightAt(w.start) >= SKY.dark) fail(w.id + ' at ' + iso(w.start) + ' starts in daylight');
  const kind = w.id === 'snowfall' ? G.baseWeatherAt(w.start).kind : G.weatherAt(w.start).kind;
  if (!e.kinds.includes(kind)) fail(w.id + ' at ' + iso(w.start) + ' starts in ' + kind);
  if (!G.skyEventsAt(w.start).some((x) => x.id === w.id && x.start === w.start && x.live)) fail(w.id + ' at ' + iso(w.start) + ' is not live as it starts');
}
const rates = Object.fromEntries(Object.keys(SKY.events).map((id) => [id, +((per[id] || 0) / WEEKS).toFixed(2)]));
const total = all.length / WEEKS;
for (const [id, r] of Object.entries(rates)) if (r < SKY.events[id].week * 0.5 || r > SKY.events[id].week * 1.4) fail(id + ' comes ' + r + ' times a week against ' + SKY.events[id].week + ' rolled');
if (total < 3 || total > 8) fail(total.toFixed(1) + ' events a week, outside 3 to 8');

// Every minute of the year: what is live agrees with the sky, and snowfall is the weather.
let liveMin = {}, overlap = 0, bad = 0;
for (let t = T0; t < END; t += MIN) {
  const evs = G.skyEventsAt(t), w = G.weatherAt(t), sun = G.sunHeightAt(t);
  if (!(w.start <= t && t < w.end)) bad++;
  const live = evs.filter((e) => e.live);
  if (live.length > 1) overlap++;
  for (const e of live) {
    liveMin[e.id] = (liveMin[e.id] || 0) + 1;
    const d = SKY.events[e.id];
    if (d.night && sun >= SKY.dark) fail(e.id + ' live in daylight at ' + iso(t));
    if (e.id !== 'snowfall' && !d.kinds.includes(w.kind)) fail(e.id + ' live in ' + w.kind + ' at ' + iso(t));
  }
  if (evs.some((e) => e.id === 'snowfall') !== (w.event === 'snowfall')) fail('snowfall window and weather disagree at ' + iso(t));
  for (const e of evs) if (e.id !== 'snowfall' && w.event !== 'snowfall' && !SKY.events[e.id].kinds.includes(w.kind)) fail(e.id + ' does not hold its sky at ' + iso(t) + ' (' + w.kind + ')');
  if (w.event === 'snowfall' && w.kind !== 'snow') fail('snowfall without snow at ' + iso(t));
}
if (bad) fail(bad + ' minutes where weatherAt does not hold its own time');

// A snowfall eases in: a minute before it the mix is turning to snow, at its start it is half snow.
const snow = all.find((w) => w.id === 'snowfall');
if (snow) {
  const mid = weatherMix(snow.start).snow || 0;
  if (Math.abs(mid - 0.5) > 0.05) fail('the snowfall at ' + iso(snow.start) + ' is ' + mid.toFixed(2) + ' snow at its start, not half');
  if (G.weatherAt(snow.start - 1).end !== snow.start) fail('the spell before the snowfall at ' + iso(snow.start) + ' does not end at it');
}

// Forced windows: on at noon whatever the sky, snowfall sets the weather, then clear.
const noon = (() => { for (let t = T0; ; t += MIN) if (G.sunHeightAt(t) > 0.4 && G.weatherAt(t).kind === 'cloudy' && !G.skyEventsAt(t).length) return t; })();
G.forceSky([{ id: 'aurora', start: noon - MIN, end: noon + 20 * MIN }, { id: 'snowfall', start: noon - MIN, end: noon + 20 * MIN }, { id: 'bioglow', start: noon - MIN, end: noon + 99 * 3600000 }]);
const forced = G.skyLive(noon);
if (!forced.has('aurora') || !forced.has('snowfall')) fail('forced aurora and snowfall are not live at noon');
if (forced.has('bioglow')) fail('a forced window longer than SKY.forcedMax was kept');
if (G.weatherAt(noon).kind !== 'snow') fail('a forced snowfall does not make it snow');
const sea = Object.values(ZONES).find((z) => !z.fresh), fresh = Object.values(ZONES).find((z) => z.fresh);
G.forceSky([{ id: 'bioglow', start: noon - MIN, end: noon + 20 * MIN }], true);
if (!conditions(sea, 'snow', noon).has('bioglow') || !conditions(sea, 'snow', noon).has('aurora')) fail('the fishing conditions at sea miss the live events');
if (fresh && conditions(fresh, 'snow', noon).has('bioglow')) fail('bioglow is a condition at a freshwater spot');
G.forceSky([]);
if (G.skyLive(noon).size || G.weatherAt(noon).kind !== 'cloudy') fail('clearing the forced windows leaves them on');

const a = performance.now();
for (let i = 0; i < 200000; i++) G.skyLive(T0 + i * 997);
const us = ((performance.now() - a) / 200000) * 1000;

if (errors.length) {
  console.error('skyevents-check: FAIL\n  ' + errors.join('\n  '));
  process.exit(1);
}
const spans = Object.fromEntries(Object.entries(span).map(([k, v]) => [k, Math.round(v / per[k]) + ' min']));
const live = Object.fromEntries(Object.entries(liveMin).map(([k, v]) => [k, Math.round(v / WEEKS) + ' min']));
console.log('skyevents-check: ' + all.length + ' events over ' + WEEKS + ' weeks (' + total.toFixed(1) + ' a week: ' + JSON.stringify(rates) + '), mean window ' + JSON.stringify(spans) + ', live a week ' + JSON.stringify(live) + ', ' + Math.round(overlap / WEEKS) + ' min a week with two live, skyLive ' + us.toFixed(2) + ' us: OK');
