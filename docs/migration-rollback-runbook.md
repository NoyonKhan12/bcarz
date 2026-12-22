# Migration and rollback runbook

This repo has no down-migrations. Every migration in `infra/migrations/` is additive:
new tables, new nullable columns, new indexes/constraints that don't reject existing rows.
Nothing drops a column, drops a table, or changes a column's type. Two representative
examples:

```sql
-- infra/migrations/014_resource_display.sql
ALTER TABLE resources ADD COLUMN IF NOT EXISTS display_name text;
```

```sql
-- infra/migrations/024_driver_photo.sql
ALTER TABLE driver_profiles ADD COLUMN IF NOT EXISTS photo_key text;
```

Because every change is additive, the application code from *before* a migration keeps
working after it's applied (new nullable columns it doesn't know about are simply
ignored), and the application code from *after* a migration works whether or not the
previous release's rows have been backfilled. That's what makes "rollback" in this
system mean **redeploy the previous application image**, not "run the migration
backwards" — see the deploy-rollback section below.

## How migrations are actually applied today

Each `infra/migrations/NNN_name.sql` file is self-contained: `BEGIN; ... COMMIT;`. There
is no `schema_migrations` tracking table — the current mechanism (`compose.yaml`'s
one-shot `migrate` service, and the equivalent explicit file list in
`.github/workflows/ci.yml`) just runs every file in order with
`psql -v ON_ERROR_STOP=1 -f file1.sql -f file2.sql ...`. `psql -f` executes each file as
its own statement batch, so a failure partway through file *N* rolls back only file *N*'s
`BEGIN...COMMIT` block — files `1..N-1` stay applied, matching how `ON_ERROR_STOP=1`
behaves with multiple `-f` arguments.

`infra/migrations/013_district_rates.sql` is the one exception to strict numeric
ordering: it's demo seed data (synthetic fare rows for every district pair), gated
behind `DEMO_CHECKOUT=true` and intentionally applied *last*, after `024`, in both
`compose.yaml` and local verification — not because it has a schema dependency on later
migrations, but because it's seed data rather than schema and doesn't belong in a
pilot/production apply.

**Known gap, not fixed here**: migrations `001`–`013` were written before the
`IF NOT EXISTS` / `ON CONFLICT DO NOTHING` idempotency convention was adopted project-wide
(`001_booking.sql`'s `CREATE TABLE service_rates`, for example, has no `IF NOT EXISTS`).
Re-running the *full* file list against a database that already has those tables will
fail with "relation already exists". The one-shot `migrate` service and CI both get away
with this today because they only ever run once per environment lifetime (CI: a fresh
Postgres service container every run; compose: a fresh named volume on first `up`).
**Before this becomes a real multi-deploy production pipeline**, introduce a migration
*tracking* table or adopt a runner (e.g. `node-pg-migrate`, Flyway) that only applies
files not yet recorded as run — this is explicitly deferred alongside the rest of
"pick a cloud provider, then extend CI with a deploy stage" and isn't needed for the
single-apply dev/CI/pilot usage this repo has today.

## Pre-deploy checklist

1. Write the new migration as `infra/migrations/0NN_description.sql`, numbered after the
   current highest file. Keep it additive: `ADD COLUMN IF NOT EXISTS`, new tables, new
   indexes `CONCURRENTLY` where the table is expected to have production rows, new `CHECK`
   constraints only if you've confirmed no existing row violates them.
2. Add the file to both apply points that currently enumerate migrations explicitly:
   `compose.yaml` (`migrate` service's `command:` and matching `volumes:` mount) and
   `.github/workflows/ci.yml`'s "Apply database migrations" step.
3. Run it against a disposable copy of the current database first (a restored snapshot,
   or `docker compose up -d db && <apply 001..current> && <apply new file>`), not directly
   against a shared environment.
4. Deploy application code that can tolerate the column/table being absent *first* if the
   column is read before the migration that adds it has run everywhere (rolling deploys);
   otherwise order doesn't matter for additive changes.
5. Run the migration, then deploy the new application image, then smoke-test
   `GET /v1/health` and `GET /v1/ready` (added in this milestone) plus the specific flow
   the migration supports.

## Rollback procedure

**The common case — a bad application deploy, schema unaffected**: redeploy the previous
application container image. Nothing to undo in the database: additive schema means old
code never depended on the new column/table existing.

**A migration itself is the problem** (e.g. it was additive to the schema but wrote bad
data, or a `CHECK` constraint it added turns out to reject legitimate rows in
production): there is no down-migration to run. The only correct rollback is restoring
the database from a **point-in-time-recovery (PITR) snapshot** taken from just before the
migration ran, because hand-writing a reverse migration risks compounding the mistake
under time pressure. Concretely:

1. Stop traffic to the API and worker (scale to zero, or put the LB in maintenance mode)
   so nothing writes to the database during the restore.
2. Restore a new database instance from the PITR snapshot, targeting the timestamp
   immediately before the bad migration's `COMMIT`. (The exact restore command is
   provider-specific — see `docs/backup-and-dr.md`, which intentionally stays generic
   until a hosting provider is chosen.)
3. Point `DATABASE_URL` at the restored instance, redeploy the application image that
   was running *before* the bad migration (it's compatible with the pre-migration
   schema by construction, since the schema is additive-only), and resume traffic.
4. Any writes that happened between the snapshot and the stop-traffic step in (1) are
   lost — this is the RPO tradeoff documented in `docs/backup-and-dr.md`. Reconcile them
   from the provider side where possible (e.g. `payments.ts`'s `reconcileBatch` can
   re-discover payment collections the provider has a record of but the restored
   database doesn't).
5. Fix the migration file itself (as a new, forward-only, corrected migration) before
   attempting the deploy again.
