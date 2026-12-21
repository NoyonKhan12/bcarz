BEGIN;

CREATE TABLE IF NOT EXISTS customer_identities (
  provider text NOT NULL CHECK (provider IN ('email', 'google', 'apple')),
  subject text NOT NULL,
  customer_id uuid NOT NULL REFERENCES customers (id),
  PRIMARY KEY (provider, subject)
);
CREATE INDEX IF NOT EXISTS customer_identities_customer ON customer_identities (customer_id);

CREATE TABLE IF NOT EXISTS customer_identity_grants (
  token_hash text PRIMARY KEY,
  provider text NOT NULL CHECK (provider IN ('email', 'google', 'apple')),
  subject text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS customer_identity_grants_expiry ON customer_identity_grants (expires_at);

CREATE TABLE IF NOT EXISTS customer_oauth_flows (
  state_hash text PRIMARY KEY,
  browser_hash text NOT NULL,
  provider text NOT NULL CHECK (provider IN ('google', 'apple')),
  nonce text NOT NULL,
  verifier text NOT NULL,
  intent text,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS customer_oauth_flows_expiry ON customer_oauth_flows (expires_at);

CREATE TABLE IF NOT EXISTS customer_email_challenges (
  email_hash text PRIMARY KEY,
  browser_hash text NOT NULL,
  code_hash text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  delivered boolean NOT NULL DEFAULT false,
  used_at timestamptz,
  window_at timestamptz NOT NULL DEFAULT now(),
  window_count integer NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS customer_email_challenges_window ON customer_email_challenges (window_at);

CREATE TABLE IF NOT EXISTS customer_email_quota (
  singleton boolean PRIMARY KEY CHECK (singleton),
  window_at timestamptz NOT NULL DEFAULT now(),
  requests integer NOT NULL DEFAULT 1
);

COMMIT;
