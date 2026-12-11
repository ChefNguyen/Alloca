# Notification Engine verification — 2026-11-11

This records local verification of the implementation in the working tree. It does not change Jira status or assert that all Phase 1 features are complete.

## Executed checks

- `backend/mvnw.cmd -f backend/pom.xml verify`: PostgreSQL 16 Testcontainers, including notification read/settings, JWT HTTP ownership/role, reminder worker concurrency and scheduled/startup scan, alert concurrency/rollback and recovery/rebreach. Latest result: **402 unit/controller tests, 0 failures/errors, 1 skipped** (`DevSeedRunnerTest`), and **50 integration tests, 0 failures/errors/skips**. See command output for individual classes.
- `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/test-booking-live.ps1`: **PASS** against an ephemeral PostgreSQL container and local backend. Frontend API modules exercised login, booking creation/cancellation, confirmation/cancellation inbox, mark-one/read-all, Employee settings 403 and Admin settings update. No application/Supabase database was used.
- `npx --yes @redocly/cli lint docs/api/openapi.yaml`: **valid**.
- Frontend: **26 Node tests and 23 UI tests passed**; TypeScript/Vite build and oxlint completed successfully. Lint emitted existing warnings plus new `set-state-in-effect` warnings in `NotificationBell` and `Administration`; Vite warned about a bundle larger than 500 kB.

## Limits

The test plan contains more boundary, race and failure scenarios than the new tests above; passing this run does not establish every documented DoD criterion. Visual browser inspection was not automated. The booking completion job, floor map and email delivery remain outside this delivery. Render Free may sleep longer than the five-minute reminder catch-up window. Before deploying, review V5: it refuses to create the unique active-alert index if existing duplicate active episodes are present; it never deletes or silently resolves them.
