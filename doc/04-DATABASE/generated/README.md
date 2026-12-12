# DEV schema snapshot

Generated read-only from local DEV PostgreSQL on 2026-12-11. Goose reports migrations 0 through 24 applied. The SQL dump is schema-only (`pg_dump --schema-only --no-owner --no-privileges`); companion CSVs enumerate application columns, relations, foreign keys, and primary/unique/check constraints. No business rows are included. PostGIS-owned `spatial_ref_sys` and `geometry_columns` / `geography_columns` are excluded from the application DDL/ERD.

Canonical changes continue as ordered SQL migrations in `database/migrations/`; these files are snapshots, not migration inputs.
