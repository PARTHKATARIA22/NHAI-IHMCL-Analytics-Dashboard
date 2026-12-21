-- ============================================================================
-- IHMCL Closed-Loop Tolling Analytics Platform
-- Phase 1: Normalized PostgreSQL Schema (3NF) & Initial Lookup Seed Data
-- Target: Supabase (PostgreSQL 15+)
-- ============================================================================

-- Ensure pgcrypto/gen_random_uuid availability (enabled by default in Supabase)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 4.1 Core Domain Tables
-- ----------------------------------------------------------------------------

-- 1. Stretches (e.g., AJE-1, AJE-2)
CREATE TABLE IF NOT EXISTS stretches (
    id SERIAL PRIMARY KEY,
    stretch_code VARCHAR(50) UNIQUE NOT NULL,
    stretch_name VARCHAR(150),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Plazas (Normalized: linked to stretch, stores order & name)
CREATE TABLE IF NOT EXISTS plazas (
    plaza_id INTEGER PRIMARY KEY, -- e.g., 536123
    stretch_id INTEGER NOT NULL REFERENCES stretches(id) ON DELETE CASCADE,
    plaza_order INTEGER NOT NULL, -- e.g., 1, 2, 3, 4
    plaza_name VARCHAR(150) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (stretch_id, plaza_order)
);

-- 3. Vehicle Classes (Lookup table to avoid string redundancy)
CREATE TABLE IF NOT EXISTS vehicle_classes (
    id SERIAL PRIMARY KEY,
    class_name VARCHAR(50) UNIQUE NOT NULL, -- e.g., 'Car/Jeep/Van', 'LCV', '3 Axle', 'Bus/Truck', '4 to 6 Axle', 'OSV'
    display_order INTEGER NOT NULL DEFAULT 0
);

-- 4. Fare Types (Lookup table with ETC vs ANNUAL_PASS mapping)
CREATE TABLE IF NOT EXISTS fare_types (
    id SERIAL PRIMARY KEY,
    fare_code VARCHAR(50) UNIQUE NOT NULL, -- e.g., 'FULL', 'RETURN', 'ANNUALPASS_FULL', 'ANNUALPASS_RETURN'
    payment_category VARCHAR(20) NOT NULL CHECK (payment_category IN ('ETC', 'ANNUAL_PASS'))
);

-- 5. Upload Batches (Audit trail for IHMCL/Admin uploads & easy rollback/deletion)
CREATE TABLE IF NOT EXISTS upload_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    uploaded_by UUID NOT NULL REFERENCES auth.users(id),
    file_name VARCHAR(255) NOT NULL,
    row_count INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED',
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Fact Table: Monthly Toll Transactions (Aggregated & Normalized)
CREATE TABLE IF NOT EXISTS toll_transactions (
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
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (txn_month, stretch_id, entry_plaza_id, exit_plaza_id, vehicle_class_id, fare_type_id)
);

-- ----------------------------------------------------------------------------
-- 4.2 Auth, Profiles & Granular Access Control Tables
-- ----------------------------------------------------------------------------

-- 7. User Profiles (Extends Supabase auth.users)
CREATE TABLE IF NOT EXISTS user_profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email VARCHAR(255) UNIQUE NOT NULL,
    full_name VARCHAR(150),
    role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'ihmcl', 'toll_plaza')),
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    can_view_dashboard BOOLEAN NOT NULL DEFAULT TRUE, -- Admin-controlled visibility toggle
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Stretch-Level Assignments (For Toll Plaza users assigned entire stretches)
CREATE TABLE IF NOT EXISTS user_stretch_access (
    user_id UUID NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
    stretch_id INTEGER NOT NULL REFERENCES stretches(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, stretch_id)
);

-- 9. Plaza-Level Assignments (For Toll Plaza users restricted to specific plazas)
CREATE TABLE IF NOT EXISTS user_plaza_access (
    user_id UUID NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
    plaza_id INTEGER NOT NULL REFERENCES plazas(plaza_id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, plaza_id)
);

-- ----------------------------------------------------------------------------
-- Performance & Foreign Key Indexes
-- ----------------------------------------------------------------------------

-- Blueprint dashboard query indexes
CREATE INDEX IF NOT EXISTS idx_txn_stretch_month ON toll_transactions(stretch_id, txn_month);
CREATE INDEX IF NOT EXISTS idx_txn_entry_exit ON toll_transactions(entry_plaza_id, exit_plaza_id);

-- Foreign-key and filter lookup indexes
CREATE INDEX IF NOT EXISTS idx_plazas_stretch_id ON plazas(stretch_id);
CREATE INDEX IF NOT EXISTS idx_upload_batches_uploaded_by ON upload_batches(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_txn_exit_plaza_id ON toll_transactions(exit_plaza_id);
CREATE INDEX IF NOT EXISTS idx_txn_vehicle_class_id ON toll_transactions(vehicle_class_id);
CREATE INDEX IF NOT EXISTS idx_txn_fare_type_id ON toll_transactions(fare_type_id);
CREATE INDEX IF NOT EXISTS idx_txn_batch_id ON toll_transactions(batch_id);
CREATE INDEX IF NOT EXISTS idx_user_stretch_access_stretch_id ON user_stretch_access(stretch_id);
CREATE INDEX IF NOT EXISTS idx_user_plaza_access_plaza_id ON user_plaza_access(plaza_id);
CREATE INDEX IF NOT EXISTS idx_user_profiles_role_verified ON user_profiles(role, is_verified);

-- ----------------------------------------------------------------------------
-- Row Level Security (RLS) Baseline for Supabase Exposed Schema
-- ----------------------------------------------------------------------------
-- Enable RLS on all public tables so PostgREST Data API access is locked down
-- by default while the Express backend (pg / service_role) enforces RBAC.

ALTER TABLE stretches ENABLE ROW LEVEL SECURITY;
ALTER TABLE plazas ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicle_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE fare_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE upload_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE toll_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_stretch_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_plaza_access ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read own profile" ON user_profiles;
CREATE POLICY "Authenticated users can read own profile"
    ON user_profiles
    FOR SELECT
    TO authenticated
    USING ((SELECT auth.uid()) = id);

-- ----------------------------------------------------------------------------
-- Initial Lookup Seed Data
-- ----------------------------------------------------------------------------

-- Vehicle classes ordered to match reference dashboard & Excel sheets
INSERT INTO vehicle_classes (class_name, display_order)
VALUES
    ('Car/Jeep/Van', 1),
    ('LCV', 2),
    ('3 Axle', 3),
    ('Bus/Truck', 4),
    ('4 to 6 Axle', 5),
    ('OSV', 6)
ON CONFLICT (class_name) DO UPDATE
SET display_order = EXCLUDED.display_order;

-- Fare types mapping ETC vs ANNUAL_PASS (any fare containing ANNUAL -> ANNUAL_PASS)
INSERT INTO fare_types (fare_code, payment_category)
VALUES
    ('FULL', 'ETC'),
    ('RETURN', 'ETC'),
    ('ANNUALPASS', 'ANNUAL_PASS'),
    ('ANNUALPASS_FULL', 'ANNUAL_PASS'),
    ('ANNUALPASS_RETURN', 'ANNUAL_PASS')
ON CONFLICT (fare_code) DO UPDATE
SET payment_category = EXCLUDED.payment_category;
