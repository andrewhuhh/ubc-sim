// Pings and waypoints as data (ui/marks/marks.js draws them, ui/marks/pingwheel.js picks them). PINGS lists the kinds
// in the ping wheel's order, clockwise from the top; the order is PARTY.pings.types, the index a party ping sends.
// `short` is the word a marker shows beside a name; `tone`, when set, colours the marker instead of who pinged it.
import { PARTY } from '../../net/protocol.js';

const KIND = {
  go: { name: 'Go here', short: 'Go', icon: 'map-pin' },
  waypoint: { name: 'Waypoint', short: 'Waypoint', icon: 'target', tone: 'waypoint' },
  look: { name: 'Look', short: 'Look', icon: 'eye' },
  careful: { name: 'Careful', short: 'Careful', icon: 'triangle-alert', tone: 'careful' },
  meet: { name: 'Meet up', short: 'Meet up', icon: 'users' },
  play: { name: 'Play', short: 'Play', icon: 'trophy' },
  shop: { name: 'Shop', short: 'Shop', icon: 'shopping-bag' },
  help: { name: 'Need help', short: 'Help', icon: 'circle-help', tone: 'careful' },
};

export const PINGS = PARTY.pings.types.map((id) => ({ id, ...KIND[id] }));
export const PING = Object.fromEntries(PINGS.map((p) => [p.id, p]));

/** Map and minimap colours: yours, the party's, and the tones (the HUD markers take the same roles from tokens.css). */
export const TONE = { mine: '#ffd36b', party: '#d4a8ff', waypoint: '#35c4ff', careful: '#ff8585' };

/** Waypoints: at most `max` saved; each is a beam `radius` m wide and `height` m tall. Arrival is within `reach` m
 * (by how you travel) or inside the building it snapped to. A ping picks a beam within a cone of `cone` rad, so a far,
 * thin beam stays easy to hit. */
export const WAYPOINT = { max: 8, radius: 1.4, height: 90, cone: 0.012, reach: { foot: 3.5, bike: 5, car: 7 } };

/** Magnetic snapping: map radii in screen px (mouse, touch), the world radius a ping names a place within, how far a
 * door may sit from its building, and place
 * weights (higher wins at a larger distance). Kinds come from world/places.js and the activity registries. */
export const SNAP = {
  px: 18, touchPx: 28, world: 15, door: 4,
  weight: { shop: 1.5, club: 1.5, venue: 1.5, rec: 1.5, meet: 1.5, festival: 1.5, transit: 1.5 },
  skip: ['building'],
  wide: ['campus'],
};
