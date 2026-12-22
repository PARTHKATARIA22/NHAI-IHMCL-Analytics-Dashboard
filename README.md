# IHMCL Closed-Loop Tolling Analytics Platform

Full-stack migration of the closed-loop tolling collection dashboard from Google Apps Script + Excel into a normalized React + Express + Supabase PostgreSQL application with role-based access control.

## Stack

- **Frontend (`/client`):** React 19, Vite, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts, SheetJS (`xlsx`)
- **Backend (`/server`):** Node.js, Express, TypeScript, `pg` (PostgreSQL pool), `@supabase/supabase-js`, `multer`, `xlsx`
- **Database & Auth:** Supabase (PostgreSQL 17 + Supabase Auth)

## Roles

- **`admin`:** Approve/suspend/delete users, toggle `can_view_dashboard`, assign stretches or specific plazas to `toll_plaza` users, upload/rollback Excel batches, view full analytics.
- **`ihmcl`:** Upload `.xls` / `.xlsx` summary files, view upload history, and view analytics (when enabled by Admin).
- **`toll_plaza`:** View collection analytics strictly scoped on the backend to Admin-assigned destination stretches and/or toll plazas.

## Setup

1. **Database schema:** Execute [`server/db/schema.sql`](server/db/schema.sql) in the Supabase SQL Editor to create all 9 normalized tables, indexes, baseline RLS rules, and initial `vehicle_classes` / `fare_types` lookup rows.
2. **Environment files:**
   - Copy `server/.env.example` to `server/.env` and set `DATABASE_URL` (use the IPv4 Session Pooler URL on port `5432`, URL-encoding any special characters in the password), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
   - Copy `client/.env.example` to `client/.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. **Install & run:**
   ```bash
   # Terminal 1 (Backend on http://localhost:5000)
   cd server
   npm install
   npm run dev

   # Terminal 2 (Frontend on http://localhost:5173)
   cd client
   npm install
   npm run dev
   ```
4. **Optional demo users:** `cd server && npm run seed:demo` (uses `DEMO_USER_PASSWORD` or defaults to `Ihmcl@123`).

## Key Data & Analytics Decisions

- **PostgreSQL `DATE` parsing (`server/src/db/pool.ts`):** Overrides `DATE` (OID `1082`) to return raw `YYYY-MM-DD` strings so UTC+ timezones (like IST) do not shift `2026-01-01` back to `2025-12-31`.
- **Excel ETL (`server/src/services/excelIngestion.ts`):** Uses `createRequire` for SheetJS CJS/ESM compatibility, handles both ISO text and Excel serial dates (`46082`), extracts plazas from both Sheet 1 and Sheet 2, resolves boundary plaza home stretches to prevent `(stretch_id, plaza_order)` collisions, merges duplicate composite keys before `UNNEST` bulk upsert, and normalizes rows whose `stretch` label disagrees with both plazas' home stretch.
- **Plaza-wise collection (`server/src/routes/analytics.ts`, `server/src/services/plazaAnalytics.ts`):** Totals aggregate every eligible transaction by its exit plaza (including cross-stretch origins), using the exit plaza’s home stretch and respecting month, vehicle class and payment filters. All available plazas or a single plaza can be selected. The raw origin/destination data is retained during ingestion. Toll plaza users see only collections at assigned exit plazas or exits in assigned stretches.

## Analytics API

- `GET /api/analytics/filters` returns authorised stretches, plazas, months and vehicle classes.
- `GET /api/analytics/summary?stretchId=1&plazaId=536123&months=2026-01-01&paymentMode=ALL` returns collection KPIs, plaza totals, class breakdowns and a `hasData` indicator. Omit `plazaId` to include all authorised plazas in the stretch. Optional `vehicleClassIds` and `months` are comma-separated lists. Legacy entry/exit and direction filters are rejected.
- Excel reports include Summary KPIs, Plaza Collection, Plaza Class Detail and Class Breakdown, using the same results as the dashboard.
- The original blueprint documents the previous journey-based algorithm for historical reference.

## Tests

Run `cd server && npm test` for the plaza collection and export regression tests. These tests use synthetic data and do not access your configured database.
