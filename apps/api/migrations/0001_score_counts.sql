-- How many finished games of each type ended on each score. Nothing about a
-- player is stored: no name, no address, no identifier.
CREATE TABLE score_counts (
  game_type TEXT NOT NULL,               -- all-10, punjab-5 (src/generated/game-types.json)
  score     INTEGER NOT NULL,            -- 0 to 100
  count     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (game_type, score)
);
