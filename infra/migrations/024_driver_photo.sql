BEGIN;

-- Opaque pointer to wherever a driver's photo is hosted (an external URL, or a storage key once
-- real object storage is introduced) -- there is no upload pipeline in this codebase yet, so this
-- is deliberately just a data field ops can set, matching the plan's "driver photo key" column.
ALTER TABLE driver_profiles ADD COLUMN IF NOT EXISTS photo_key text;

COMMIT;
