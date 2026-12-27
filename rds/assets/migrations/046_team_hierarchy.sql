-- [changmen 扩展] 团队层级：parent_team_id 指向上级团队，NULL 表示顶级团队。
BEGIN;
ALTER TABLE teams ADD COLUMN IF NOT EXISTS parent_team_id text NULL;
ALTER TABLE teams DROP CONSTRAINT IF EXISTS teams_parent_team_id_fkey;
ALTER TABLE teams ADD CONSTRAINT teams_parent_team_id_fkey
  FOREIGN KEY (parent_team_id) REFERENCES teams(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_teams_parent_team_id ON teams(parent_team_id);
COMMIT;
