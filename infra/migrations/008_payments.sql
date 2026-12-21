BEGIN;

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS booking_number bigint
  GENERATED ALWAYS AS IDENTITY (START WITH 100000);
CREATE UNIQUE INDEX IF NOT EXISTS bookings_number_unique ON bookings (booking_number);
CREATE INDEX IF NOT EXISTS bookings_customer_history ON bookings (customer_id, expires_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS payment_obligations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings,
  purpose text NOT NULL CHECK (purpose IN ('ADVANCE', 'BALANCE')),
  amount_paisa bigint NOT NULL CHECK (amount_paisa > 0),
  currency text NOT NULL CHECK (currency = 'BDT'),
  UNIQUE (booking_id, purpose)
);

CREATE TABLE IF NOT EXISTS payment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES payment_obligations,
  provider text NOT NULL,
  merchant_scope text NOT NULL,
  transaction_ref text NOT NULL,
  checkout_url text,
  open_token uuid,
  open_after timestamptz NOT NULL DEFAULT now(),
  check_token uuid,
  check_lease_until timestamptz,
  next_check_at timestamptz NOT NULL DEFAULT now(),
  last_notification_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  reconcile_until timestamptz NOT NULL DEFAULT now() + interval '7 days',
  UNIQUE (provider, merchant_scope, transaction_ref),
  UNIQUE (obligation_id)
);
CREATE INDEX IF NOT EXISTS payment_attempts_due ON payment_attempts (provider, merchant_scope, next_check_at, id)
  WHERE next_check_at <= reconcile_until;

CREATE TABLE IF NOT EXISTS payment_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES payment_obligations,
  attempt_id uuid NOT NULL REFERENCES payment_attempts,
  provider text NOT NULL,
  merchant_scope text NOT NULL,
  validation_id text NOT NULL,
  bank_transaction_id text NOT NULL,
  amount_paisa bigint NOT NULL CHECK (amount_paisa >= 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  disposition text NOT NULL CHECK (disposition IN ('APPLIED', 'REVIEW_RISK', 'REVIEW_AMOUNT', 'REVIEW_LATE', 'REVIEW_DUPLICATE')),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, merchant_scope, validation_id),
  UNIQUE (provider, merchant_scope, bank_transaction_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS payment_collections_one_applied ON payment_collections (obligation_id)
  WHERE disposition = 'APPLIED';
CREATE INDEX IF NOT EXISTS payment_collections_review ON payment_collections (obligation_id)
  WHERE disposition <> 'APPLIED';
CREATE INDEX IF NOT EXISTS payment_collections_attempt ON payment_collections (attempt_id);

COMMIT;
