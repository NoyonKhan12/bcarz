BEGIN;

CREATE TABLE IF NOT EXISTS driver_phone_challenges (
  phone text PRIMARY KEY,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  provider_sid text
);

CREATE TABLE IF NOT EXISTS driver_sessions (
  token_hash text PRIMARY KEY,
  resource_id uuid NOT NULL REFERENCES driver_profiles (resource_id),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS driver_sessions_expiry ON driver_sessions (expires_at);

CREATE TABLE IF NOT EXISTS assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings,
  resource_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'driver' CHECK (kind = 'driver'),
  state text NOT NULL CHECK (state IN ('OFFERED', 'ACCEPTED', 'DECLINED', 'RELEASED')),
  offered_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  FOREIGN KEY (kind, resource_id) REFERENCES resources (kind, id)
);
CREATE INDEX IF NOT EXISTS assignments_booking ON assignments (booking_id, offered_at DESC);
CREATE INDEX IF NOT EXISTS assignments_resource ON assignments (resource_id, state);
-- At most one live (not yet declined/released) driver assignment per booking at a time.
CREATE UNIQUE INDEX IF NOT EXISTS assignments_one_live ON assignments (booking_id) WHERE state IN ('OFFERED', 'ACCEPTED');

CREATE TABLE IF NOT EXISTS trip_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings,
  resource_id uuid,
  event_type text NOT NULL CHECK (event_type IN ('ARRIVED', 'STARTED', 'ENDED', 'INCIDENT')),
  client_event_id text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  odometer integer CHECK (odometer IS NULL OR odometer >= 0),
  severity text CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH')),
  notes text,
  UNIQUE (booking_id, client_event_id)
);
CREATE INDEX IF NOT EXISTS trip_events_booking ON trip_events (booking_id, occurred_at);

COMMIT;
