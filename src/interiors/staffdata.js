// What counter staff say when you talk to them (interiors/shopstaff.js), by the shop's interior layout (the `room` of its
// template in buildings/storetypes.js). Pure data.

const DEFAULT = ['Busy day.', 'Let me know if you need anything.', 'Exams have everyone in here late.', 'Nice to see a friendly face.'];

/** Lines per layout. A layout with no entry uses DEFAULT. */
export const STAFF_LINES = {
  cafe: ['The espresso machine has been going since seven.', 'Midterm season means double shots.', 'The window seats fill up first.', 'Oat milk is the most popular, by a lot.'],
  counter: ['Lunch rush starts right at noon.', 'Grab a table before the line starts.', 'We get a lot of regulars from the residences.', 'The line moves faster than it looks.'],
  bakery: ['Everything was baked this morning.', 'The cookies go fast after class lets out.', 'Smells good in here, right?'],
  line: ['Build it however you like.', 'Lunch rush starts right at noon.', 'Extra sauce is always the move.'],
  pizza: ['Fresh pie out in five.', 'A slice is the cheapest lunch in the building.'],
  dining: ['Grab a seat anywhere.', 'The noodles are made in-house.', 'Busy at lunch, quiet after two.'],
  hotpot: ['Hot pot is better with a group.', 'Careful, the broth is hot.'],
  pub: ['Trivia night is packed every week.', 'Bands play on the stage on weekends.', 'Mind the steps on the way down.'],
  aisles: ['Snacks are in the back, by the fridges.', 'We restock before exams.', 'Instant noodles sell out first, every term.'],
  pharmacy: ['Cold season is here.', 'The pharmacist is in until six.'],
  showroom: ['Just looking? Take your time.', 'New stock came in this week.'],
  boutique: ['Take your time looking around.', 'Everything here is local.'],
  bank: ['The machine out front is the quickest.', 'Student accounts are at the desk.'],
  salon: ['Walk-ins welcome after lunch.', 'Thinking of a new look?'],
  office: ['Take a number, someone will be right with you.', 'Most things are online now, but we are here too.'],
};

/** The lines a counter's staff says, for its tag's layout (`room`). */
export const staffLines = (room) => STAFF_LINES[room] || DEFAULT;
