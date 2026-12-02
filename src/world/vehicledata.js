// Handling of every drivable vehicle kind, as plain data: world/vehicles.js builds the vehicles with it and the
// Region Durable Object (server/region.js) reads the top speeds for its movement checks. Pure: imports nothing.
// Mass in kg (curb weight), speeds in m/s, accelerations in m/s², steer in radians.

export const DRIVE = {
  compact: { mass: 1250, top: 40, acc: 9.6, brake: 12.5, steer: 0.66, v0: 11.1, grip: 9.5, bounce: 0.25 },
  sedan: { mass: 1500, top: 44, acc: 9, brake: 12, steer: 0.6, v0: 10.4, grip: 9, bounce: 0.2 },
  suv: { mass: 2050, top: 42, acc: 7.9, brake: 11, steer: 0.56, v0: 9.8, grip: 8.5, bounce: 0.15, ford: 0.5 },
  pickup: { mass: 2300, top: 40, acc: 7.5, brake: 10.5, steer: 0.5, v0: 9.1, grip: 8, bounce: 0.12, engine: [36, 6.5], ford: 0.5 },
  minivan: { mass: 2000, top: 36, acc: 6.3, brake: 10, steer: 0.55, v0: 9.1, grip: 8.5, bounce: 0.14 },
  coupe: { mass: 1450, top: 60, acc: 14.2, brake: 15, steer: 0.62, v0: 13.7, grip: 11, bounce: 0.3, engine: [55, 9], horn: [440, 554] },
  boxtruck: { mass: 7500, top: 30, acc: 4.7, brake: 8, steer: 0.5, v0: 7.8, grip: 7.5, bounce: 0.06, engine: [32, 5.5], horn: [311, 392], label: 'Drive truck', ford: 0.7 },
  minibus: { mass: 4500, top: 34, acc: 6.3, brake: 9, steer: 0.62, v0: 9.1, grip: 8, bounce: 0.08, engine: [34, 6], label: 'Drive shuttle', ford: 0.7 },
  bus: { mass: 13000, top: 30, acc: 4.5, brake: 7, steer: 0.55, v0: 7.8, grip: 7, bounce: 0.05, ford: 0.8 },
  articulated: { mass: 19000, top: 26, acc: 3.4, brake: 6, steer: 0.45, v0: 7.2, grip: 6.5, bounce: 0.03, ford: 0.8 },
  motorcycle: { mass: 230, top: 48, acc: 12.5, brake: 13, steer: 0.5, v0: 12, grip: 10.5, bounce: 0.3, rev: 2, engine: [62, 10], horn: [523], label: 'Ride', lean: 0.75, kickstand: 0.12, eject: 7, ford: 0.35 },
  scooter: { mass: 28, top: 6.5, acc: 3.2, brake: 6, steer: 0.7, v0: 5, grip: 10, bounce: 0.3, rev: 1.5, engine: [190, 22], geared: false, horn: [1320], label: 'Ride Lyme', lean: 0.3, kickstand: 0.1, fee: 100, ford: 0.2 },
};

/**
 * Vehicles in water (player/wading.js). Water shallower than a kind's `ford` (m, default here) slows it with drag
 * `lin + quad·v` per second, scaled by depth / ford; deeper water stalls it (`stall + stallQuad·v`) and it settles
 * `sink`·height below the surface. Left empty there for `respawn` s, it sinks over `sinkTime` s and returns to its
 * parking spot.
 */
export const WADING = { ford: 0.4, lin: 0.5, quad: 0.03, stall: 1.2, stallQuad: 0.12, sink: 0.5, respawn: 30, sinkTime: 2.5 };

/** The fastest any vehicle drives, in m/s. */
export const TOP_SPEED = Math.max(...Object.values(DRIVE).map((d) => d.top));
