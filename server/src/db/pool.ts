import pg, { Pool } from 'pg';
import { env } from '../config/env.js';

// Prevent node-postgres from converting PostgreSQL DATE (OID 1082) into local-midnight JS Date
// objects, which shifts '2026-01-01' to '2025-12-31' in UTC+ timezones like IST.
pg.types.setTypeParser(1082, (value: string) => value);

export const EXPECTED_TABLES = [
  'stretches',
  'plazas',
  'vehicle_classes',
  'fare_types',
  'upload_batches',
  'toll_transactions',
  'user_profiles',
  'user_stretch_access',
  'user_plaza_access',
] as const;

let pool: Pool | null = null;

function shouldUseSsl(connectionString: string): boolean {
  if (!env.dbSsl) return false;
  if (connectionString.includes('localhost') || connectionString.includes('127.0.0.1')) {
    return process.env.DB_SSL?.trim().toLowerCase() === 'true';
  }
  return true;
}

export function getPool(): Pool {
  if (!env.databaseUrl) {
    throw new Error('DATABASE_URL is not configured. Add it to server/.env.');
  }

  if (!pool) {
    const useSsl = shouldUseSsl(env.databaseUrl);
    pool = new Pool({
      connectionString: env.databaseUrl,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });

    pool.on('error', (err) => {
      console.error('Unexpected PostgreSQL pool error:', err.message);
    });
  }

  return pool;
}

export interface DatabaseHealthResult {
  connected: boolean;
  dbTime?: string;
  databaseName?: string;
  latencyMs: number;
  schemaReady: boolean;
  tablesFound: string[];
  missingTables: string[];
  seedCounts?: {
    vehicleClasses: number;
    fareTypes: number;
  };
}

export async function checkDatabaseHealth(): Promise<DatabaseHealthResult> {
  const start = performance.now();
  const db = getPool();

  const pingResult = await db.query<{ db_time: Date; database_name: string }>(
    'SELECT NOW() AS db_time, current_database() AS database_name'
  );

  const tablesResult = await db.query<{ table_name: string }>(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_name = ANY($1::text[])
     ORDER BY table_name`,
    [EXPECTED_TABLES]
  );

  const tablesFound = tablesResult.rows.map((row) => row.table_name);
  const missingTables = EXPECTED_TABLES.filter((table) => !tablesFound.includes(table));
  const schemaReady = missingTables.length === 0;

  let seedCounts: { vehicleClasses: number; fareTypes: number } | undefined;
  if (tablesFound.includes('vehicle_classes') && tablesFound.includes('fare_types')) {
    const countsResult = await db.query<{ vehicle_classes: string; fare_types: string }>(
      `SELECT
         (SELECT COUNT(*) FROM vehicle_classes) AS vehicle_classes,
         (SELECT COUNT(*) FROM fare_types) AS fare_types`
    );
    seedCounts = {
      vehicleClasses: Number(countsResult.rows[0]?.vehicle_classes ?? 0),
      fareTypes: Number(countsResult.rows[0]?.fare_types ?? 0),
    };
  }

  const latencyMs = Math.round(performance.now() - start);
  const row = pingResult.rows[0];

  return {
    connected: true,
    dbTime: row?.db_time instanceof Date ? row.db_time.toISOString() : String(row?.db_time),
    databaseName: row?.database_name,
    latencyMs,
    schemaReady,
    tablesFound,
    missingTables,
    seedCounts,
  };
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
