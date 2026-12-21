BEGIN;
INSERT INTO service_rates (service, pickup_zone, destination_zone, vehicle_class, version, total_paisa,
  advance_bps, duration_minutes, turnaround_minutes, cancellation_minutes, published)
VALUES
  ('city', 'dhaka', 'dhaka', 'sedan', 1, 450000, 3000, 480, 60, 1440, true),
  ('airport', 'airport', 'dhaka', 'sedan', 1, 250000, 3000, 120, 60, 1440, true),
  ('interdistrict', 'dhaka', 'savar', 'sedan', 1, 650000, 3000, 600, 90, 1440, true);
INSERT INTO resources (kind, branch, vehicle_class, eligible_until)
VALUES ('vehicle', 'dhaka', 'sedan', 'infinity'), ('driver', 'dhaka', NULL, 'infinity');
COMMIT;
