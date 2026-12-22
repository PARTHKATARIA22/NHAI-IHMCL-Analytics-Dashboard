import { Router, type Request, type Response } from 'express';
import { getPool } from '../db/pool.js';
import { requireAuth, requireVerified, requireDashboardAccess } from '../middleware/auth.js';
import type { AuthenticatedUser } from '../types/auth.js';
import { buildPlazaScope, buildCollectionQuery, summarizeCollections,
  type CollectionRow, type PaymentMode, type Plaza } from '../services/plazaAnalytics.js';

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth, requireVerified, requireDashboardAccess);

interface Stretch { id: number; stretchCode: string; stretchName: string | null }

async function getAllowedPlazas(user: AuthenticatedUser) {
  const { sql, params } = buildPlazaScope(user.role !== 'toll_plaza', user.assignedStretchIds, user.assignedPlazaIds);
  const result = await getPool().query<Plaza & { stretchCode: string; stretchName: string | null }>(
    `SELECT p.plaza_id AS "plazaId", p.stretch_id AS "stretchId",
            p.plaza_order AS "plazaOrder", p.plaza_name AS "plazaName",
            s.stretch_code AS "stretchCode", s.stretch_name AS "stretchName"
     FROM plazas p JOIN stretches s ON s.id = p.stretch_id
     WHERE ${sql} ORDER BY s.stretch_code, p.plaza_order`, params
  );
  const stretches = new Map<number, Stretch>();
  const plazas = result.rows.map(({stretchCode, stretchName, ...p}) => {
    stretches.set(p.stretchId, {id: p.stretchId, stretchCode, stretchName});
    return p;
  });
  return { plazas, stretches: [...stretches.values()] };
}

function parsePositiveInt(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 && n <= 2147483647 ? n : null;
}

function parseMonths(value: unknown): string[] | null {
  if (value === undefined || value === '') return [];
  if (typeof value !== 'string') return null;
  const months = value.split(',');
  return months.every(m => /^\d{4}-(0[1-9]|1[0-2])-01$/.test(m) && !m.startsWith('0000')) ? [...new Set(months)] : null;
}

function parseClasses(value: unknown): number[] | null {
  if (value === undefined || value === '') return [];
  if (typeof value !== 'string') return null;
  const ids = value.split(',').map(parsePositiveInt);
  return ids.every((id): id is number => id !== null) ? [...new Set(ids)] : null;
}

analyticsRouter.get('/filters', async (req: Request, res: Response) => {
  try {
    const {plazas, stretches} = await getAllowedPlazas(req.user!);
    const requested = parsePositiveInt(req.query.stretchId);
    const selectedStretchId = stretches.find(s => s.id === requested)?.id ?? stretches[0]?.id ?? null;
    const db = getPool();
    const [months, classes] = await Promise.all([
      db.query<{value: string}>(`SELECT DISTINCT TO_CHAR(txn_month, 'YYYY-MM-DD') AS value
        FROM toll_transactions WHERE exit_plaza_id = ANY($1::int[]) ORDER BY value`, [plazas.map(p => p.plazaId)]),
      db.query<{id: number; className: string; displayOrder: number}>(
        'SELECT id, class_name AS "className", display_order AS "displayOrder" FROM vehicle_classes ORDER BY display_order, id'),
    ]);
    res.json({status: 'ok', stretches, plazas, selectedStretchId,
      months: months.rows.map(({value}) => ({value,
        label: new Date(value + 'T00:00:00Z').toLocaleDateString('en-US', {month:'short', year:'numeric', timeZone:'UTC'})})),
      vehicleClasses: classes.rows});
  } catch (err) {
    res.status(500).json({status:'error', message: err instanceof Error ? err.message : 'Unable to fetch analytics filters.'});
  }
});

analyticsRouter.get('/summary', async (req: Request, res: Response) => {
  const stretchId = parsePositiveInt(req.query.stretchId);
  const plazaId = req.query.plazaId === undefined ? null : parsePositiveInt(req.query.plazaId);
  const months = parseMonths(req.query.months);
  const vehicleClassIds = parseClasses(req.query.vehicleClassIds);
  const paymentMode = req.query.paymentMode ?? 'ALL';
  if (!stretchId || (req.query.plazaId !== undefined && plazaId === null)
    || months === null || vehicleClassIds === null
    || (paymentMode !== 'ALL' && paymentMode !== 'ETC' && paymentMode !== 'ANNUAL_PASS')
    || ['entryPlazaId', 'exitPlazaId', 'direction'].some(k => k in req.query)) {
    res.status(400).json({status:'error', message:'Valid stretchId and optional plazaId, months, vehicleClassIds and paymentMode are required. Journey filters are no longer supported.'});
    return;
  }
  try {
    const {plazas, stretches} = await getAllowedPlazas(req.user!);
    const stretch = stretches.find(s => s.id === stretchId);
    const selectedPlazas = plazas.filter(p => p.stretchId === stretchId && (plazaId === null || p.plazaId === plazaId));
    if (!stretch || !selectedPlazas.length) {
      res.status(403).json({status:'error', code:'FORBIDDEN_PLAZA', message:'You do not have access to the selected plaza or stretch, or it does not exist.'});
      return;
    }
    const {sql, params} = buildCollectionQuery(selectedPlazas.map(p => p.plazaId), months, vehicleClassIds, paymentMode as PaymentMode);
    const result = await getPool().query<CollectionRow>(sql, params);
    res.json({status:'ok', meta:{stretch, plaza: plazaId === null ? null : selectedPlazas[0], paymentMode},
      ...summarizeCollections(selectedPlazas, result.rows)});
  } catch (err) {
    res.status(500).json({status:'error', message:err instanceof Error ? err.message : 'Unable to compute analytics summary.'});
  }
});
