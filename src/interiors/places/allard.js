import { override } from '../templates.js';
import { Plan, U, W, C, CEIL, FORUM, uw } from './allard/plan.js';
import { street, lounges } from './allard/atrium.js';
import { forum } from './allard/forum.js';
import { moot } from './allard/court.js';

// Allard Hall (Peter A. Allard School of Law, Diamond Schmitt Architects with CEI, 2011), the ground floor's public
// slice: the East Mall entrance and the atrium street (room 100) past the lifts, the student lounge (124) behind the
// south plaza doors, the three-storey Franklin Lew Forum (101) with its telescopic seats and its glass wall onto the
// reflecting-pool courtyard, Lounges 102 and 103 and the open stair's well, and the Moot Court Room (106, Farris Hall).
// Offices, classrooms and the upper floors stay closed. Laid out from the architect's published ground floor plan and
// section, Allard's first floor plan, UBC's OSIS plan and the published photos (sources per space in the Mapper drive,
// handoffs/AGA-366).

override({ id: 2514 }, function* (room) {
  room.levels = [0];
  room.names = ['Ground floor'];
  const P = new Plan(room);

  // Entrances: the main doors on East Mall (the west vestibule, 180), the south plaza doors out of the student lounge
  // (the OSM entrance), and the Forum's glass doors to the courtyard.
  room.doors = [];
  const door = (u, w, wide, o = {}) => {
    const d = room.door(...P.at(u, w), { w: wide, ...o });
    return d && uw(d.s, d.t);
  };
  // The East Mall door stands under a flat dark canopy (Commons 2011 and 2013), at grade with push-button doors.
  const west = door(0, (W.south + W.north) / 2, 2.0, { canopy: 2.0 }), south = door(21.6, 0, 2.0), court = door(25.0, W.glass, 1.8);
  yield;

  // Floors: polished concrete in the vestibule, the street and the lounge, the Forum's red-brown wood strip, slate in
  // the lounges and the stair well, the moot court's charcoal carpet.
  P.slab(0, [0, U.cafe, W.south, W.north], { color: C.polished });
  P.slab(0, [U.cafe, U.east, 0, W.north], { color: C.polished });
  P.slab(0, [U.bay, U.forumE, W.north, W.glass + 0.1], { color: C.wood });
  P.slab(0, [U.forumE, U.east, W.north, W.lounge], { color: C.slate });
  P.slab(0, [U.east, U.block, W.st1, W.lounge], { color: C.slate });
  P.slab(0, [U.forumE, U.block, W.lounge, W.top3], { color: C.slate });
  P.slab(0, [U.block, U.court, W.courtS, W.court], { color: C.carpet });
  yield;

  // Ceilings: the ground storey's (the floor of Level 2) over the street, the lounges and the moot court; the Forum's
  // wood slats at the Level 4 slab; the stair well open to the skylit roof.
  const under = { color: C.concrete };
  P.slab(1, [0, U.east, W.south, W.north], { ...under, under: C.ceiling, y: CEIL });
  P.slab(1, [U.cafe, U.east, 0, W.south], { ...under, under: C.ceiling, y: CEIL });
  P.slab(1, [U.east, U.block, W.courtS, W.st1], { ...under, under: C.ceiling, y: CEIL });
  P.slab(1, [U.forumE, U.east, W.north, W.lounge], { ...under, under: C.fir, y: CEIL });
  P.slab(1, [U.forumE, U.block, W.lounge, W.top3], { ...under, under: C.fir, y: CEIL });
  P.slab(1, [U.block, U.court, W.courtS, W.court], { ...under, under: C.ceiling, y: CEIL });
  P.slab(1, [U.bay, U.forumE, W.north, W.glass + 0.1], { ...under, under: C.fir, y: FORUM });
  P.slab(1, [U.east, U.block, W.st1, W.lounge], { ...under, under: C.ceiling, y: room.H - 0.6 });
  yield;

  yield* street(P, { west, south });
  yield* lounges(P);
  yield* forum(P, { court });
  yield* moot(P);
}, { grade: true });
