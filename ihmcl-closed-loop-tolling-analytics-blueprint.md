# IHMCL Closed-Loop Tolling Analytics Platform — Project Blueprint

> Historical blueprint. The current dashboard uses exit-plaza collection aggregation instead of the journey-based path logic described below. See README.md for current behaviour.

## 1. Project Overview & Objective

We are migrating an existing Google Apps Script + Excel (`.xls`/`.xlsx`) closed-loop tolling analytics system to a scalable, full-stack web application.

### Tech Stack

* **Frontend:** React (Vite + TypeScript), Tailwind CSS, Lucide Icons, Recharts (for area/line charts), SheetJS (`xlsx`) for Excel export.
* **Backend:** Node.js + Express.js (TypeScript), `multer` + `xlsx` (for Excel parsing/ingestion), `@supabase/supabase-js` or `pg` (PostgreSQL client).
* **Database & Auth:** Supabase (PostgreSQL + Supabase Auth).

---

## 2. Role-Based Access Control (RBAC) & Hierarchy

The system has **3 user roles**:

1. **Admin (`admin`)**

   * Full system control: view, add, and delete any data or upload batch.
   * **User Verification:** Approve/reject/suspend newly registered `ihmcl` and `toll_plaza` accounts.
   * **Granular Visibility Assignment:**
     * Assign **one or more Stretches** to a Toll Plaza user (grants access to all plazas in those stretches).
     * Assign **one or more specific Toll Plazas** (within a stretch or across stretches) to a Toll Plaza user.
     * Control feature/module visibility for `ihmcl` and `toll_plaza` roles.

2. **IHMCL Personnel (`ihmcl`)**

   * Requires Admin verification (`is_verified = true`) before accessing the portal.
   * **Primary Function:** Upload raw `.xls` / `.xlsx` summary files directly via a drag-and-drop uploader.
   * Can view upload history/logs (and analytics dashboards if permitted by Admin).

3. **Toll Plaza User (`toll_plaza`)**

   * Requires Admin verification (`is_verified = true`).
   * **Scoped Analytics Only:** Can only visualize data for their Admin-assigned Stretches and/or Toll Plazas.
   * **Strict Backend Enforcement:** All API queries must filter results based on the authenticated user's assigned scope—never rely solely on frontend filtering.

---

## 3. Data Analysis & Critical Edge Cases (From Source Excel Sheets)

Based on the provided reference sheets, the ingestion pipeline **must** handle these real-world quirks:

1. **Incomplete Sheet 1 Metadata:**

   * Sheet 1 (`plaza_id`, `plaza_order`, `plaza_name`) may **not** contain all plazas or stretches.
   * Sheet 2 contains `stretch`, `entry_plaza_id`, `entry_plaza_order`, `entry_plaza_name`, `exit_plaza_id`, `exit_plaza_order`, `exit_plaza_name`.
   * **Rule:** During Excel upload, extract and upsert `stretches` and `plazas` from **both** Sheet 1 (if present) and Sheet 2 (`entry_*` and `exit_*` columns) so no plaza or order number is ever missed.

2. **Duplicate Composite Keys in Raw Excel:**

   * In Sheet 2 (e.g., `2026-03`, `536486 -> 536487`, `Car/Jeep/Van`, `ANNUALPASS_RETURN`, `AJE-2`), multiple rows exist with identical dimensions and different `total_amount` values.
   * **Rule:** During ETL ingestion, **aggregate** (`SUM(txn_count)` and `SUM(total_amount)`) by `(txn_month, stretch_id, entry_plaza_id, exit_plaza_id, vehicle_class_id, fare_type_id)` before inserting/upserting into the database.

3. **Payment Mode Categorization (`ETC` vs `Annual Pass`):**

   * `fare_type` values include `FULL`, `RETURN`, `ANNUALPASS_RETURN`, `ANNUALPASS`, etc.
   * **Rule:** Categorize any `fare_type` containing `ANNUAL` (case-insensitive) as `payment_category = 'ANNUAL_PASS'`, and all others (`FULL`, `RETURN`, etc.) as `payment_category = 'ETC'`.

---

## 4. Normalized PostgreSQL Database Schema (3NF)

### 4.1 Core Domain Tables

```sql
-- 1. Stretches (e.g., AJE-1, AJE-2)
CREATE TABLE stretches (
    id SERIAL PRIMARY KEY,
    stretch_code VARCHAR(50) UNIQUE NOT NULL,
    stretch_name VARCHAR(150),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Plazas (Normalized: linked to stretch, stores order & name)
CREATE TABLE plazas (
    plaza_id INTEGER PRIMARY KEY, -- e.g., 536123
    stretch_id INTEGER NOT NULL REFERENCES stretches(id) ON DELETE CASCADE,
    plaza_order INTEGER NOT NULL, -- e.g., 1, 2, 3, 4
    plaza_name VARCHAR(150) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (stretch_id, plaza_order)
);

-- 3. Vehicle Classes (Lookup table to avoid string redundancy)
CREATE TABLE vehicle_classes (
    id SERIAL PRIMARY KEY,
    class_name VARCHAR(50) UNIQUE NOT NULL, -- e.g., 'Car/Jeep/Van', 'LCV', '3 Axle', 'Bus/Truck', '4 to 6 Axle', 'OSV'
    display_order INTEGER DEFAULT 0
);

-- 4. Fare Types (Lookup table with ETC vs ANNUAL_PASS mapping)
CREATE TABLE fare_types (
    id SERIAL PRIMARY KEY,
    fare_code VARCHAR(50) UNIQUE NOT NULL, -- e.g., 'FULL', 'RETURN', 'ANNUALPASS_RETURN'
    payment_category VARCHAR(20) NOT NULL CHECK (payment_category IN ('ETC', 'ANNUAL_PASS'))
);

-- 5. Upload Batches (Audit trail for IHMCL/Admin uploads & easy rollback/deletion)
CREATE TABLE upload_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    uploaded_by UUID NOT NULL REFERENCES auth.users(id),
    file_name VARCHAR(255) NOT NULL,
    row_count INTEGER DEFAULT 0,
    status VARCHAR(20) DEFAULT 'COMPLETED',
    uploaded_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Fact Table: Monthly Toll Transactions (Aggregated & Normalized)
CREATE TABLE toll_transactions (
    id BIGSERIAL PRIMARY KEY,
    txn_month DATE NOT NULL, -- Store '2026-01' as '2026-01-01' for native date range queries
    stretch_id INTEGER NOT NULL REFERENCES stretches(id) ON DELETE CASCADE,
    entry_plaza_id INTEGER NOT NULL REFERENCES plazas(plaza_id) ON DELETE CASCADE,
    exit_plaza_id INTEGER NOT NULL REFERENCES plazas(plaza_id) ON DELETE CASCADE,
    vehicle_class_id INTEGER NOT NULL REFERENCES vehicle_classes(id),
    fare_type_id INTEGER NOT NULL REFERENCES fare_types(id),
    txn_count BIGINT NOT NULL DEFAULT 0,
    total_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    batch_id UUID REFERENCES upload_batches(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (txn_month, stretch_id, entry_plaza_id, exit_plaza_id, vehicle_class_id, fare_type_id)
);

-- Performance Indexes for Dashboard Queries
CREATE INDEX idx_txn_stretch_month ON toll_transactions(stretch_id, txn_month);
CREATE INDEX idx_txn_entry_exit ON toll_transactions(entry_plaza_id, exit_plaza_id);
```

### 4.2 Auth, Profiles & Granular Access Control Tables

```sql
-- 7. User Profiles (Extends Supabase auth.users)
CREATE TABLE user_profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email VARCHAR(255) UNIQUE NOT NULL,
    full_name VARCHAR(150),
    role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'ihmcl', 'toll_plaza')),
    is_verified BOOLEAN DEFAULT FALSE,
    can_view_dashboard BOOLEAN DEFAULT TRUE, -- Admin-controlled visibility toggle
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. Stretch-Level Assignments (For Toll Plaza users assigned entire stretches)
CREATE TABLE user_stretch_access (
    user_id UUID NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
    stretch_id INTEGER NOT NULL REFERENCES stretches(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, stretch_id)
);

-- 9. Plaza-Level Assignments (For Toll Plaza users restricted to specific plazas)
CREATE TABLE user_plaza_access (
    user_id UUID NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
    plaza_id INTEGER NOT NULL REFERENCES plazas(plaza_id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, plaza_id)
);
```

---

## 5. Closed-Loop Pairwise Analytics Logic (Reference Dashboard Spec)

### Filters Available

1. **Stretch:** Single select (filtered to user's allowed stretches).
2. **Entry Plaza & Exit Plaza:** Ordered by `plaza_order` within the selected stretch.
3. **Direction Toggle:** `Forward Only` OR `Forward + Reverse` (Reverse rendered directly below Forward).
4. **Months Duration:** Multi-select or Date Range (strictly populated from distinct `txn_month` values available in the DB).
5. **Vehicle Class:** Multi-select (`All classes` or specific classes).
6. **Payment Mode:** `All (ETC + Annual Pass)`, `ETC Only`, `Annual Pass Only`.

### Pairwise Query Logic

Suppose the user selects **Entry Plaza** with `order = A` and **Exit Plaza** with `order = B` (assuming `A < B`):

* **Forward Journey Pairs:** All transactions in the stretch where: `A <= entry_plaza.plaza_order < exit_plaza.plaza_order <= B`
* **Reverse Journey Pairs:** All transactions in the stretch where: `A <= exit_plaza.plaza_order < entry_plaza.plaza_order <= B`
* *(Note: If the user selects `A > B`, swap the logic accordingly so Forward is `A -> B` and Reverse is `B -> A`.)*
* **Toll Plaza User Scoping:** If a Toll Plaza user only has access to specific `plaza_id`s (and not the whole stretch), restrict results to rows where `entry_plaza_id IN (allowed_plazas) OR exit_plaza_id IN (allowed_plazas)` (or strictly `AND`, configurable by Admin).

### Dashboard Views (Matching Reference UI)

* **Top KPI Header:** Route badge (`Sangariya Toll Plaza - 1 → Jaitpur - 4`), `ETC Collection`, `Annual Pass Collection`, `Grand Total` (formatted in Indian Numbering System: `₹ Cr` / `₹ L` and `L` transactions).
* **Tab 1: Path Summary**
  * Forward summary cards + Pairwise table (`FROM`, `TO`, `ETC Amount/Count`, `Annual Pass Amount/Count`, `Total Amount/Count`).
  * **Expandable Rows:** Clicking any `FROM -> TO` row expands a nested **Class-wise Breakdown** table.
  * Reverse summary cards + Pairwise table rendered directly below when Reverse is enabled.
  * **Export Excel** button to download the filtered pairwise summary.
* **Tab 2: Class Breakdown**
  * Side-by-side `Forward` vs `Reverse` tables grouped by `Vehicle Class` with totals.
* **Tab 3: Forward vs Reverse (Charts)**
  * Chart 1: `Segment amount — Forward vs Reverse` (Smooth area/line chart comparing 4 series: Forward ETC, Reverse ETC, Forward Annual Pass, Reverse Annual Pass).
  * Chart 2: `Vehicle class amount — Forward vs Reverse` (Smooth area/line chart across vehicle classes).

---

## 6. Phased Development & Testing Plan

We will execute this project in **5 strict phases**. Do not move to the next phase until the current phase passes its verification checklist.

### Phase 1: Project Setup & Normalized Database Schema (Supabase)

* **Deliverables:**
  * Initialize monorepo/folder structure (`/client` for React+Vite+TS+Tailwind, `/server` for Node+Express+TS).
  * Write and execute the SQL migration script in Supabase to create all 9 normalized tables + indexes.
  * Seed initial `vehicle_classes` and `fare_types` lookup data.
* **Verification Test:** Confirm all tables, foreign keys, and constraints exist in Supabase and the Express server connects to PostgreSQL successfully (`/api/health`).

### Phase 2: Authentication, Role Hierarchy & Admin Panel

* **Deliverables:**
  * Integrate Supabase Auth (Sign up / Login) + Express JWT verification middleware.
  * Build Admin Dashboard UI & APIs:
    * View pending users (`ihmcl`, `toll_plaza`) and approve/reject them.
    * Assign Stretches and/or specific Toll Plazas to `toll_plaza` users.
    * Toggle dashboard visibility permissions.
* **Verification Test:** Register 1 Admin, 1 IHMCL, and 1 Toll Plaza user. Verify unverified users are blocked, Admin can verify them, and Admin can assign specific stretches/plazas.

### Phase 3: Excel Ingestion Engine (IHMCL & Admin)

* **Deliverables:**
  * Backend `/api/upload` endpoint using `multer` + `xlsx`.
  * ETL pipeline:
    1. Parse Sheet 1 (if present) and Sheet 2.
    2. Upsert `stretches`, `plazas`, `vehicle_classes`, `fare_types`.
    3. Aggregate duplicate composite keys in memory (`SUM(txn_count)`, `SUM(total_amount)`).
    4. Bulk upsert into `toll_transactions` and log in `upload_batches`.
  * Frontend Upload UI for IHMCL/Admin + Upload History table with Admin delete/rollback capability.
* **Verification Test:** Upload a sample `.xlsx` file (including rows with duplicate keys and plazas missing from Sheet 1). Verify zero duplicates, accurate totals, and all plazas auto-populated in `plazas`.

### Phase 4: Closed-Loop Analytics API & Core Dashboard (Path Summary)

* **Deliverables:**
  * Backend `/api/analytics/filters` (returns allowed stretches, plazas in order, available months, vehicle classes).
  * Backend `/api/analytics/summary` (executes pairwise Forward & Reverse SQL aggregations with strict RBAC scoping).
  * Frontend Dashboard matching the reference UI: Filter bar/drawer, Top KPI cards (`₹ Cr` / `₹ L`), **Path Summary** tab with expandable Class-wise Breakdown rows, and Reverse section below Forward.
* **Verification Test:** Compare KPI totals and pairwise row counts against the reference screenshots/Excel pivot tables. Test that a Toll Plaza user only sees their assigned stretch/plazas.

### Phase 5: Class Breakdown, Charts, Excel Export & Polish

* **Deliverables:**
  * **Class Breakdown** tab (side-by-side Forward vs Reverse).
  * **Forward vs Reverse** tab (Recharts smooth area/line charts for Segment Amount and Vehicle Class Amount).
  * **Export Excel** functionality for filtered reports.
  * Final UI polish, loading skeletons, error handling, and responsive design.
* **Verification Test:** Full end-to-end walkthrough across all 3 roles (Admin, IHMCL, Toll Plaza).