BEGIN;

CREATE TABLE IF NOT EXISTS request_throttles (
  scope text NOT NULL,
  key text NOT NULL,
  window_count integer NOT NULL DEFAULT 0,
  window_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, key)
);

COMMIT;
