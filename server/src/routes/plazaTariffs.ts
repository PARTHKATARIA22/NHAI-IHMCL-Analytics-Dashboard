import { Router, type Request, type Response } from 'express';
import { env } from '../config/env.js';
import {
  getPlazaTariffsCollection,
  isMongoConfigured,
  MongoNotConfiguredError,
} from '../db/mongo.js';
import { requireAuth, requireRole, requireVerified } from '../middleware/auth.js';
import {
  escapeRegex,
  normalizePlazaTariffDocument,
  parseIsoDate,
  resolveSnapshotsForQuery,
  TARIFF_VEHICLE_CLASSES,
  type PlazaTariffSearchResult,
} from '../services/plazaTariffService.js';

export const plazaTariffsRouter = Router();

// Strictly Admin-only: non-admin users receive 403 FORBIDDEN_ROLE even on direct API calls
plazaTariffsRouter.use(requireAuth, requireVerified, requireRole('admin'));

function buildSearchFilter(queryText: string) {
  const clean = queryText.trim();
  if (!clean) return {};
  const rx = { $regex: escapeRegex(clean), $options: 'i' };
  return {
    $or: [
      { netc_code: rx },
      { netcCode: rx },
      { NETC_code: rx },
      { netc: rx },
      { plaza_code: rx },
      { plazaCode: rx },
      { plaza_name: rx },
      { plazaName: rx },
      { toll_plaza_name: rx },
      { name: rx },
    ],
  };
}

function handleMongoError(res: Response, err: unknown, fallbackMessage: string) {
  if (err instanceof MongoNotConfiguredError) {
    res.status(503).json({
      status: 'error',
      code: 'MONGODB_NOT_CONFIGURED',
      message: err.message,
    });
    return;
  }
  const message = err instanceof Error ? err.message : fallbackMessage;
  res.status(500).json({ status: 'error', message });
}

plazaTariffsRouter.get('/status', async (_req: Request, res: Response) => {
  if (!isMongoConfigured()) {
    res.json({
      status: 'ok',
      configured: false,
      connected: false,
      collectionName: env.mongoCollectionName || 'plaza_tariffs',
      message:
        'MongoDB Atlas is not configured yet. Add MONGODB_URI (and optional MONGODB_DB_NAME / MONGODB_COLLECTION_NAME) in server/.env.',
    });
    return;
  }

  try {
    const collection = await getPlazaTariffsCollection();
    const documentCount = await collection.countDocuments();
    res.json({
      status: 'ok',
      configured: true,
      connected: true,
      collectionName: collection.collectionName,
      dbName: collection.dbName,
      documentCount,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to connect to MongoDB Atlas.';
    res.status(503).json({
      status: 'error',
      code: 'MONGODB_CONNECTION_FAILED',
      configured: true,
      connected: false,
      collectionName: env.mongoCollectionName || 'plaza_tariffs',
      message,
    });
  }
});

plazaTariffsRouter.get('/plazas', async (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  try {
    const collection = await getPlazaTariffsCollection();
    const rawDocs = await collection
      .find(buildSearchFilter(q))
      .limit(50)
      .toArray();

    const plazas = rawDocs
      .map((raw) => normalizePlazaTariffDocument(raw))
      .filter((d): d is NonNullable<typeof d> => d !== null)
      .map((d) => ({
        netcCode: d.netcCode,
        plazaName: d.plazaName,
        totalUpdates: d.updates.length,
        earliestDate: d.earliestDate,
        latestDate: d.latestDate,
      }))
      .sort((a, b) => a.plazaName.localeCompare(b.plazaName));

    res.json({ status: 'ok', plazas });
  } catch (err) {
    handleMongoError(res, err, 'Unable to load toll plazas from MongoDB.');
  }
});

plazaTariffsRouter.get('/', async (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const rawFrom = typeof req.query.fromDate === 'string' ? req.query.fromDate.trim() : '';
  const rawTo = typeof req.query.toDate === 'string' ? req.query.toDate.trim() : '';

  const fromDate = rawFrom ? parseIsoDate(rawFrom) : null;
  const toDate = rawTo ? parseIsoDate(rawTo) : null;

  if ((rawFrom && !fromDate) || (rawTo && !toDate)) {
    res.status(400).json({
      status: 'error',
      message: 'Dates must be valid YYYY-MM-DD (or DD-MM-YYYY) values.',
    });
    return;
  }

  try {
    const collection = await getPlazaTariffsCollection();
    const rawDocs = await collection
      .find(buildSearchFilter(q))
      .limit(q ? 25 : 50)
      .toArray();

    const results: PlazaTariffSearchResult[] = [];
    for (const raw of rawDocs) {
      const normalized = normalizePlazaTariffDocument(raw);
      if (!normalized) continue;

      const snapshots = resolveSnapshotsForQuery(
        normalized.updates,
        fromDate,
        toDate
      );

      results.push({
        netcCode: normalized.netcCode,
        plazaName: normalized.plazaName,
        totalUpdates: normalized.updates.length,
        earliestDate: normalized.earliestDate,
        latestDate: normalized.latestDate,
        snapshots,
      });
    }

    // Prioritize exact NETC code match, then plaza name alphabetically
    const lowerQ = q.toLowerCase();
    results.sort((a, b) => {
      const aExact = lowerQ && a.netcCode.toLowerCase() === lowerQ ? 0 : 1;
      const bExact = lowerQ && b.netcCode.toLowerCase() === lowerQ ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      return a.plazaName.localeCompare(b.plazaName);
    });

    res.json({
      status: 'ok',
      query: { q, fromDate, toDate },
      vehicleClasses: TARIFF_VEHICLE_CLASSES,
      results,
    });
  } catch (err) {
    handleMongoError(res, err, 'Unable to fetch plaza tariff snapshots.');
  }
});
