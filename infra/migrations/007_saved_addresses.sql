BEGIN;
CREATE TABLE IF NOT EXISTS saved_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers,
  label text NOT NULL CHECK (char_length(label) BETWEEN 2 AND 60),
  address text NOT NULL CHECK (char_length(address) BETWEEN 3 AND 120),
  pin jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_id, label)
);
CREATE INDEX IF NOT EXISTS saved_addresses_customer ON saved_addresses (customer_id, created_at, id);
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS pickup_pin jsonb;
ALTER TABLE quote_requests ADD COLUMN IF NOT EXISTS destination_pin jsonb;
COMMIT;
