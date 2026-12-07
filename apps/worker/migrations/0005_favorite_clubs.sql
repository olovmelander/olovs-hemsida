-- Cross-device synced favorite clubs (JSON array of club IDs on player_profile)
ALTER TABLE player_profile ADD COLUMN favorite_clubs_json TEXT;
ALTER TABLE player_profile ADD COLUMN favorite_clubs_updated_at INTEGER NOT NULL DEFAULT 0;
