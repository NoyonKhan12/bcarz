BEGIN;

ALTER TABLE trip_events ADD COLUMN IF NOT EXISTS resolved_at timestamptz;
ALTER TABLE trip_events ADD COLUMN IF NOT EXISTS resolved_by uuid REFERENCES staff_users (id);
ALTER TABLE trip_events ADD CONSTRAINT trip_events_resolution_only_for_incidents
  CHECK (resolved_at IS NULL OR event_type = 'INCIDENT');

COMMIT;
