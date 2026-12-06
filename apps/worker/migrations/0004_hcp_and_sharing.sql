-- Exact HCP + rating gender/target profile (keeps player_profile.handicap INTEGER untouched)
ALTER TABLE player_profile ADD COLUMN hcp_profile_json TEXT;
ALTER TABLE player_profile ADD COLUMN hcp_profile_updated_at INTEGER NOT NULL DEFAULT 0;

-- Opt-in live sharing with accepted friends on active rounds
ALTER TABLE live_rounds ADD COLUMN share_with_friends INTEGER NOT NULL DEFAULT 0;

-- Opt-in public share links for completed rounds (zero-login scorecard + 3D Relive)
-- hole_n = 0 represents the full round; 1..36 represents a highlighted single hole.
CREATE TABLE IF NOT EXISTS shared_rounds (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  course_slug TEXT NOT NULL,
  round_id INTEGER NOT NULL,
  hole_n INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_shared_rounds_owner ON shared_rounds(user_id, course_slug, round_id, hole_n);
