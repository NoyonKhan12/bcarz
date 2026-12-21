BEGIN;
-- Console trend metrics need a booking creation time. Backfill historical rows with the
-- closest recoverable anchor: the demo payment time, else the hold window start (the quote
-- grants a 15-minute hold, so expires_at - 15 minutes reconstructs creation for far-future pickups).
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS created_at timestamptz;
UPDATE bookings SET created_at = COALESCE(
  (SELECT demo.created_at FROM demo_collections demo WHERE demo.booking_id = bookings.id),
  bookings.expires_at - interval '15 minutes'
)
WHERE created_at IS NULL;
ALTER TABLE bookings ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE bookings ALTER COLUMN created_at SET NOT NULL;
CREATE INDEX IF NOT EXISTS bookings_created_at ON bookings (created_at);
COMMIT;
