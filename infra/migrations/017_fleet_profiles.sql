BEGIN;

CREATE TABLE IF NOT EXISTS driver_profiles (
  resource_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'driver' CHECK (kind = 'driver'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 100),
  name_bn text,
  phone text NOT NULL CHECK (phone ~ '^[+]8801[3-9][0-9]{8}$'),
  license_number text,
  license_expiry date,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (resource_id),
  FOREIGN KEY (kind, resource_id) REFERENCES resources (kind, id)
);

CREATE TABLE IF NOT EXISTS vehicle_profiles (
  resource_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'vehicle' CHECK (kind = 'vehicle'),
  model text NOT NULL CHECK (char_length(model) BETWEEN 2 AND 60),
  plate text NOT NULL CHECK (char_length(plate) BETWEEN 2 AND 20),
  color text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (resource_id),
  FOREIGN KEY (kind, resource_id) REFERENCES resources (kind, id)
);

-- Maintenance windows are ordinary resource_reservations rows with no booking_id, so they
-- participate in the same exclusion-constraint conflict checks that bookings already use.
ALTER TABLE resource_reservations ADD COLUMN IF NOT EXISTS reason text;

COMMIT;
