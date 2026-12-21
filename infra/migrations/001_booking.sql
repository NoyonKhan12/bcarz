BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE service_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service text NOT NULL CHECK (service IN ('city', 'airport', 'interdistrict')),
  pickup_zone text NOT NULL,
  destination_zone text NOT NULL,
  vehicle_class text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  total_paisa bigint NOT NULL CHECK (total_paisa > 0),
  advance_bps integer NOT NULL CHECK (advance_bps BETWEEN 1 AND 10000),
  duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
  turnaround_minutes integer NOT NULL CHECK (turnaround_minutes >= 0),
  cancellation_minutes integer NOT NULL CHECK (cancellation_minutes >= 0),
  published boolean NOT NULL DEFAULT false,
  UNIQUE (service, pickup_zone, destination_zone, vehicle_class, version)
);
CREATE UNIQUE INDEX service_rates_current
  ON service_rates (service, pickup_zone, destination_zone, vehicle_class) WHERE published;

CREATE TABLE resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('vehicle', 'driver')),
  branch text NOT NULL,
  vehicle_class text,
  eligible_until timestamptz NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  CHECK ((kind = 'vehicle') = (vehicle_class IS NOT NULL)),
  UNIQUE (kind, id)
);
CREATE INDEX resource_candidates ON resources (branch, kind, vehicle_class, eligible_until, id) WHERE enabled;

CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL UNIQUE CHECK (phone ~ '^[+]8801[3-9][0-9]{8}$')
);
CREATE TABLE quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers,
  rate_id uuid NOT NULL REFERENCES service_rates,
  occupied_window tstzrange NOT NULL,
  pickup_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  cancellation_at timestamptz NOT NULL,
  snapshot jsonb NOT NULL,
  UNIQUE (id, customer_id)
);
CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers,
  quote_id uuid NOT NULL UNIQUE,
  status text NOT NULL CHECK (status IN ('HELD','CONFIRMED','IN_PROGRESS','COMPLETED','CANCELLED','EXPIRED','NO_SHOW')),
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (quote_id, customer_id) REFERENCES quotes (id, customer_id)
);
CREATE INDEX bookings_expiry ON bookings (expires_at, id) WHERE status = 'HELD';
CREATE INDEX bookings_customer ON bookings (customer_id, id);
CREATE TABLE resource_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_type text NOT NULL,
  resource_id uuid NOT NULL,
  booking_id uuid REFERENCES bookings,
  occupied_window tstzrange NOT NULL,
  active boolean NOT NULL DEFAULT true,
  FOREIGN KEY (resource_type, resource_id) REFERENCES resources (kind, id),
  CHECK (NOT isempty(occupied_window) AND NOT lower_inf(occupied_window)
    AND NOT upper_inf(occupied_window) AND lower_inc(occupied_window) AND NOT upper_inc(occupied_window)),
  EXCLUDE USING gist (resource_type WITH =, resource_id WITH =, occupied_window WITH &&) WHERE (active)
);
CREATE INDEX reservations_booking ON resource_reservations (booking_id) WHERE active;
CREATE TABLE outbox_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key text NOT NULL UNIQUE,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  due_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  completed_at timestamptz,
  failed_at timestamptz
);
CREATE INDEX outbox_due ON outbox_events (due_at, id) WHERE completed_at IS NULL AND failed_at IS NULL;
COMMIT;
