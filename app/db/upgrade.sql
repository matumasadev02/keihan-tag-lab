-- Run as the local database owner with psql -v ON_ERROR_STOP=1.
\getenv app_password APP_PASSWORD
BEGIN;
SELECT pg_advisory_xact_lock(61001);
SELECT format('CREATE ROLE lab_api LOGIN PASSWORD %L', :'app_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'lab_api')
\gexec
CREATE SCHEMA IF NOT EXISTS lab;
CREATE TABLE IF NOT EXISTS lab.schema_version (
  id integer PRIMARY KEY CHECK (id = 1),
  version integer NOT NULL
);
INSERT INTO lab.schema_version VALUES (1, 1) ON CONFLICT (id) DO NOTHING;
DO $$
BEGIN
  IF (SELECT version FROM lab.schema_version WHERE id = 1) NOT IN (1, 2, 3, 4, 5) THEN
    RAISE EXCEPTION 'Unexpected schema version';
  END IF;
END $$;
GRANT USAGE ON SCHEMA lab TO lab_api;
GRANT SELECT ON lab.schema_version TO lab_api;

-- One fixed plan, first inning only. Removing a room revokes both seats.
CREATE TABLE IF NOT EXISTS lab.lobby (
  id uuid PRIMARY KEY,
  invitation text UNIQUE,
  expires_at timestamptz NOT NULL,
  host_key text UNIQUE NOT NULL,
  guest_key text UNIQUE,
  host_runs boolean NOT NULL,
  plan uuid NOT NULL,
  host_ready boolean NOT NULL DEFAULT false,
  guest_ready boolean NOT NULL DEFAULT false,
  host_revision integer NOT NULL DEFAULT 0,
  guest_revision integer NOT NULL DEFAULT 0,
  CHECK ((guest_key IS NULL) = (invitation IS NOT NULL)),
  CHECK (guest_key IS NOT NULL OR NOT (host_ready OR guest_ready))
);
CREATE INDEX IF NOT EXISTS lobby_expiry ON lab.lobby(expires_at);
GRANT SELECT, INSERT, DELETE ON lab.lobby TO lab_api;
GRANT UPDATE (guest_key, invitation, plan, host_ready, guest_ready, host_revision, guest_revision)
  ON lab.lobby TO lab_api;
UPDATE lab.schema_version SET version = 2 WHERE id = 1 AND version = 1;
-- Shared state only. Team-specific revisions continue to guard ready requests.
ALTER TABLE lab.lobby ADD COLUMN IF NOT EXISTS state_revision bigint NOT NULL DEFAULT 0;
ALTER TABLE lab.lobby ADD COLUMN IF NOT EXISTS safety_stopped boolean NOT NULL DEFAULT false;
GRANT UPDATE (state_revision, safety_stopped) ON lab.lobby TO lab_api;
UPDATE lab.schema_version SET version = 3 WHERE id = 1 AND version = 2;
-- One bounded journal per room, deleted with the session.
ALTER TABLE lab.lobby ADD COLUMN IF NOT EXISTS simulation jsonb;
GRANT UPDATE (simulation) ON lab.lobby TO lab_api;
UPDATE lab.schema_version SET version = 4 WHERE id = 1 AND version = 3;
-- Keep the expected digest separate from the journal. Never refresh it when
-- reapplying v5 or stopping a room with damaged data.
ALTER TABLE lab.lobby ADD COLUMN IF NOT EXISTS simulation_checksum bytea;
CREATE OR REPLACE FUNCTION lab.journal_checksum(uuid, uuid, boolean, text, text, jsonb)
RETURNS bytea LANGUAGE sql STABLE STRICT
AS $$
  SELECT sha256(convert_to(jsonb_build_array($1, $2, $3, $4, $5, $6)::text, 'UTF8'))
$$;
UPDATE lab.lobby
SET simulation_checksum = lab.journal_checksum(id, plan, host_runs, host_key, guest_key, simulation)
WHERE simulation IS NOT NULL AND (SELECT version FROM lab.schema_version WHERE id=1) = 4;
GRANT UPDATE (simulation_checksum) ON lab.lobby TO lab_api;
UPDATE lab.schema_version SET version = 5 WHERE id = 1 AND version = 4;
COMMIT;
