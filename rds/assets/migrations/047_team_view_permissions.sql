BEGIN;
CREATE TABLE IF NOT EXISTS user_team_view_permissions (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  team_id text NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, team_id)
);

-- Resolve names once. Never grant access to a future account with a reused name.
-- Skip absent or ambiguous names on installations with different departments.
WITH requested(login, department) AS (
  VALUES ('GB14', 'CW'), ('GB12', 'CW'), ('GB12', 'KK')
)
INSERT INTO user_team_view_permissions(user_id, team_id)
SELECT min(u.id::text)::uuid, min(t.id)
FROM requested r
JOIN users u ON lower(u.user_name) = lower(r.login)
JOIN teams t ON lower(t.name) = lower(r.department)
GROUP BY r.login, r.department
HAVING count(*) = 1
ON CONFLICT DO NOTHING;
COMMIT;
