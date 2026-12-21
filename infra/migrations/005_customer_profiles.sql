BEGIN;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS profile_required boolean NOT NULL DEFAULT false;
ALTER TABLE customers ALTER COLUMN profile_required SET DEFAULT true;
COMMIT;
