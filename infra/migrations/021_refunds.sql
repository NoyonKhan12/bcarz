BEGIN;

-- Creating a refund through the finance-gated endpoint is itself the approval step (no separate
-- two-person approval workflow for pilot scope), so rows start at APPROVED, not REQUESTED.
CREATE TABLE IF NOT EXISTS refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id uuid NOT NULL REFERENCES payment_obligations,
  collection_id uuid NOT NULL REFERENCES payment_collections,
  amount_paisa bigint NOT NULL CHECK (amount_paisa > 0),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 500),
  state text NOT NULL DEFAULT 'APPROVED' CHECK (state IN ('APPROVED', 'PROCESSING', 'COMPLETED', 'FAILED', 'MANUAL')),
  requested_by uuid NOT NULL REFERENCES staff_users,
  provider_refund_ref text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Only one non-failed refund attempt per collection, so a refund can't be requested twice for
-- the same money; a FAILED attempt can be retried by inserting a fresh row.
CREATE UNIQUE INDEX IF NOT EXISTS refunds_one_active_per_collection ON refunds (collection_id) WHERE state <> 'FAILED';
CREATE INDEX IF NOT EXISTS refunds_pending ON refunds (state) WHERE state IN ('APPROVED', 'PROCESSING');

COMMIT;
