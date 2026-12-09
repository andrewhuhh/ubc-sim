// What the friends and messages endpoints' error codes say to the player, shared by the Friends and Messages apps and
// the chat commands (ui/chatcmds.js). Pure data.
export const FRIEND_ERRORS = { not_found: 'No player with that code.', self: "That's your code.", rate_limited: 'Too many requests. Try later.', friends_full: 'Your friends list is full.' };
export const DM_ERRORS = { rate_limited: 'Slow down a little.', wait_reply: 'Wait for a reply first.', not_found: "Can't message this player.", not_sent: 'Message not sent', muted: "You're muted.", bad_message: '',
  duplicate: 'Already sent.', too_long: 'Too long for now.', no_links: 'Links unlock soon.', new_dm: 'For now, message players nearby or who messaged you.' };
export const WAVE_ERRORS = { muted: "You're muted.", friends: 'Friends only.', offline: "They're offline.", unavailable: "Can't wave right now.", pair: 'You waved recently.', rate: 'Slow down a little.' };
export const NEW_PLAYER = new Set(['too_long', 'no_links', 'new_dm']);
