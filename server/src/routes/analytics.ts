import { Router, type Request, type Response } from 'express';
import { getPool } from '../db/pool.js';
import {
  requireAuth,
  requireDashboardAccess,
  requireVerified,
} from '../middleware/auth.js';
import type { AuthenticatedUser } from '../types/auth.js';

export const analyticsRouter = Router();

analyticsRouter.use(requireAuth, requireVerified, requireDashboardAccess);

interface AllowedScope {
  unrestricted: boolean;
  allowedStretchIds: number[];
  fullStretchIds: number[];
  allowedPlazaIds: number[];
}

async function resolveUserScope(user: AuthenticatedUser): Promise<AllowedScope> {
  if (user.role === 'admin' || user.role === 'ihmcl') {
    return {
      unrestricted: true,
      allowedStretchIds: [],
      fullStretchIds: [],
      allowedPlazaIds: [],
    };
  }

  const db = getPool();
  const fullStretchIds = user.assignedStretchIds;
  const assignedPlazaIds = user.assignedPlazaIds;

  if (fullStretchIds.length === 0 && assignedPlazaIds.length === 0) {
    return {
      unrestricted: false,
      allowedStretchIds: [],
      fullStretchIds: [],
      allowedPlazaIds: [],
    };
  }

  const stretchRes = await db.query<{ stretch_id: number }>(
    `SELECT DISTINCT stretch_id
     FROM (
       SELECT unnest($1::int[]) AS stretch_id
       UNION
       SELECT stretch_id FROM plazas WHERE plaza_id = ANY($2::int[])
     ) s
     ORDER BY stretch_id`,
    [fullStretchIds, assignedPlazaIds]
  );

  return {
    unrestricted: false,
    allowedStretchIds: stretchRes.rows.map((r) => r.stretch_id),
    fullStretchIds,
    allowedPlazaIds: assignedPlazaIds,
  };
}

function parseIntList(raw: unknown): number[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  return [...new Set(raw.split(',').map((s) => Number(s.trim())).filter(Number.isInteger))];
}

function parseMonthList(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  return [
    ...new Set(
      raw
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s))
    ),
  ];
}

function formatMonthLabel(isoDate: string): string {
  const [y, m] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, 1));
  return dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

analyticsRouter.get('/filters', async (req: Request, res: Response) => {
  const user = req.user!;
  const requestedStretchId =
    typeof req.query.stretchId === 'string' && Number.isInteger(Number(req.query.stretchId))
      ? Number(req.query.stretchId)
      : null;

  try {
    const db = getPool();
    const scope = await resolveUserScope(user);

    if (!scope.unrestricted && scope.allowedStretchIds.length === 0) {
      res.json({
        status: 'ok',
        stretches: [],
        selectedStretchId: null,
        plazas: [],
        months: [],
        vehicleClasses: [],
      });
      return;
    }

    const stretchesRes = scope.unrestricted
      ? await db.query<{ id: number; stretch_code: string; stretch_name: string | null }>(
          `SELECT id, stretch_code, stretch_name FROM stretches ORDER BY stretch_code`
        )
      : await db.query<{ id: number; stretch_code: string; stretch_name: string | null }>(
          `SELECT id, stretch_code, stretch_name
           FROM stretches
           WHERE id = ANY($1::int[])
           ORDER BY stretch_code`,
          [scope.allowedStretchIds]
        );

    const stretches = stretchesRes.rows.map((s) => ({
      id: s.id,
      stretchCode: s.stretch_code,
      stretchName: s.stretch_name,
    }));

    const selectedStretchId =
      requestedStretchId && stretches.some((s) => s.id === requestedStretchId)
        ? requestedStretchId
        : stretches[0]?.id ?? null;

    if (!selectedStretchId) {
      res.json({
        status: 'ok',
        stretches: [],
        selectedStretchId: null,
        plazas: [],
        months: [],
        vehicleClasses: [],
      });
      return;
    }

    const allowedIdsForAllStretches = stretches.map((s) => s.id);

    const [plazasRes, vehicleClassesRes, monthsRes] = await Promise.all([
      db.query<{
        plaza_id: number;
        stretch_id: number;
        plaza_order: number;
        plaza_name: string;
      }>(
        `SELECT plaza_id, stretch_id, plaza_order, plaza_name
         FROM plazas
         WHERE stretch_id = ANY($1::int[])
         ORDER BY stretch_id, plaza_order`,
        [allowedIdsForAllStretches]
      ),
      db.query<{ id: number; class_name: string; display_order: number }>(
        `SELECT id, class_name, display_order
         FROM vehicle_classes
         ORDER BY display_order ASC, id ASC`
      ),
      scope.unrestricted
        ? db.query<{ txn_month: string }>(
            `SELECT DISTINCT TO_CHAR(t.txn_month, 'YYYY-MM-DD') AS txn_month
             FROM toll_transactions t
             JOIN plazas ep ON ep.plaza_id = t.entry_plaza_id
             JOIN plazas xp ON xp.plaza_id = t.exit_plaza_id
             WHERE ep.stretch_id = ANY($1::int[])
               AND xp.stretch_id = ep.stretch_id
             ORDER BY txn_month ASC`,
            [allowedIdsForAllStretches]
          )
        : db.query<{ txn_month: string }>(
            `SELECT DISTINCT TO_CHAR(t.txn_month, 'YYYY-MM-DD') AS txn_month
             FROM toll_transactions t
             JOIN plazas ep ON ep.plaza_id = t.entry_plaza_id
             JOIN plazas xp ON xp.plaza_id = t.exit_plaza_id
             WHERE ep.stretch_id = ANY($1::int[])
               AND xp.stretch_id = ep.stretch_id
               AND (
                 ep.stretch_id = ANY($2::int[])
                 OR t.entry_plaza_id = ANY($3::int[])
                 OR t.exit_plaza_id = ANY($3::int[])
               )
             ORDER BY txn_month ASC`,
            [allowedIdsForAllStretches, scope.fullStretchIds, scope.allowedPlazaIds]
          ),
    ]);

    const months = monthsRes.rows.map((r) => {
      const iso = String(r.txn_month).slice(0, 10);
      return {
        value: iso,
        label: formatMonthLabel(iso),
      };
    });

    res.json({
      status: 'ok',
      stretches,
      selectedStretchId,
      plazas: plazasRes.rows.map((p) => ({
        plazaId: p.plaza_id,
        stretchId: p.stretch_id,
        plazaOrder: p.plaza_order,
        plazaName: p.plaza_name,
      })),
      months,
      vehicleClasses: vehicleClassesRes.rows.map((vc) => ({
        id: vc.id,
        className: vc.class_name,
        displayOrder: vc.display_order,
      })),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to fetch analytics filters.';
    res.status(500).json({ status: 'error', message });
  }
});

interface MonthlyDetailRow {
  txn_month: string;
  entry_plaza_id: number;
  entry_plaza_name: string;
  entry_plaza_order: number;
  exit_plaza_id: number;
  exit_plaza_name: string;
  exit_plaza_order: number;
  vehicle_class_id: number;
  class_name: string;
  display_order: number;
  payment_category: 'ETC' | 'ANNUAL_PASS';
  txn_count: string;
  total_amount: string;
}

interface PlazaMeta {
  plazaId: number;
  plazaOrder: number;
  plazaName: string;
}

interface ClassBreakdownItem {
  vehicleClassId: number;
  className: string;
  displayOrder: number;
  etcAmount: number;
  etcCount: number;
  annualPassAmount: number;
  annualPassCount: number;
  totalAmount: number;
  totalCount: number;
}

interface SegmentSummaryItem {
  entryPlazaId: number;
  entryPlazaName: string;
  entryPlazaOrder: number;
  exitPlazaId: number;
  exitPlazaName: string;
  exitPlazaOrder: number;
  etcAmount: number;
  etcCount: number;
  annualPassAmount: number;
  annualPassCount: number;
  totalAmount: number;
  totalCount: number;
  classBreakdown: ClassBreakdownItem[];
}

interface DirectionSummary {
  etcAmount: number;
  etcCount: number;
  annualPassAmount: number;
  annualPassCount: number;
  totalAmount: number;
  totalCount: number;
  segments: SegmentSummaryItem[];
  missingSegments: string[];
}

/**
 * Matches the reference Apps Script greedy path-walk algorithm (queryODPair +
 * queryODPairMultiMonth):
 * - Runs independently for each month in chronological order.
 * - Walks from startOrder toward endOrder one adjacent hop at a time
 *   (currentOrder -> currentOrder + step).
 * - Only when the direct adjacent hop has no rows for that month does it jump
 *   to the nearest reachable order (skip = 2..limit).
 * - Always walks across all fare types so switching paymentMode doesn't alter
 *   the physical corridor hops, then applies paymentMode filtering when
 *   accumulating totals and breakdowns.
 */
function buildGreedyDirectionSummary(
  rowsByMonth: Map<string, MonthlyDetailRow[]>,
  sortedMonths: string[],
  plazaByOrder: Map<number, PlazaMeta>,
  startOrder: number,
  endOrder: number,
  paymentMode: 'ALL' | 'ETC' | 'ANNUAL_PASS'
): DirectionSummary {
  const step = startOrder < endOrder ? 1 : -1;
  const missingSet = new Set<string>();
  const segmentMap = new Map<
    string,
    SegmentSummaryItem & { classMap: Map<number, ClassBreakdownItem> }
  >();

  let etcAmount = 0;
  let etcCount = 0;
  let annualPassAmount = 0;
  let annualPassCount = 0;

  const accumulateRows = (pickedRows: MonthlyDetailRow[]) => {
    for (const r of pickedRows) {
      if (paymentMode !== 'ALL' && r.payment_category !== paymentMode) {
        continue;
      }

      const amount = Number(r.total_amount);
      const count = Number(r.txn_count);

      if (r.payment_category === 'ETC') {
        etcAmount += amount;
        etcCount += count;
      } else {
        annualPassAmount += amount;
        annualPassCount += count;
      }

      const segKey = `${r.entry_plaza_id}->${r.exit_plaza_id}`;
      let seg = segmentMap.get(segKey);
      if (!seg) {
        seg = {
          entryPlazaId: r.entry_plaza_id,
          entryPlazaName: r.entry_plaza_name,
          entryPlazaOrder: r.entry_plaza_order,
          exitPlazaId: r.exit_plaza_id,
          exitPlazaName: r.exit_plaza_name,
          exitPlazaOrder: r.exit_plaza_order,
          etcAmount: 0,
          etcCount: 0,
          annualPassAmount: 0,
          annualPassCount: 0,
          totalAmount: 0,
          totalCount: 0,
          classBreakdown: [],
          classMap: new Map(),
        };
        segmentMap.set(segKey, seg);
      }

      let cls = seg.classMap.get(r.vehicle_class_id);
      if (!cls) {
        cls = {
          vehicleClassId: r.vehicle_class_id,
          className: r.class_name,
          displayOrder: r.display_order,
          etcAmount: 0,
          etcCount: 0,
          annualPassAmount: 0,
          annualPassCount: 0,
          totalAmount: 0,
          totalCount: 0,
        };
        seg.classMap.set(r.vehicle_class_id, cls);
      }

      if (r.payment_category === 'ETC') {
        seg.etcAmount += amount;
        seg.etcCount += count;
        cls.etcAmount += amount;
        cls.etcCount += count;
      } else {
        seg.annualPassAmount += amount;
        seg.annualPassCount += count;
        cls.annualPassAmount += amount;
        cls.annualPassCount += count;
      }

      seg.totalAmount += amount;
      seg.totalCount += count;
      cls.totalAmount += amount;
      cls.totalCount += count;
    }
  };

  for (const month of sortedMonths) {
    const monthRows = rowsByMonth.get(month) ?? [];
    let currentOrder = startOrder;
    const visitedOrders = new Set<number>();

    while (currentOrder !== endOrder && !visitedOrders.has(currentOrder)) {
      visitedOrders.add(currentOrder);
      const nextOrder = currentOrder + step;

      const directRows = monthRows.filter(
        (r) => r.entry_plaza_order === currentOrder && r.exit_plaza_order === nextOrder
      );

      if (directRows.length > 0) {
        accumulateRows(directRows);
        currentOrder = nextOrder;
      } else {
        let foundJump = false;
        const limit = Math.abs(endOrder - currentOrder);

        for (let skip = 2; skip <= limit; skip++) {
          const jumpOrder = currentOrder + step * skip;
          const jumpRows = monthRows.filter(
            (r) => r.entry_plaza_order === currentOrder && r.exit_plaza_order === jumpOrder
          );

          if (jumpRows.length > 0) {
            if (step === 1) {
              for (let s = currentOrder + 1; s < jumpOrder; s++) {
                const sp = plazaByOrder.get(s);
                if (sp) missingSet.add(`${sp.plazaName} → next`);
              }
            }
            accumulateRows(jumpRows);
            currentOrder = jumpOrder;
            foundJump = true;
            break;
          }
        }

        if (!foundJump) {
          const fromPlaza = plazaByOrder.get(currentOrder);
          const toPlaza = plazaByOrder.get(nextOrder);
          missingSet.add(
            `${fromPlaza ? fromPlaza.plazaName : currentOrder} → ${toPlaza ? toPlaza.plazaName : nextOrder}`
          );
          break;
        }
      }
    }
  }

  // Preserve chronological first-seen hop order (matching mergeQueryResults in Apps Script)
  const segments: SegmentSummaryItem[] = Array.from(segmentMap.values()).map(
    ({ classMap, ...seg }) => ({
      ...seg,
      etcAmount: Math.round(seg.etcAmount * 100) / 100,
      annualPassAmount: Math.round(seg.annualPassAmount * 100) / 100,
      totalAmount: Math.round(seg.totalAmount * 100) / 100,
      classBreakdown: Array.from(classMap.values())
        .map((c) => ({
          ...c,
          etcAmount: Math.round(c.etcAmount * 100) / 100,
          annualPassAmount: Math.round(c.annualPassAmount * 100) / 100,
          totalAmount: Math.round(c.totalAmount * 100) / 100,
        }))
        .sort((a, b) => a.displayOrder - b.displayOrder || a.vehicleClassId - b.vehicleClassId),
    })
  );

  return {
    etcAmount: Math.round(etcAmount * 100) / 100,
    etcCount,
    annualPassAmount: Math.round(annualPassAmount * 100) / 100,
    annualPassCount,
    totalAmount: Math.round((etcAmount + annualPassAmount) * 100) / 100,
    totalCount: etcCount + annualPassCount,
    segments,
    missingSegments: Array.from(missingSet),
  };
}

analyticsRouter.get('/summary', async (req: Request, res: Response) => {
  const user = req.user!;
  const stretchId = Number(req.query.stretchId);
  const entryPlazaId = Number(req.query.entryPlazaId);
  const exitPlazaId = Number(req.query.exitPlazaId);
  const directionParam =
    req.query.direction === 'FORWARD' ? 'FORWARD' : 'BOTH';
  const paymentMode =
    req.query.paymentMode === 'ETC' || req.query.paymentMode === 'ANNUAL_PASS'
      ? req.query.paymentMode
      : 'ALL';
  const months = parseMonthList(req.query.months);
  const vehicleClassIds = parseIntList(req.query.vehicleClassIds);

  if (
    !Number.isInteger(stretchId) ||
    !Number.isInteger(entryPlazaId) ||
    !Number.isInteger(exitPlazaId)
  ) {
    res.status(400).json({
      status: 'error',
      message: 'Valid stretchId, entryPlazaId, and exitPlazaId are required.',
    });
    return;
  }

  if (entryPlazaId === exitPlazaId) {
    res.status(400).json({
      status: 'error',
      message: 'Entry Plaza and Exit Plaza must be different.',
    });
    return;
  }

  try {
    const db = getPool();
    const scope = await resolveUserScope(user);

    if (!scope.unrestricted && !scope.allowedStretchIds.includes(stretchId)) {
      res.status(403).json({
        status: 'error',
        code: 'FORBIDDEN_STRETCH',
        message: 'You do not have access to this stretch.',
      });
      return;
    }

    const [stretchRes, stretchPlazasRes] = await Promise.all([
      db.query<{ id: number; stretch_code: string; stretch_name: string | null }>(
        `SELECT id, stretch_code, stretch_name FROM stretches WHERE id = $1`,
        [stretchId]
      ),
      db.query<{ plaza_id: number; plaza_order: number; plaza_name: string }>(
        `SELECT plaza_id, plaza_order, plaza_name
         FROM plazas
         WHERE stretch_id = $1
         ORDER BY plaza_order ASC`,
        [stretchId]
      ),
    ]);

    const stretch = stretchRes.rows[0];
    if (!stretch) {
      res.status(404).json({ status: 'error', message: 'Stretch not found.' });
      return;
    }

    const plazaByOrder = new Map<number, PlazaMeta>();
    for (const p of stretchPlazasRes.rows) {
      plazaByOrder.set(p.plaza_order, {
        plazaId: p.plaza_id,
        plazaOrder: p.plaza_order,
        plazaName: p.plaza_name,
      });
    }

    const entryPlaza = stretchPlazasRes.rows.find((p) => p.plaza_id === entryPlazaId);
    const exitPlaza = stretchPlazasRes.rows.find((p) => p.plaza_id === exitPlazaId);
    if (!entryPlaza || !exitPlaza) {
      res.status(400).json({
        status: 'error',
        message: 'Selected entry and exit plazas must belong to the chosen stretch.',
      });
      return;
    }

    const minOrder = Math.min(entryPlaza.plaza_order, exitPlaza.plaza_order);
    const maxOrder = Math.max(entryPlaza.plaza_order, exitPlaza.plaza_order);

    const params: unknown[] = [stretchId, minOrder, maxOrder];
    // Scope by both plazas' home stretch (ep.stretch_id & xp.stretch_id) rather than raw
    // t.stretch_id so rows mis-tagged with another stretch (e.g. Dadal G -> TP21 Deora tagged
    // AJE-1 instead of AJE-2 in the source Excel) are accurately summed under their true stretch.
    const whereClauses: string[] = [
      `ep.stretch_id = $1`,
      `xp.stretch_id = $1`,
      `ep.plaza_order BETWEEN $2 AND $3`,
      `xp.plaza_order BETWEEN $2 AND $3`,
    ];

    if (months.length > 0) {
      params.push(months);
      whereClauses.push(`t.txn_month = ANY($${params.length}::date[])`);
    }

    if (vehicleClassIds.length > 0) {
      params.push(vehicleClassIds);
      whereClauses.push(`t.vehicle_class_id = ANY($${params.length}::int[])`);
    }

    // Strict backend RBAC scoping for plaza-restricted toll_plaza users
    if (!scope.unrestricted && !scope.fullStretchIds.includes(stretchId)) {
      params.push(scope.allowedPlazaIds);
      const pIdx = params.length;
      whereClauses.push(
        `(t.entry_plaza_id = ANY($${pIdx}::int[]) OR t.exit_plaza_id = ANY($${pIdx}::int[]))`
      );
    }

    const sql = `
      SELECT
        TO_CHAR(t.txn_month, 'YYYY-MM-DD') AS txn_month,
        ep.plaza_id AS entry_plaza_id,
        ep.plaza_name AS entry_plaza_name,
        ep.plaza_order AS entry_plaza_order,
        xp.plaza_id AS exit_plaza_id,
        xp.plaza_name AS exit_plaza_name,
        xp.plaza_order AS exit_plaza_order,
        vc.id AS vehicle_class_id,
        vc.class_name,
        vc.display_order,
        ft.payment_category,
        SUM(t.txn_count)::text AS txn_count,
        SUM(t.total_amount)::text AS total_amount
      FROM toll_transactions t
      JOIN plazas ep ON ep.plaza_id = t.entry_plaza_id
      JOIN plazas xp ON xp.plaza_id = t.exit_plaza_id
      JOIN vehicle_classes vc ON vc.id = t.vehicle_class_id
      JOIN fare_types ft ON ft.id = t.fare_type_id
      WHERE ${whereClauses.join(' AND ')}
      GROUP BY
        t.txn_month,
        ep.plaza_id, ep.plaza_name, ep.plaza_order,
        xp.plaza_id, xp.plaza_name, xp.plaza_order,
        vc.id, vc.class_name, vc.display_order,
        ft.payment_category
      ORDER BY txn_month ASC, ep.plaza_order ASC, xp.plaza_order ASC
    `;

    const queryResult = await db.query<MonthlyDetailRow>(sql, params);

    const rowsByMonth = new Map<string, MonthlyDetailRow[]>();
    for (const row of queryResult.rows) {
      const m = String(row.txn_month).slice(0, 10);
      const list = rowsByMonth.get(m);
      if (list) {
        list.push(row);
      } else {
        rowsByMonth.set(m, [row]);
      }
    }

    const sortedMonths =
      months.length > 0
        ? [...months].sort()
        : Array.from(rowsByMonth.keys()).sort();

    const forward = buildGreedyDirectionSummary(
      rowsByMonth,
      sortedMonths,
      plazaByOrder,
      entryPlaza.plaza_order,
      exitPlaza.plaza_order,
      paymentMode
    );

    const reverse =
      directionParam === 'BOTH'
        ? buildGreedyDirectionSummary(
            rowsByMonth,
            sortedMonths,
            plazaByOrder,
            exitPlaza.plaza_order,
            entryPlaza.plaza_order,
            paymentMode
          )
        : null;

    const kpiEtcAmount = forward.etcAmount + (reverse?.etcAmount ?? 0);
    const kpiEtcCount = forward.etcCount + (reverse?.etcCount ?? 0);
    const kpiApAmount = forward.annualPassAmount + (reverse?.annualPassAmount ?? 0);
    const kpiApCount = forward.annualPassCount + (reverse?.annualPassCount ?? 0);

    res.json({
      status: 'ok',
      meta: {
        stretch: {
          id: stretch.id,
          stretchCode: stretch.stretch_code,
          stretchName: stretch.stretch_name,
        },
        entryPlaza: {
          plazaId: entryPlaza.plaza_id,
          plazaOrder: entryPlaza.plaza_order,
          plazaName: entryPlaza.plaza_name,
        },
        exitPlaza: {
          plazaId: exitPlaza.plaza_id,
          plazaOrder: exitPlaza.plaza_order,
          plazaName: exitPlaza.plaza_name,
        },
        direction: directionParam,
        paymentMode,
      },
      kpis: {
        etcAmount: Math.round(kpiEtcAmount * 100) / 100,
        etcCount: kpiEtcCount,
        annualPassAmount: Math.round(kpiApAmount * 100) / 100,
        annualPassCount: kpiApCount,
        grandTotalAmount: Math.round((kpiEtcAmount + kpiApAmount) * 100) / 100,
        grandTotalCount: kpiEtcCount + kpiApCount,
      },
      forward,
      reverse,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to compute analytics summary.';
    res.status(500).json({ status: 'error', message });
  }
});
