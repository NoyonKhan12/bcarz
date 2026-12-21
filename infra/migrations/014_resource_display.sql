BEGIN;

ALTER TABLE resources ADD COLUMN IF NOT EXISTS display_name text;
ALTER TABLE resources ADD COLUMN IF NOT EXISTS display_name_bn text;
ALTER TABLE resources ADD COLUMN IF NOT EXISTS display_phone text;
ALTER TABLE resources ADD COLUMN IF NOT EXISTS display_model text;
ALTER TABLE resources ADD COLUMN IF NOT EXISTS display_plate text;

COMMIT;
