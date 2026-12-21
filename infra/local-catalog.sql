BEGIN;

UPDATE service_rates SET published = false
WHERE service = 'interdistrict' AND pickup_zone = 'dhaka' AND destination_zone = 'savar'
  AND vehicle_class = 'sedan' AND version = 1 AND total_paisa = 650000;

INSERT INTO service_rates (service, pickup_zone, destination_zone, vehicle_class, version, total_paisa,
  advance_bps, duration_minutes, turnaround_minutes, cancellation_minutes, published)
VALUES
  ('city', 'dhaka', 'savar', 'sedan', 1, 650000, 3000, 600, 90, 1440, true),
  ('city', 'savar', 'dhaka', 'sedan', 1, 650000, 3000, 600, 90, 1440, true),
  ('city', 'savar', 'savar', 'sedan', 1, 450000, 3000, 480, 60, 1440, true),
  ('city', 'dhaka', 'dhaka', 'suv', 1, 660000, 3000, 480, 60, 1440, true),
  ('city', 'dhaka', 'dhaka', 'mpv', 1, 740000, 3000, 480, 60, 1440, true),
  ('airport', 'airport', 'dhaka', 'suv', 1, 380000, 3000, 120, 60, 1440, true),
  ('airport', 'airport', 'dhaka', 'mpv', 1, 460000, 3000, 120, 60, 1440, true),
  ('airport', 'dhaka', 'airport', 'sedan', 1, 250000, 3000, 120, 60, 1440, true),
  ('airport', 'dhaka', 'airport', 'suv', 1, 380000, 3000, 120, 60, 1440, true),
  ('airport', 'dhaka', 'airport', 'mpv', 1, 460000, 3000, 120, 60, 1440, true),
  ('interdistrict', 'dhaka', 'gazipur', 'sedan', 1, 650000, 3000, 600, 90, 1440, true),
  ('interdistrict', 'dhaka', 'gazipur', 'suv', 1, 850000, 3000, 600, 90, 1440, true),
  ('interdistrict', 'dhaka', 'narayanganj', 'sedan', 1, 600000, 3000, 600, 90, 1440, true),
  ('interdistrict', 'dhaka', 'narayanganj', 'mpv', 1, 830000, 3000, 600, 90, 1440, true),
  ('return', 'dhaka', 'gazipur', 'sedan', 1, 1050000, 3000, 120, 90, 1440, true),
  ('return', 'dhaka', 'gazipur', 'suv', 1, 1400000, 3000, 120, 90, 1440, true),
  ('return', 'dhaka', 'narayanganj', 'sedan', 1, 950000, 3000, 120, 90, 1440, true),
  ('return', 'dhaka', 'narayanganj', 'mpv', 1, 1280000, 3000, 120, 90, 1440, true)
ON CONFLICT DO NOTHING;

INSERT INTO service_rates (service, pickup_zone, destination_zone, vehicle_class, version, total_paisa,
  advance_bps, duration_minutes, turnaround_minutes, cancellation_minutes, published)
SELECT sedan.service, sedan.pickup_zone, sedan.destination_zone, options.vehicle_class, 1,
  round(sedan.total_paisa * options.multiplier)::bigint,
  sedan.advance_bps, sedan.duration_minutes, sedan.turnaround_minutes, sedan.cancellation_minutes, true
FROM service_rates sedan
CROSS JOIN (VALUES ('micro', 1.65), ('hiace', 2.0), ('coaster', 3.25)) AS options(vehicle_class, multiplier)
WHERE sedan.vehicle_class = 'sedan' AND sedan.version = 1 AND sedan.published
  AND ((sedan.service = 'city' AND sedan.pickup_zone = 'dhaka' AND sedan.destination_zone = 'dhaka')
    OR (sedan.service = 'airport' AND sedan.pickup_zone = 'airport' AND sedan.destination_zone = 'dhaka')
    OR (sedan.service = 'airport' AND sedan.pickup_zone = 'dhaka' AND sedan.destination_zone = 'airport')
    OR (sedan.service IN ('interdistrict', 'return') AND sedan.pickup_zone = 'dhaka'
      AND sedan.destination_zone IN ('gazipur', 'narayanganj')))
ON CONFLICT DO NOTHING;

INSERT INTO resources (id, kind, branch, vehicle_class, eligible_until)
VALUES
  ('a6f01dea-f62c-4d5b-80fc-74314b5b5692', 'vehicle', 'dhaka', 'suv', 'infinity'),
  ('7fe82eb4-6ea4-4f11-b74c-766f6510b40d', 'vehicle', 'dhaka', 'mpv', 'infinity'),
  ('bd08c6e8-4c34-442d-9848-7f9430dad2e8', 'vehicle', 'dhaka', 'micro', 'infinity'),
  ('9853f61d-d2d0-4e83-955d-0e183e02fd4e', 'vehicle', 'dhaka', 'hiace', 'infinity'),
  ('2ac47a49-5c41-4ac2-8b37-841a76cb4b62', 'vehicle', 'dhaka', 'coaster', 'infinity'),
  ('f0780df6-918c-4bcf-9fd7-7ccd78a94a4f', 'driver', 'dhaka', NULL, 'infinity'),
  ('c42a1b86-1100-4f56-a37f-82f72c130216', 'driver', 'dhaka', NULL, 'infinity')
ON CONFLICT (id) DO NOTHING;

-- Customer-facing display details for the live trip status card
-- (see /v1/bookings/:id/assignment). Guards keep re-runs idempotent.
UPDATE resources SET display_name = 'Rafiqul Islam', display_name_bn = 'রফিকুল ইসলাম',
  display_phone = '+8801712345678'
WHERE id = 'f0780df6-918c-4bcf-9fd7-7ccd78a94a4f' AND display_name IS NULL;
UPDATE resources SET display_name = 'Nazmul Hasan', display_name_bn = 'নাজমুল হাসান',
  display_phone = '+8801812345678'
WHERE id = 'c42a1b86-1100-4f56-a37f-82f72c130216' AND display_name IS NULL;
UPDATE resources SET display_name = 'Tanvir Ahmed', display_name_bn = 'তানভীর আহমেদ',
  display_phone = '+8801912345678'
WHERE kind = 'driver' AND display_name IS NULL;

UPDATE resources SET display_model = 'Toyota Axio', display_plate = 'Dhaka Metro GA 11-2345'
WHERE kind = 'vehicle' AND vehicle_class = 'sedan' AND display_model IS NULL;
UPDATE resources SET display_model = 'Toyota Noah', display_plate = 'Dhaka Metro GA 12-3456'
WHERE kind = 'vehicle' AND vehicle_class = 'mpv' AND display_model IS NULL;
UPDATE resources SET display_model = 'Toyota Hiace High Roof', display_plate = 'Dhaka Metro GA 13-4567'
WHERE kind = 'vehicle' AND vehicle_class = 'micro' AND display_model IS NULL;
UPDATE resources SET display_model = 'Toyota Hiace', display_plate = 'Dhaka Metro GA 14-5678'
WHERE kind = 'vehicle' AND vehicle_class = 'hiace' AND display_model IS NULL;
UPDATE resources SET display_model = 'Toyota Coaster', display_plate = 'Dhaka Metro GA 15-6789'
WHERE kind = 'vehicle' AND vehicle_class = 'coaster' AND display_model IS NULL;
UPDATE resources SET display_model = 'Toyota Land Cruiser Prado', display_plate = 'Dhaka Metro GA 16-7890'
WHERE kind = 'vehicle' AND vehicle_class = 'suv' AND display_model IS NULL;

COMMIT;
