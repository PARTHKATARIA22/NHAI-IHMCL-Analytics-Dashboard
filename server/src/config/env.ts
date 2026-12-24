import dotenv from 'dotenv';

dotenv.config();

const parseBoolean = (value: string | undefined, defaultValue: boolean): boolean => {
  if (value === undefined || value.trim() === '') return defaultValue;
  return value.trim().toLowerCase() !== 'false';
};

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  dbSsl: parseBoolean(process.env.DB_SSL, true),
  supabaseUrl: (process.env.SUPABASE_URL || '').trim(),
  supabaseAnonKey: (process.env.SUPABASE_ANON_KEY || '').trim(),
  supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  adminBootstrapSecret: (process.env.ADMIN_BOOTSTRAP_SECRET || '').trim(),
  mongoUri: (process.env.MONGODB_URI || '').trim(),
  mongoDbName: (process.env.MONGODB_DB_NAME || '').trim(),
  mongoCollectionName: (process.env.MONGODB_COLLECTION_NAME || 'plaza_tariffs').trim(),
};
