BEGIN;
CREATE TABLE IF NOT EXISTS money_log_evidence (
  log_id bigint PRIMARY KEY REFERENCES money_logs(id) ON DELETE CASCADE,
  mime text NOT NULL CHECK (mime IN ('image/png', 'image/jpeg', 'image/webp')),
  image bytea NOT NULL CHECK (octet_length(image) > 0 AND octet_length(image) <= 1048576),
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL
);
COMMIT;
