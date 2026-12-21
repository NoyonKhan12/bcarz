BEGIN;

-- response_status = 0 is a placeholder meaning "claimed, handler still running"; a concurrent
-- request with the same key sees this and is told to retry rather than double-executing the write.
CREATE TABLE IF NOT EXISTS idempotency_records (
  actor_id uuid NOT NULL,
  operation text NOT NULL,
  idempotency_key text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 1 AND 100),
  request_hash text NOT NULL,
  response_status integer NOT NULL,
  response_body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id, operation, idempotency_key)
);

COMMIT;
