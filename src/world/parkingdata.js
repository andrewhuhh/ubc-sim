// Street-level parking for parked two-wheelers, in world metres (x east, z south) and headings in degrees.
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
  },
};
