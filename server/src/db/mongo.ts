import { MongoClient, type Collection, type Document } from 'mongodb';
import { env } from '../config/env.js';

export class MongoNotConfiguredError extends Error {
  constructor() {
    super(
      'MongoDB Atlas is not configured yet. Set MONGODB_URI (and optionally MONGODB_DB_NAME / MONGODB_COLLECTION_NAME) in server/.env.'
    );
    this.name = 'MongoNotConfiguredError';
  }
}

let client: MongoClient | null = null;
let connectPromise: Promise<MongoClient> | null = null;

export function isMongoConfigured(): boolean {
  return Boolean(env.mongoUri);
}

export async function getMongoClient(): Promise<MongoClient> {
  if (!env.mongoUri) {
    throw new MongoNotConfiguredError();
  }

  if (client) {
    return client;
  }

  if (!connectPromise) {
    const nextClient = new MongoClient(env.mongoUri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10_000,
    });
    connectPromise = nextClient
      .connect()
      .then((connected) => {
        client = connected;
        return connected;
      })
      .catch((err) => {
        connectPromise = null;
        throw err;
      });
  }

  return connectPromise;
}

export async function getPlazaTariffsCollection(): Promise<Collection<Document>> {
  const connected = await getMongoClient();
  const db = env.mongoDbName ? connected.db(env.mongoDbName) : connected.db();
  return db.collection<Document>(env.mongoCollectionName || 'plaza_tariffs');
}

export async function closeMongo(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    connectPromise = null;
  }
}
