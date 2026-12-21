BEGIN;

CREATE TABLE IF NOT EXISTS booking_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings,
  quote_id uuid NOT NULL REFERENCES quotes,
  customer_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'PROPOSED' CHECK (status IN ('PROPOSED', 'ACCEPTED', 'EXPIRED', 'CANCELLED')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (quote_id),
  FOREIGN KEY (quote_id, customer_id) REFERENCES quotes (id, customer_id)
);
-- At most one pending reschedule proposal per booking at a time.
CREATE UNIQUE INDEX IF NOT EXISTS booking_changes_one_pending ON booking_changes (booking_id) WHERE status = 'PROPOSED';

COMMIT;
