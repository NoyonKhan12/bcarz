BEGIN;
ALTER TABLE service_rates DROP CONSTRAINT IF EXISTS service_rates_service_check;
ALTER TABLE service_rates ADD CONSTRAINT service_rates_service_check
  CHECK (service IN ('city', 'airport', 'interdistrict', 'return'));
COMMIT;
