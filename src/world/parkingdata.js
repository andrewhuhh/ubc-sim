// Parking for two-wheelers and boats, in world metres (x east, z south) and headings in degrees.
// Motorcycles: UBC Parking allows motorcycles in the parkades' designated areas and runs a motorcycle and scooter shed on Walter Gage Road
// (parking.ubc.ca/motorcycle-and-scooter-parking, planning.ubc.ca/transportation/driving/parking). OSM has no amenity=motorcycle_parking on campus,
// so each row sits on the kerb nearest the shed or a parkade (OSM ways named below), clear of buildings and parked cars.
export const PARKING = {
  ubc: {
    moto: [
      { name: 'Walter Gage Road shed', x: -409.3, z: -1054.3, a: 207, n: 4 },
      { name: 'North Parkade', x: -438.8, z: -913.9, a: 299, n: 3 },
      { name: 'West Parkade', x: -798.7, z: -222.7, a: 299, n: 3 },
      { name: 'Thunderbird Parkade', x: 131.2, z: -89.9, a: 28, n: 3 },
      { name: 'Health Sciences Parkade', x: -275.2, z: -298.5, a: 298, n: 3 },
      { name: 'Rose Garden Parkade', x: -858.3, z: -952.7, a: 298, n: 3 },
      { name: 'Fraser River Parkade', x: -961.8, z: -591.7, a: 208, n: 3 },
    ],
    // Lyme scooter racks. Lime runs no service at UBC (its Vancouver GBFS feed, data.lime.bike/api/partners/v2/gbfs/vancouver_bc,
    // has no station west of -123.165), so the racks stand at UBC's real shared-micromobility docks: the 17 campus Mobi stations
    // in OSM (amenity=bicycle_rental, network=Mobi; planning.ubc.ca/bikeshare), each within a few metres of the dock beside its path.
    scooter: [
      { name: 'Orchard Commons', x: -483.1, z: 57.8, a: 28, n: 4 },
      { name: 'IK Barber Learning Centre', x: -563.5, z: -775.6, a: 119, n: 4 },
      { name: 'Strangway Building', x: -85.5, z: -620.2, a: 298, n: 4 },
      { name: 'War Memorial Gym', x: -275.1, z: -679.1, a: 300, n: 4 },
      { name: 'UBC Bookstore', x: -420.9, z: -513.8, a: 119, n: 4 },
      { name: 'Orca House', x: -409.5, z: -911.3, a: 296, n: 4 },
      { name: 'Pharmaceutical Sciences', x: 99.6, z: -232.7, a: 209, n: 4 },
      { name: 'Place Vanier', x: -1031.2, z: -516.5, a: 208, n: 4 },
      { name: 'Agronomy & East Mall', x: -138.6, z: -130, a: 27, n: 4 },
      { name: 'Acadia Park', x: 537.1, z: -252.2, a: 297, n: 4 },
      { name: 'Thunderbird Parkade', x: 184.7, z: -124.3, a: 166, n: 4 },
      { name: 'Thunderbird & Thunderbird', x: -247.3, z: 80.8, a: 299, n: 4 },
      { name: 'Binning & Wesbrook', x: 889.3, z: 1088.7, a: 189, n: 4 },
      { name: 'Brock Commons', x: -600.7, z: -963.6, a: 208, n: 4 },
      { name: 'West Mall Swing Space', x: -719.5, z: -287.1, a: 298, n: 4 },
      { name: 'Wesbrook Village', x: 604, z: 617.9, a: 31, n: 4 },
      { name: 'Totem Park', x: -552.1, z: 220.9, a: 117, n: 4 },
    ],
    // Loan coupes for the car meets (activities/races/coursedata.js): eight club coupes per meetup lot. The Rose Garden lot is an
    // unstriped asphalt strip beside its access road, so they stand nose-out in a row on its inland side; at Spanish Banks they
    // take bays 1 to 8 of the north stall row (data.stalls), nose-in facing the water. Parked cars on those spots stand aside.
    loan: [
      ...[[-1011.8, -971.3], [-1009.4, -973.2], [-1007.1, -975.1], [-1004.7, -977], [-1002.4, -978.9], [-1000.1, -980.7], [-997.7, -982.6], [-995.4, -984.5]].map(([x, z]) => ({ name: 'Rose Garden lot', kind: 'coupe', x, z, a: 38.8 })),
      ...[[1534.8, -1885.3], [1532.1, -1885.7], [1529.4, -1886.1], [1526.7, -1886.5], [1524.1, -1886.8], [1521.4, -1887.2], [1518.7, -1887.6], [1516, -1888]].map(([x, z]) => ({ name: 'Spanish Banks Central Parking Lot', kind: 'coupe', x, z, a: 172 })),
    ],
    // Boat launches. OSM has no marina, slipway or pier on campus, so these are placed by hand on the terrain's shoreline:
    // Spanish Banks below the Central Parking Lot, the Fraser foreshore and Wreck Beach. Piers run from x, z (where the
    // sand is 0.4 m above the water) out along heading a for len m. Rowboats on the beach rest with their stern on the sand.
    pier: [
      { name: 'Spanish Banks', x: 1541.4, z: -1920, a: 176, len: 24 },
      { name: 'Fraser foreshore', x: 459, z: 1697.5, a: -29, len: 24 },
    ],
    boat: [
      { name: 'Spanish Banks pier', kind: 'motorboat', x: 1544.6, z: -1930.8, a: 176 },
      { name: 'Spanish Banks pier', kind: 'rowboat', x: 1539.8, z: -1927.1, a: -4 },
      { name: 'Spanish Banks', kind: 'rowboat', x: 1550.8, z: -1925.4, a: 176 },
      { name: 'Spanish Banks', kind: 'rowboat', x: 1554.3, z: -1925.8, a: 176 },
      { name: 'Fraser foreshore pier', kind: 'motorboat', x: 451.6, z: 1706, a: -29 },
      { name: 'Fraser foreshore pier', kind: 'rowboat', x: 457.4, z: 1704.6, a: 151 },
      { name: 'Wreck Beach', kind: 'rowboat', x: -1309.6, z: -100.3, a: -95 },
      { name: 'Wreck Beach', kind: 'rowboat', x: -1309.1, z: -103.8, a: -95 },
      { name: 'Wreck Beach', kind: 'motorboat', x: -1319.3, z: -92.1, a: -95 },
    ],
  },
};

/**
 * The six parkades a bought car waits at for its keys (economy/actions.js `mktbuy`, `carkeys`): the kerb by each one's
 * motorcycle row, where the UBC Parking attendant stands. `id` is the first word of its name.
 */
export const PARKADES = PARKING.ubc.moto.filter((r) => / Parkade$/.test(r.name)).map(({ name, x, z, a }) => ({ id: name.split(' ')[0].toLowerCase(), name, x, z, a }));
