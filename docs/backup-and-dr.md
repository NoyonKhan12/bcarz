# Backup and disaster recovery requirements

No hosting provider has been chosen yet (per the architecture guide's own framing, this
is a parallel-track decision, not a code change). This document is deliberately
provider-agnostic: it states the *requirement* and a *restore-drill checklist* that's
actionable regardless of which managed Postgres (or self-hosted Postgres) ends up
running this. Once a provider is chosen, translate the steps below into that provider's
specific console/CLI commands and keep this document as the checklist you follow while
doing it.

## Requirement

- **RPO (recovery point objective): 15 minutes.** At most 15 minutes of committed writes
  may be lost in a disaster. This requires continuous WAL (write-ahead log) archiving —
  a periodic full/logical dump alone (e.g. nightly `pg_dump`) cannot meet a 15-minute RPO
  and is not sufficient on its own.
- **RTO (recovery time objective): 2 hours.** From declaring a disaster to the
  application serving traffic again against a restored, consistent database, end to end
  (provisioning a new instance, restoring, pointing the app at it, smoke-testing) must fit
  in 2 hours.
- **Point-in-time recovery (PITR)** must be enabled: the ability to restore to *any*
  timestamp within the retention window, not just to the moment of the last snapshot.
  This is what makes the migration-rollback procedure in
  `docs/migration-rollback-runbook.md` possible (restoring to "just before the bad
  migration's commit", an arbitrary timestamp, not a fixed daily snapshot boundary).
- **Retention**: keep enough WAL + base backups to restore to any point in at least the
  last 7 days. (Pilot-scale starting point — revisit based on actual incident/complaint
  turnaround time once there's production demand to learn from, per the guide's own
  "revisit using production demand" framing.)

### If self-hosting Postgres (no managed provider)

Managed Postgres providers (RDS, Cloud SQL, Neon, Supabase, Azure Database for
PostgreSQL, etc.) offer PITR as a built-in, documented feature — prefer one of those over
self-hosting specifically to get this for free. If self-hosting is unavoidable, the
requirement translates to: `archive_mode = on` with `archive_command` shipping WAL
segments continuously to object storage, a periodic `pg_basebackup` (e.g. daily) as the
base for replay, and a tool that manages the WAL-replay restore process (e.g. `pgBackRest`
or `WAL-G`) rather than hand-rolling WAL replay.

## What this does and does not cover

- **Covered**: the Postgres database — bookings, customers, payment records, audit log,
  outbox, everything in `infra/migrations/`.
- **Not covered by database restore alone**: state held by external providers (Twilio
  message/call records, Resend email records, SSLCOMMERZ transaction/refund records).
  These remain the system of record on the provider side regardless of what's in our
  database. This is exactly why `payments.ts`'s `reconcileBatch`/`processRefundBatch`
  exist — they're also the mechanism for re-discovering provider-side state after a
  restore drops some window of local writes. A restore drill should include confirming
  reconciliation successfully re-syncs a payment that the provider processed in the lost
  window but the restored database doesn't have.

## Restore-drill checklist

Run this drill before the first real pilot deploy, and at minimum quarterly afterward
(or before any major release that touches the payments/booking schema).

1. **Pick a drill timestamp** at least a few minutes in the past, after some real test
   traffic has flowed (bookings, a payment, an outbox event).
2. **Provision a new, separate database instance** restored to that timestamp via PITR.
   Do not restore over the live instance.
3. **Point a throwaway copy of the app stack** (`docker compose` with `DATABASE_URL`
   overridden, or an equivalent staging deploy) at the restored instance.
4. **Verify data landed correctly**: query the latest booking's `created_at` and confirm
   it matches what you'd expect for the drill timestamp (not later — confirming you
   didn't accidentally restore "latest", not the PITR point), and spot-check row counts
   on `bookings`, `payment_collections`, and `audit_events` against what you recorded
   before the drill.
5. **Verify the app actually works against the restored instance**: hit `GET /v1/health`
   and `GET /v1/ready` (the latter checks DB connectivity — added in this milestone) and
   run through one booking-read flow end to end.
6. **Verify reconciliation catches up**: if a payment was processed by the provider after
   the drill timestamp but before the live instance was taken down, confirm
   `payments.reconcileBatch()` picks it up against the restored database once resumed.
7. **Time the whole thing**, start (declare disaster) to finish (step 5 passing). Record
   it. If it exceeds the 2-hour RTO, that's the signal to invest in faster restore
   tooling (e.g. pre-provisioned standby, faster base-backup cadence) before relying on
   this as a real DR plan — don't just note it and move on.
8. **Tear down** the drill instance once verified; it's not production data.

Record each drill's date, measured RTO, and any gaps found. A drill that "mostly works"
but silently skips step 6 isn't a passed drill — the point of this exercise is to find
the gap under controlled conditions, not during a real incident.
