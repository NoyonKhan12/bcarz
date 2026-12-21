BEGIN;
CREATE TABLE IF NOT EXISTS customer_inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers,
  kind text NOT NULL CHECK (kind IN ('support', 'business')),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 2 AND 120),
  organization text CHECK (char_length(organization) BETWEEN 2 AND 120),
  message text NOT NULL CHECK (char_length(message) BETWEEN 10 AND 2000),
  request_key uuid NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'CLOSED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'business') = (organization IS NOT NULL)),
  UNIQUE (customer_id, request_key)
);
CREATE INDEX IF NOT EXISTS customer_inquiries_created ON customer_inquiries (customer_id, created_at DESC);
COMMIT;
