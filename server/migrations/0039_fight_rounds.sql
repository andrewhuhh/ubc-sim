-- Ball fight deathmatch rounds (server/fightpay.js). fight_rounds: one row per finished round with 2 or more fighters;
-- zone the fightzones.js id, fighters the number placed at the end, winner the 1st place's account (NULL for no
-- contest), reason how it ended ('score', 'time', 'empty' no contest, 'closed' by Zombie Night), shout 1 when the win
-- went out as a global shoutout (rate limited per room and per winner from here).
CREATE TABLE fight_rounds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room TEXT NOT NULL,
  zone TEXT NOT NULL,
  started INTEGER NOT NULL,
  ended INTEGER NOT NULL,
  fighters INTEGER NOT NULL,
  winner TEXT,
  reason TEXT NOT NULL,
  shout INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX fight_rounds_room ON fight_rounds(room, ended);
CREATE INDEX fight_rounds_winner ON fight_rounds(winner, ended);

-- fight_round_players: each fighter's line in a round. place 0 when not placed (left before the end); ms time in the
-- round; cents what the round paid them; opp the opponent they knocked out most (the pair the 24 h pair limit counts).
CREATE TABLE fight_round_players (
  round_id INTEGER NOT NULL REFERENCES fight_rounds(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  ended INTEGER NOT NULL,
  kos INTEGER NOT NULL DEFAULT 0,
  downs INTEGER NOT NULL DEFAULT 0,
  place INTEGER NOT NULL DEFAULT 0,
  ms INTEGER NOT NULL DEFAULT 0,
  cents INTEGER NOT NULL DEFAULT 0,
  opp TEXT,
  PRIMARY KEY (round_id, account_id)
) WITHOUT ROWID;
CREATE INDEX fight_round_players_pair ON fight_round_players(account_id, opp, ended);

-- Lifetime round totals on each account's per-zone row (0038): rounds played, wins, podiums (top 3) and best (the most
-- knockouts in one round).
ALTER TABLE fight_players ADD COLUMN rounds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE fight_players ADD COLUMN wins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE fight_players ADD COLUMN podiums INTEGER NOT NULL DEFAULT 0;
ALTER TABLE fight_players ADD COLUMN best INTEGER NOT NULL DEFAULT 0;
