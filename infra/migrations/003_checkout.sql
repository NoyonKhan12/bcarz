BEGIN;
CREATE TABLE IF NOT EXISTS phone_challenges (
  phone text PRIMARY KEY,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);
CREATE TABLE IF NOT EXISTS customer_sessions (
  token_hash text PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES customers,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS customer_sessions_expiry ON customer_sessions (expires_at);
CREATE TABLE IF NOT EXISTS demo_collections (
  booking_id uuid PRIMARY KEY REFERENCES bookings,
  amount_paisa bigint NOT NULL CHECK (amount_paisa > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS demo_refunds (
  booking_id uuid PRIMARY KEY REFERENCES demo_collections,
  amount_paisa bigint NOT NULL CHECK (amount_paisa > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE phone_challenges ADD COLUMN IF NOT EXISTS provider_sid text;
ALTER TABLE customer_sessions ADD COLUMN IF NOT EXISTS verified_by text NOT NULL DEFAULT 'demo';
ALTER TABLE customers ADD COLUMN IF NOT EXISTS verified_by text NOT NULL DEFAULT 'demo';
CREATE UNIQUE INDEX IF NOT EXISTS customers_phone_mode ON customers (phone, verified_by);
ALTER TABLE customers DROP CONSTRAINT IF EXISTS customers_phone_key;
COMMIT;
