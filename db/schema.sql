CREATE TABLE IF NOT EXISTS buildings (
  id SERIAL PRIMARY KEY,
  owner TEXT NOT NULL,
  mint TEXT NOT NULL,
  name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN ('studio','tower')),
  created_at DOUBLE PRECISION NOT NULL,
  legacy_builder TEXT,
  UNIQUE (owner,mint)
);
CREATE TABLE IF NOT EXISTS used_nonces (
  nonce TEXT PRIMARY KEY,
  expires_at DOUBLE PRECISION NOT NULL
);
ALTER TABLE buildings ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'community';
ALTER TABLE buildings ADD COLUMN IF NOT EXISTS migrated_at DOUBLE PRECISION;
ALTER TABLE buildings ADD COLUMN IF NOT EXISTS admission_cap DOUBLE PRECISION;
ALTER TABLE buildings ADD COLUMN IF NOT EXISTS migration_pool TEXT;
CREATE TABLE IF NOT EXISTS discovery_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  generation TEXT,
  deployment TEXT,
  last_enqueued DOUBLE PRECISION NOT NULL DEFAULT 0,
  last_started DOUBLE PRECISION NOT NULL DEFAULT 0,
  last_finished DOUBLE PRECISION NOT NULL DEFAULT 0,
  lease_until DOUBLE PRECISION NOT NULL DEFAULT 0,
  last_error TEXT,
  cursor TEXT,
  scan_before TEXT,
  scan_head TEXT,
  started_at DOUBLE PRECISION NOT NULL
);
ALTER TABLE discovery_state ADD COLUMN IF NOT EXISTS paused BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE IF NOT EXISTS migration_transactions (
  signature TEXT PRIMARY KEY,
  block_time DOUBLE PRECISION NOT NULL,
  check_after DOUBLE PRECISION NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS migration_candidates (
  mint TEXT PRIMARY KEY,
  pool TEXT,
  proof_signature TEXT,
  discovered_at DOUBLE PRECISION NOT NULL,
  migrated_at DOUBLE PRECISION,
  checked_at DOUBLE PRECISION,
  check_after DOUBLE PRECISION NOT NULL DEFAULT 0,
  market_cap DOUBLE PRECISION,
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS migration_candidates_due ON migration_candidates(check_after);
CREATE INDEX IF NOT EXISTS migration_transactions_due ON migration_transactions(check_after);

ALTER TABLE buildings ADD COLUMN IF NOT EXISTS demolished_at DOUBLE PRECISION;
ALTER TABLE buildings ADD COLUMN IF NOT EXISTS demolition_cap DOUBLE PRECISION;
ALTER TABLE buildings ADD COLUMN IF NOT EXISTS retirement_reason TEXT;
ALTER TABLE migration_candidates ADD COLUMN IF NOT EXISTS pool_created BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS standing_plots ON buildings(id) WHERE demolished_at IS NULL;
