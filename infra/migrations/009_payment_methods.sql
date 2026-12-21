ALTER TABLE payment_attempts ADD COLUMN IF NOT EXISTS checkout_methods jsonb
  NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(checkout_methods) = 'array');
