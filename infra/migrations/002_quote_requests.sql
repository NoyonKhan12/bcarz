BEGIN;
CREATE TABLE IF NOT EXISTS quote_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL CHECK (phone ~ '^[+]8801[3-9][0-9]{8}$'),
  pickup text NOT NULL CHECK (char_length(pickup) BETWEEN 2 AND 120),
  destination text NOT NULL CHECK (char_length(destination) BETWEEN 2 AND 120),
  pickup_at timestamptz NOT NULL,
  locale text NOT NULL CHECK (locale IN ('en','bn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  response_due_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'QUOTED', 'CLOSED')),
  UNIQUE (phone, pickup, destination, pickup_at)
);
CREATE INDEX IF NOT EXISTS quote_requests_queue ON quote_requests (response_due_at, id) WHERE status = 'PENDING';
CREATE INDEX IF NOT EXISTS quote_requests_customer ON quote_requests (phone, created_at DESC);
COMMIT;
