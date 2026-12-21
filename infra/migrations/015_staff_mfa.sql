BEGIN;

CREATE TABLE IF NOT EXISTS staff_login_attempts (
  email text PRIMARY KEY,
  failed_count integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS staff_mfa (
  staff_id uuid PRIMARY KEY REFERENCES staff_users,
  secret text NOT NULL,
  recovery_code_hashes text[] NOT NULL DEFAULT '{}',
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS staff_mfa_challenges (
  token_hash text PRIMARY KEY,
  staff_id uuid NOT NULL REFERENCES staff_users,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS staff_mfa_challenges_expiry ON staff_mfa_challenges (expires_at);

COMMIT;
