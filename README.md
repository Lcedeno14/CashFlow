# CashFlow

[![CI](https://github.com/Lcedeno14/CashFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/Lcedeno14/CashFlow/actions/workflows/ci.yml)

Personal finance analytics. Import a bank CSV and see where your money goes, what repeats, what looks unusual, and where the month is likely to finish.

**Live:** [cashflow.luiscedeno.me](https://cashflow.luiscedeno.me). Choose **Explore the live demo** for a private workspace with 14 months of sample data; no account needed.

## What it does

- **Dashboard:** savings, income and spending against the previous period, category breakdown, budgets and monthly pace
- **Forecast:** month-end spending, with its measured error shown next to it
- **Recurring charges:** finds subscriptions by cadence and price, and points out increases
- **Unusual spending:** flags outliers per category
- **CSV import and export:** column matching, preview, row-level errors, and no duplicates on repeat uploads
- **Accounts:** Google or email sign-in, with admin, member and view-only roles

## How it works

```mermaid
flowchart LR
  UI[React pages] --> Actions[Server actions]
  Actions --> Guard[Permission check and validation]
  Guard --> Services[Services, scoped by user]
  UI --> SQL[Analytics SQL]
  Services --> DB[(PostgreSQL)]
  SQL --> DB
  SQL --> Pure[Forecast and detectors]
  Pure --> UI
```

| Path | Purpose |
|---|---|
| `lib/analytics/queries.ts` | Aggregates in SQL: CTEs, window functions, filtered sums |
| `lib/analytics/insights.ts` | Forecast, recurring and outlier detection as pure functions |
| `lib/services/` | All reads and writes, each scoped to the signed-in user |
| `lib/auth.ts`, `lib/rbac.ts` | Sign-in, sessions and permissions |
| `app/actions/` | Mutations: authorize, validate, run |

### Decisions worth knowing

- **Money is exact.** `DECIMAL(14,2)` in PostgreSQL and integer cents in TypeScript.
- **Dates are calendar dates.** A purchase on the 31st stays on the 31st in every timezone.
- **The forecast is tested against history.** It is replayed from the 15th of earlier months using only the data available then. Forecast = spent so far + recurring charges still due + typical daily spending for the days left.
- **Outliers use the median and MAD,** because one large purchase distorts a mean and standard deviation.
- **Sessions can be revoked.** Cookies hold an ID and a version; role and status are read from the database on each request.
- **Google sign-in can't be hijacked by pre-registration.** Linking to a password account that never verified its email removes that password and ends its sessions.
- **Admins can't see financial data.** The admin page shows account details only.

## Run it locally

Requires Node 22 and PostgreSQL.

```bash
cp .env.example .env   # then fill it in
npm install
npx prisma migrate deploy
npm run dev
```

Google sign-in is optional locally. Create an OAuth web client with the redirect URI `http://localhost:3000/api/auth/callback/google`.

## Tests

```bash
npm run test:unit
npm run test:integration   # TEST_DATABASE_URL: a local database ending in _test
npm run build && npm run test:e2e   # E2E_DATABASE_URL
```

CI runs lint, types, a dependency audit, all three suites, and a check that the schema and migrations agree. Vercel deploys `main`; only production builds apply migrations.

## Credits

Started as a GUI course project by Vedi, Veronica and Luis, later rebuilt by Luis Cedeno.
