-- Banvy D1 migration 0003: social profiles, friendships, and normalized hole-level course stats.
-- Applied locally via `pnpm db:migrate:local` and remotely via `pnpm db:migrate:remote`.

PRAGMA foreign_keys = ON;

-- --------------------------------------------------- Social identity & privacy
ALTER TABLE player_profile ADD COLUMN display_name TEXT;
ALTER TABLE player_profile ADD COLUMN handle TEXT;
ALTER TABLE player_profile ADD COLUMN invite_code TEXT;
ALTER TABLE player_profile ADD COLUMN public_leaderboards INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_profile ADD COLUMN show_avatar INTEGER NOT NULL DEFAULT 1;
ALTER TABLE player_profile ADD COLUMN contribute_course_stats INTEGER NOT NULL DEFAULT 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_player_profile_handle
  ON player_profile(handle) WHERE handle IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_player_profile_invite_code
  ON player_profile(invite_code) WHERE invite_code IS NOT NULL;

-- ------------------------------------------- Round qualification & leaderboard indexes
ALTER TABLE rounds ADD COLUMN holes_scored INTEGER NOT NULL DEFAULT 0;
ALTER TABLE rounds ADD COLUMN picked_holes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE rounds ADD COLUMN par_played INTEGER NOT NULL DEFAULT 0;

-- Clean stale summary columns on any previously tombstoned rows.
UPDATE rounds
SET course_name = '',
    played_date = '',
    ended_at = NULL,
    tee = NULL,
    handicap = NULL,
    hole_count = 0,
    holes_played = 0,
    holes_scored = 0,
    picked_holes = 0,
    par_played = 0,
    strokes = 0,
    to_par = 0,
    points = NULL,
    putts = 0,
    fairways_hit = 0,
    fairways_tried = 0,
    greens_hit = 0,
    greens_tried = 0,
    record_json = '{}'
WHERE deleted_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_rounds_course_stroke
  ON rounds(course_slug, hole_count, holes_scored, picked_holes, to_par ASC, strokes ASC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_rounds_course_points
  ON rounds(course_slug, hole_count, holes_played, points DESC)
  WHERE deleted_at IS NULL AND points IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_rounds_course_date
  ON rounds(course_slug, played_date DESC)
  WHERE deleted_at IS NULL;

-- ------------------------------------------- Per-hole scores for course & cross-player stats
CREATE TABLE IF NOT EXISTS round_holes (
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  course_slug TEXT NOT NULL,
  round_id INTEGER NOT NULL,
  hole_n INTEGER NOT NULL,
  par INTEGER,
  strokes INTEGER,
  putts INTEGER,
  fairway TEXT CHECK (fairway IN ('hit', 'left', 'right') OR fairway IS NULL),
  picked INTEGER NOT NULL DEFAULT 0,
  gir INTEGER,
  PRIMARY KEY (user_id, course_slug, round_id, hole_n)
);
CREATE INDEX IF NOT EXISTS idx_round_holes_course_hole
  ON round_holes(course_slug, hole_n);

-- Backfill round_holes from existing active rounds.record_json.
INSERT OR IGNORE INTO round_holes (
  user_id, course_slug, round_id, hole_n, par, strokes, putts, fairway, picked, gir
)
SELECT
  r.user_id,
  r.course_slug,
  r.round_id,
  CAST(h.value ->> '$.n' AS INTEGER) AS hole_n,
  COALESCE(
    CASE WHEN json_type(h.value, '$.par') IN ('integer', 'real') THEN CAST(h.value ->> '$.par' AS INTEGER) END,
    CASE
      WHEN json_type(r.record_json, '$.pars[' || (CAST(h.value ->> '$.n' AS INTEGER) - 1) || ']') IN ('integer', 'real')
      THEN CAST(json_extract(r.record_json, '$.pars[' || (CAST(h.value ->> '$.n' AS INTEGER) - 1) || ']') AS INTEGER)
    END
  ) AS par,
  CASE
    WHEN h.value ->> '$.picked' = 1 THEN NULL
    WHEN json_type(h.value, '$.strokes') IN ('integer', 'real') THEN CAST(h.value ->> '$.strokes' AS INTEGER)
    ELSE NULL
  END AS strokes,
  CASE
    WHEN h.value ->> '$.picked' = 1 THEN NULL
    WHEN json_type(h.value, '$.putts') IN ('integer', 'real') THEN CAST(h.value ->> '$.putts' AS INTEGER)
    ELSE NULL
  END AS putts,
  CASE
    WHEN h.value ->> '$.fairway' IN ('hit', 'left', 'right') THEN h.value ->> '$.fairway'
    ELSE NULL
  END AS fairway,
  CASE WHEN h.value ->> '$.picked' = 1 THEN 1 ELSE 0 END AS picked,
  CASE
    WHEN (h.value ->> '$.picked' IS NULL OR h.value ->> '$.picked' != 1)
      AND json_type(h.value, '$.strokes') IN ('integer', 'real')
      AND json_type(h.value, '$.putts') IN ('integer', 'real')
      AND COALESCE(
        CASE WHEN json_type(h.value, '$.par') IN ('integer', 'real') THEN CAST(h.value ->> '$.par' AS INTEGER) END,
        CASE
          WHEN json_type(r.record_json, '$.pars[' || (CAST(h.value ->> '$.n' AS INTEGER) - 1) || ']') IN ('integer', 'real')
          THEN CAST(json_extract(r.record_json, '$.pars[' || (CAST(h.value ->> '$.n' AS INTEGER) - 1) || ']') AS INTEGER)
        END
      ) IS NOT NULL
    THEN CASE
      WHEN (CAST(h.value ->> '$.strokes' AS INTEGER) - CAST(h.value ->> '$.putts' AS INTEGER)) <= (
        COALESCE(
          CASE WHEN json_type(h.value, '$.par') IN ('integer', 'real') THEN CAST(h.value ->> '$.par' AS INTEGER) END,
          CAST(json_extract(r.record_json, '$.pars[' || (CAST(h.value ->> '$.n' AS INTEGER) - 1) || ']') AS INTEGER)
        ) - 2
      ) THEN 1 ELSE 0
    END
    ELSE NULL
  END AS gir
FROM rounds r, json_each(r.record_json, '$.holes') h
WHERE r.deleted_at IS NULL
  AND json_valid(r.record_json) = 1
  AND json_type(r.record_json, '$.holes') = 'array'
  AND json_type(h.value, '$.n') IN ('integer', 'real')
  AND CAST(h.value ->> '$.n' AS INTEGER) BETWEEN 1 AND 36;

-- Backfill holes_scored, picked_holes, par_played on existing active rounds.
UPDATE rounds
SET
  holes_scored = COALESCE((
    SELECT COUNT(*) FROM round_holes rh
    WHERE rh.user_id = rounds.user_id AND rh.course_slug = rounds.course_slug AND rh.round_id = rounds.round_id
      AND rh.picked = 0 AND rh.strokes IS NOT NULL
  ), 0),
  picked_holes = COALESCE((
    SELECT COUNT(*) FROM round_holes rh
    WHERE rh.user_id = rounds.user_id AND rh.course_slug = rounds.course_slug AND rh.round_id = rounds.round_id
      AND rh.picked = 1
  ), 0),
  par_played = COALESCE((
    SELECT SUM(COALESCE(rh.par, 0)) FROM round_holes rh
    WHERE rh.user_id = rounds.user_id AND rh.course_slug = rounds.course_slug AND rh.round_id = rounds.round_id
      AND rh.picked = 0 AND rh.strokes IS NOT NULL
  ), 0)
WHERE deleted_at IS NULL;

-- ---------------------------------------------------------- Symmetric friendships
CREATE TABLE IF NOT EXISTS friendships (
  user_low TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  user_high TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  requester_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'blocked')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  accepted_at INTEGER,
  CHECK (user_low < user_high),
  CHECK (requester_id = user_low OR requester_id = user_high),
  PRIMARY KEY (user_low, user_high)
);
CREATE INDEX IF NOT EXISTS idx_friendships_low_status
  ON friendships(user_low, status);
CREATE INDEX IF NOT EXISTS idx_friendships_high_status
  ON friendships(user_high, status);
