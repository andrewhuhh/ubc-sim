// The system lines a ban posts to every room (server/bans.js picks one by index, net/multiplayer.js renders it).
// {name} is the banned player's name. Never the reason.
export const BAN_LINES = [
  '{name} has been expelled by the Dean\'s Office.',
  '{name}\'s student card has been deactivated. Campus Security escorted them off the premises.',
  '{name} was found in violation of Policy SC17 and is no longer enrolled.',
  '{name} has been placed on academic suspension. Their UPass has been revoked.',
  '{name} was escorted out of the Nest by Campus Security.',
  'The Senate has voted. {name} is no longer a member of the UBC community.',
  '{name}\'s Workday account has been closed. Please do not attempt to register.',
  '{name} has been sent to the Registrar and will not be coming back.',
  'Parking Services towed {name}. Permanently.',
  '{name} has been withdrawn from all courses, effective immediately.',
  'Campus Security has issued {name} a trespass notice.',
];
