# Payroll CRM

Self-serve payroll for Canadian small businesses. The plan and roadmap are in [PLAN.md](PLAN.md).

## Layout

| Path | What |
|---|---|
| `apps/web` | Next.js 16 app: employer portal, employee portal, `/admin` back office (later). EN/FR under `/en` and `/fr`. |
| `apps/worker` | Background jobs (pg-boss, stored in Postgres) |
| `packages/db` | Prisma schema, migrations, tenant scoping, audit log, field encryption |
| `packages/payroll-engine` | Pure payroll math (`Money` now; CPP/EI/tax in Phase 1) |
| `packages/payments` | `PaymentsProvider` interface + fake provider for development |

## First-time setup

Needs Node 22+ and PostgreSQL 15+ running locally.

```bash
npm install
createdb payrollcrm_dev && createdb payrollcrm_test
cp .env.example .env            # then fill in values (see comments in the file)
ln -s ../../.env apps/web/.env  # Next.js reads env from its own folder
npm run db:migrate              # applies migrations to payrollcrm_dev
DATABASE_URL=$TEST_DATABASE_URL npm run migrate:deploy -w @payroll/db
```

## Everyday commands

```bash
npm run dev          # web app on http://localhost:3000
npm run worker       # background jobs
npm test             # unit + DB integration tests (uses payrollcrm_test)
npm run typecheck
npm run lint
npm run build
npm run db:studio    # browse the database
```

End-to-end smoke test (needs a running server): `npm run build && npm run start -w @payroll/web`, then `npm run e2e -w @payroll/web`.

## Rules of the codebase

- **Money:** always `Money` (payroll engine) or integer cents (payments rail). Never JS floats.
- **Tenancy:** tenant-owned tables have `companyId`. Query them through `tenantDb(db, companyId)` after `requireMembership(...)`. Add every new tenant model to `TENANT_MODELS` in `packages/db/src/tenant.ts`.
- **Audit:** every change to payroll, employees, banking or permissions calls `recordAudit`. The table is append-only (enforced by a DB trigger).
- **Sensitive fields** (SIN, bank account numbers) are stored with `encryptField` and shown with `maskLast4`.
- **Auth:** 2FA is required for every account before it can reach `/app`. Server actions must re-check the session themselves.
- **Money movement** goes only through the `PaymentsProvider` interface, with an idempotency key on every call.
