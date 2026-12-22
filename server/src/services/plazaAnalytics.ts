export type PaymentMode = 'ALL' | 'ETC' | 'ANNUAL_PASS';

export interface Plaza {
  plazaId: number;
  stretchId: number;
  plazaOrder: number;
  plazaName: string;
}

export interface CollectionTotals {
  etcAmount: number;
  etcCount: number;
  annualPassAmount: number;
  annualPassCount: number;
  totalAmount: number;
  totalCount: number;
}

export interface ClassBreakdown extends CollectionTotals {
  vehicleClassId: number;
  className: string;
  displayOrder: number;
}

export interface PlazaCollection extends Plaza, CollectionTotals {
  classBreakdown: ClassBreakdown[];
}

export interface CollectionRow {
  exit_plaza_id: number;
  vehicle_class_id: number;
  class_name: string;
  display_order: number;
  payment_category: 'ETC' | 'ANNUAL_PASS';
  txn_count: string;
  total_amount: string;
}

// Authorisation is applied to the collecting (exit) plaza only.
export function buildPlazaScope(unrestricted: boolean, stretchIds: number[], plazaIds: number[]) {
  return unrestricted
    ? { sql: 'TRUE', params: [] as unknown[] }
    : {
        sql: '(p.stretch_id = ANY($1::int[]) OR p.plaza_id = ANY($2::int[]))',
        params: [stretchIds, plazaIds] as unknown[],
      };
}

export function buildCollectionQuery(
  allowedPlazaIds: number[], months: string[], vehicleClassIds: number[], paymentMode: PaymentMode
) {
  const params: unknown[] = [allowedPlazaIds];
  const where = ['t.exit_plaza_id = ANY($1::int[])'];
  if (months.length) {
    params.push(months);
    where.push(`t.txn_month = ANY($${params.length}::date[])`);
  }
  if (vehicleClassIds.length) {
    params.push(vehicleClassIds);
    where.push(`t.vehicle_class_id = ANY($${params.length}::int[])`);
  }
  if (paymentMode !== 'ALL') {
    params.push(paymentMode);
    where.push(`ft.payment_category = $${params.length}`);
  }
  // Include all origins and raw stretch labels for the authorised destination.
  const sql = `
    SELECT t.exit_plaza_id, vc.id AS vehicle_class_id, vc.class_name, vc.display_order,
           ft.payment_category, SUM(t.txn_count)::text AS txn_count,
           SUM(t.total_amount)::text AS total_amount
    FROM toll_transactions t
    JOIN vehicle_classes vc ON vc.id = t.vehicle_class_id
    JOIN fare_types ft ON ft.id = t.fare_type_id
    WHERE ${where.join(' AND ')}
    GROUP BY t.exit_plaza_id, vc.id, vc.class_name, vc.display_order, ft.payment_category
  `;
  return { sql, params };
}

function zero(): CollectionTotals {
  return { etcAmount: 0, etcCount: 0, annualPassAmount: 0, annualPassCount: 0, totalAmount: 0, totalCount: 0 };
}

// Accumulate integer paise and convert to rupees once for each result.
function accumulate(t: CollectionTotals, row: CollectionRow) {
  const amount = Math.round(Number(row.total_amount) * 100);
  const count = Number(row.txn_count);
  if (row.payment_category === 'ETC') {
    t.etcAmount += amount;
    t.etcCount += count;
  } else {
    t.annualPassAmount += amount;
    t.annualPassCount += count;
  }
  t.totalAmount += amount;
  t.totalCount += count;
}

function rupees(t: CollectionTotals) {
  t.etcAmount /= 100;
  t.annualPassAmount /= 100;
  t.totalAmount /= 100;
}

export function summarizeCollections(plazas: Plaza[], rows: CollectionRow[]) {
  const totals = zero();
  const plazaMap = new Map(plazas.map(p => [p.plazaId, {
    ...p, ...zero(), classMap: new Map<number, ClassBreakdown>(),
  }]));
  const classMap = new Map<number, ClassBreakdown>();
  function addClass(map: Map<number, ClassBreakdown>, row: CollectionRow) {
    let cls = map.get(row.vehicle_class_id);
    if (!cls) {
      cls = { vehicleClassId: row.vehicle_class_id, className: row.class_name,
        displayOrder: row.display_order, ...zero() };
      map.set(row.vehicle_class_id, cls);
    }
    accumulate(cls, row);
  }
  let hasData = false;
  for (const row of rows) {
    const plaza = plazaMap.get(row.exit_plaza_id);
    if (!plaza) continue;
    hasData = true;
    accumulate(totals, row);
    accumulate(plaza, row);
    addClass(plaza.classMap, row);
    addClass(classMap, row);
  }
  const finalizeClasses = (map: Map<number, ClassBreakdown>) =>
    [...map.values()].sort((a,b) => a.displayOrder - b.displayOrder || a.vehicleClassId - b.vehicleClassId)
      .map(cls => { rupees(cls); return cls; });
  const plazaCollections: PlazaCollection[] = [...plazaMap.values()].map(({classMap, ...plaza}) => {
    rupees(plaza);
    return {...plaza, classBreakdown: finalizeClasses(classMap)};
  });
  rupees(totals);
  return {
    hasData, plazas: plazaCollections, classBreakdown: finalizeClasses(classMap),
    kpis: { etcAmount: totals.etcAmount, etcCount: totals.etcCount,
      annualPassAmount: totals.annualPassAmount, annualPassCount: totals.annualPassCount,
      grandTotalAmount: totals.totalAmount, grandTotalCount: totals.totalCount },
  };
}
