import { heightAt, baseOf, GROUND } from '../world/terrain.js';
import { joinRings } from '../interiors/clip.js';
import { ID, HOST, FRAME, WING, CLAIM, SOFFIT, toWorld } from '../interiors/places/bigway/plan.js';

/**
 * University Village: Big Way Hot Pot's upstairs unit (interiors/places/bigway/plan.js) is a wing of the street strip its
 * front is on, standing inside the block behind, which keeps its own shell, its shops and their floor: `lent` on that
 * block lists the wing and the ring (`p`) it gives up over the wing's underside (Physics.lent).
 */
export function prepareVillage(data) {
  const main = data.buildings.find((b) => b.id === ID), host = data.buildings.find((b) => b.id === HOST);
  if (!main || !host) return;
  const base = baseOf(main), p = toWorld(WING);
  let ground = -Infinity;
  for (const s of [0.5, 4.25, 8]) {
    const [x, z] = toWorld([[s, -1.2]]);
    ground = Math.max(ground, heightAt(x, z));
  }
  const door = ground + GROUND;
  const wing = { p, id: ID * 10 + 1, y: base, H: main.H, m: door + SOFFIT - base, skip: true, wingOf: main, within: host };
  data.buildings.push(wing);
  Object.assign(main, { frame: FRAME, door, wings: [wing], ip: joinRings(main.p, p) });
  (host.lent ||= []).push({ wing, p: toWorld(CLAIM) });
}
