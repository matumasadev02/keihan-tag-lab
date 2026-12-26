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
  IF (SELECT version FROM lab.schema_version WHERE id = 1) <> 1 THEN
    RAISE EXCEPTION 'Unexpected schema version';
  END IF;
END $$;
GRANT USAGE ON SCHEMA lab TO lab_api;
GRANT SELECT ON lab.schema_version TO lab_api;
COMMIT;
