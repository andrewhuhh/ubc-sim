// Hub interiors: big public buildings that open as a realm of their own (a loading scene, the campus put away) and as a
// zone of the parent room's Region on the same socket (server side: server/hubzone.js). Pure data and geometry, imported
// by the client and the Worker alike, so nothing here may import three or touch the DOM.
//
// A hub keeps its world x and z: its realm stands at HUB.realmY with Level 1's floor there, the rest of its levels
// above and below it, so a state from inside carries the hub's real x and z and only y says the player is inside.

/**
 * near: how close (m, x and z) to a door the region grants entry; realmY: the world y of a hub realm's Level 1 floor
 * (the residence realm's REALM_Y); slack: how far (m) a state may sit past a hub's walls, floors and roof; hear: how
 * far apart in height (m) two players inside still hear each other's Nearby lines (under the smallest storey);
 * cross: how long (ms) a granted crossing may take to land; land: how close (m, x and z) to its door it must land;
 * seatKey: a seat's key, 'h<i>' for seat spot i.
 */
export const HUB = { near: 6, realmY: 500, slack: 1.5, hear: 2.5, cross: 15000, land: 8, seatKey: /^h[0-9]{1,4}$/ };

/**
 * The hubs, by key. id: its campus building (data/campus.json); name: how presence names it ("In the Nest"); cap: players
 * the zone holds (v1: one zone per parent room, no overflow; RT.viewMax, so everyone inside is in view); y: the world y
 * of Level 1's floor at the doors; levels: each floor's height over Level 1 (m); top: the roof over Level 1; ring: the
 * footprint, x and z pairs in world metres; doors: outside door centres in world x and z with the outward normal and the
 * width (the first is the one presence and pings point at); seats: how many places to sit its layout lays (Room.seats, every chair, booth and armchair place and the shop bays' seats), keyed 'h<i>' in layout order.
 */
export const HUBS = {
  nest: {
    id: 426,
    name: 'the Nest',
    cap: 64,
    y: 86.93,
    levels: [-4, 0, 6.1, 10.4, 14.7],
    top: 18.97,
    ring: [-372.9, -635.2, -394.5, -623.4, -412, -656.7, -409.6, -657.9, -435.64, -706.71, -391.5, -730.1, -389.9, -727, -387.9, -728.1, -380.2, -713.2, -381.9, -712.2, -354.4, -660.3, -351.6, -661.8, -329.9, -623.4, -345.8, -614.8, -346.8, -616.6, -352.3, -613.6],
    doors: [
      { x: -370.44, z: -686.68, nx: 0.883, nz: -0.469, w: 4.4 },
      { x: -370.56, z: -636.33, nx: 0.475, nz: 0.88, w: 2.2 },
      { x: -423.68, z: -684.31, nx: -0.882, nz: 0.47, w: 2.2 },
    ],
    seats: 452,
  },
};

/** The hub with this key, or null. */
export const hubOf = (key) => (typeof key === 'string' && Object.hasOwn(HUBS, key) ? HUBS[key] : null);

/** A hub door's height (m), as its stand-in outside stands (activities/hubs/hubfront.js): tall over 3 m wide, else short. */
export const DOOR = { tall: 3.0, short: 2.6 };
export const doorHeight = (d) => (d.w > 3 ? DOOR.tall : DOOR.short);

/** Where markers for a player inside a hub stand: out m from its first door along the normal, over m above its head. */
export const PIN = { out: 1.5, over: 0.6 };

/** Where a player inside hub `key` shows to anyone outside it: in front of its first door, y the height a marker's label
 *  sits at over the door's head; or null for no hub. */
export function hubPin(key) {
  const hub = hubOf(key), d = hub?.doors[0];
  return d ? { x: d.x + d.nx * PIN.out, y: hub.y + doorHeight(d) + PIN.over, z: d.z + d.nz * PIN.out, name: hub.name } : null;
}

/** The hub on this campus building, or null. */
export const hubOn = (id) => Object.values(HUBS).find((h) => h.id === id) ?? null;

/** The key of a hub. */
export const hubKey = (hub) => Object.keys(HUBS).find((k) => HUBS[k] === hub) ?? null;

/** The index of the hub's door within r m (x and z) of (x, z), the nearest when several are, else -1. */
export function hubDoor(hub, x, z, r = HUB.near) {
  let best = -1, bd = r * r;
  hub.doors.forEach((d, i) => {
    const dd = (d.x - x) ** 2 + (d.z - z) ** 2;
    if (dd <= bd) [best, bd] = [i, dd];
  });
  return best;
}

/** Whether (x, z) is inside a ring of x and z pairs (even-odd). */
export function inRing(ring, x, z) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i], zi = ring[i + 1], xj = ring[j], zj = ring[j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Whether (x, z) is within r m of a ring's outline. */
export function byRing(ring, x, z, r) {
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ax = ring[j], az = ring[j + 1], dx = ring[i] - ax, dz = ring[i + 1] - az;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    if ((ax + dx * u - x) ** 2 + (az + dz * u - z) ** 2 <= r * r) return true;
  }
  return false;
}

/** Whether a position is inside the hub's realm: within its footprint and between its lowest floor and its roof, give or take HUB.slack. */
export const inHub = (hub, x, y, z) => y >= HUB.realmY + hub.levels[0] - HUB.slack && y <= HUB.realmY + hub.top + HUB.slack && (inRing(hub.ring, x, z) || byRing(hub.ring, x, z, HUB.slack));

/** The floor index a realm height stands on (the highest floor at or below it, less the slack). */
export function hubLevel(hub, y) {
  const h = y - HUB.realmY + HUB.slack;
  let level = 0;
  hub.levels.forEach((ly, i) => {
    if (h >= ly) level = i;
  });
  return level;
}
