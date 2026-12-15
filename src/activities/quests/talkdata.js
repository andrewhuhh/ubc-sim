// PROTOTYPE (AGA-581): short conversations for Thunderbird Homecoming (questdata.js), one per step id, said when the
// player talks to the giver while that step is current. One to three short lines, each the giver's text or [who, text]
// ('me': the player); the last one names what to do.
// Only mechanics the game has: the Courier app, its Nearby jobs, the pin on the sender, the clock.
export const TALKS = {
  meet: ['You came! Homecoming is tonight.', ['me', 'What still needs doing?'], 'The grill\u2019s cold and the banners are stuck at a shop. Start with the grill: bring back any fish.'],
  fish: ['Any fish counts. The grill can\u2019t wait.'],
  deliver: ['Fish is on, thanks!', ['me', 'And the banners?'], 'Open Courier on your phone and take a Nearby job. Collect the bag from the sender at the pin, then hand it over before the clock runs out.'],
  bus: ['Banners are up.', 'Guests come by bus. Ride it once.'],
  market: ['We need raffle prizes.', 'List something on the Marketplace.'],
  skyline: ['The big banner goes on the roofs.', 'Find the Skyline crew up there.'],
  crew: ['Last thing: a party needs people.', 'Bring someone into the Nest, or send your invite link.'],
  done: ['Best Homecoming yet. Thank you.'],
};
