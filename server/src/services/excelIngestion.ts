import { createRequire } from 'node:module';
import type * as XlsxTypes from 'xlsx';
import { getPool } from '../db/pool.js';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx') as typeof XlsxTypes;

export interface ParsedPlazaCandidate {
  plazaId: number;
  stretchCode: string;
  plazaOrder: number;
  plazaName: string;
}

export interface AggregatedTollRow {
  txnMonth: string; // 'YYYY-MM-01'
  stretchCode: string;
  entryPlazaId: number;
  exitPlazaId: number;
  vehicleClass: string;
  fareType: string;
  txnCount: number;
  totalAmount: number;
}

export interface ParsedWorkbookResult {
  rawTransactionRows: number;
  skippedBlankRows: number;
  aggregatedRows: AggregatedTollRow[];
  duplicatesMerged: number;
  stretches: string[];
  plazas: ParsedPlazaCandidate[];
  vehicleClasses: string[];
  fareTypes: Array<{ fareCode: string; paymentCategory: 'ETC' | 'ANNUAL_PASS' }>;
  months: string[];
  warnings: string[];
}

export interface IngestionSummary {
  batchId: string;
  fileName: string;
  rawTransactionRows: number;
  aggregatedRowCount: number;
  duplicatesMerged: number;
  stretchesUpserted: number;
  plazasUpserted: number;
  vehicleClassesCount: number;
  fareTypesCount: number;
  months: string[];
  totalTxnCount: number;
  totalAmount: number;
  warnings: string[];
}

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function parseTxnMonth(raw: unknown, rowIndex: number): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const parsed = XLSX.SSF?.parse_date_code?.(raw);
    if (parsed && parsed.y && parsed.m) {
      return `${parsed.y}-${pad2(parsed.m)}-01`;
    }
    // Fallback Excel 1900 serial date conversion (Unix epoch = 25569)
    const utc = new Date(Math.round((raw - 25569) * 86_400_000));
    if (Number.isNaN(utc.getTime())) {
      throw new Error(`Row ${rowIndex}: Invalid Excel date serial "${raw}" in txn_month.`);
    }
    return `${utc.getUTCFullYear()}-${pad2(utc.getUTCMonth() + 1)}-01`;
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${raw.getUTCFullYear()}-${pad2(raw.getUTCMonth() + 1)}-01`;
  }

  const text = String(raw ?? '').trim();
  if (!text) {
    throw new Error(`Row ${rowIndex}: Missing txn_month value.`);
  }

  // Handle 'YYYY-MM' or 'YYYY-MM-DD'
  const isoMatch = /^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?$/.exec(text);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12) {
      return `${year}-${pad2(month)}-01`;
    }
  }

  // Handle 'MM/YYYY' or 'MM-YYYY'
  const mmyyyyMatch = /^(\d{1,2})[-/](\d{4})$/.exec(text);
  if (mmyyyyMatch) {
    const month = Number(mmyyyyMatch[1]);
    const year = Number(mmyyyyMatch[2]);
    if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12) {
      return `${year}-${pad2(month)}-01`;
    }
  }

  // Fallback for JS-parsable month strings like 'Jan 2026'
  const parsedDate = new Date(text);
  if (!Number.isNaN(parsedDate.getTime())) {
    return `${parsedDate.getUTCFullYear()}-${pad2(parsedDate.getUTCMonth() + 1)}-01`;
  }

  throw new Error(`Row ${rowIndex}: Unrecognized txn_month format "${text}".`);
}

function parseIntStrict(raw: unknown, fieldName: string, rowIndex: number): number {
  const num = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim());
  if (!Number.isFinite(num)) {
    throw new Error(`Row ${rowIndex}: Invalid numeric value "${raw}" for ${fieldName}.`);
  }
  return Math.round(num);
}

function parseNumberStrict(raw: unknown, fieldName: string, rowIndex: number): number {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return 0;
  }
  const num = typeof raw === 'number' ? raw : Number(String(raw).replace(/,/g, '').trim());
  if (!Number.isFinite(num)) {
    throw new Error(`Row ${rowIndex}: Invalid numeric value "${raw}" for ${fieldName}.`);
  }
  return num;
}

export function categorizeFareType(fareCode: string): 'ETC' | 'ANNUAL_PASS' {
  return fareCode.toUpperCase().includes('ANNUAL') ? 'ANNUAL_PASS' : 'ETC';
}

interface PlazaVote {
  plazaId: number;
  stretchCode: string;
  plazaOrder: number;
  plazaName: string;
  weight: number;
}

export function parseTollWorkbook(buffer: Buffer): ParsedWorkbookResult {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  if (workbook.SheetNames.length === 0) {
    throw new Error('The uploaded Excel file contains no worksheets.');
  }

  const REQUIRED_TXN_COLS = [
    'txn_month',
    'entry_plaza_id',
    'entry_plaza_order',
    'entry_plaza_name',
    'exit_plaza_id',
    'exit_plaza_order',
    'exit_plaza_name',
    'vehicle_class',
    'fare_type',
    'txn_count',
    'total_amount',
    'stretch',
  ] as const;

  let txnSheetRows: Record<string, unknown>[] | null = null;
  let metaSheetRows: Array<{ plazaId: number; plazaOrder: number; plazaName: string }> = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    if (matrix.length === 0) continue;

    const headerRow = (matrix[0] ?? []).map(normalizeHeader);

    const hasAllTxnCols = REQUIRED_TXN_COLS.every((col) => headerRow.includes(col));
    if (hasAllTxnCols && !txnSheetRows) {
      txnSheetRows = [];
      for (let i = 1; i < matrix.length; i++) {
        const rowArr = matrix[i] ?? [];
        const hasValue = rowArr.some((cell) => String(cell ?? '').trim() !== '');
        if (!hasValue) continue;
        const record: Record<string, unknown> = {};
        for (let c = 0; c < headerRow.length; c++) {
          if (headerRow[c]) {
            record[headerRow[c]] = rowArr[c];
          }
        }
        txnSheetRows.push(record);
      }
      continue;
    }

    const isMetaSheet =
      headerRow.includes('plaza_id') &&
      headerRow.includes('plaza_order') &&
      headerRow.includes('plaza_name');

    if (isMetaSheet) {
      const pidIdx = headerRow.indexOf('plaza_id');
      const ordIdx = headerRow.indexOf('plaza_order');
      const nameIdx = headerRow.indexOf('plaza_name');
      for (let i = 1; i < matrix.length; i++) {
        const rowArr = matrix[i] ?? [];
        const rawPid = rowArr[pidIdx];
        const rawOrd = rowArr[ordIdx];
        const rawName = String(rowArr[nameIdx] ?? '').trim();
        if (String(rawPid ?? '').trim() === '' || !rawName) continue;
        metaSheetRows.push({
          plazaId: parseIntStrict(rawPid, 'plaza_id', i + 1),
          plazaOrder: parseIntStrict(rawOrd, 'plaza_order', i + 1),
          plazaName: rawName,
        });
      }
    }
  }

  if (!txnSheetRows || txnSheetRows.length === 0) {
    throw new Error(
      'Could not find a valid transaction worksheet containing columns: txn_month, entry_plaza_id, entry_plaza_order, entry_plaza_name, exit_plaza_id, exit_plaza_order, exit_plaza_name, vehicle_class, fare_type, txn_count, total_amount, stretch.'
    );
  }

  const warnings: string[] = [];
  const stretchSet = new Set<string>();
  const vehicleClassSet = new Set<string>();
  const fareTypeSet = new Set<string>();
  const monthSet = new Set<string>();

  // Vote tracker per plaza_id -> map of "stretch|order|name" -> PlazaVote
  const plazaVotes = new Map<number, Map<string, PlazaVote>>();
  const stretchMatchForMeta = new Map<string, number>();

  const recordVote = (
    plazaId: number,
    stretchCode: string,
    plazaOrder: number,
    plazaName: string,
    weight: number
  ) => {
    let candidates = plazaVotes.get(plazaId);
    if (!candidates) {
      candidates = new Map();
      plazaVotes.set(plazaId, candidates);
    }
    const key = `${stretchCode}|${plazaOrder}|${plazaName}`;
    const existing = candidates.get(key);
    if (existing) {
      existing.weight += weight;
    } else {
      candidates.set(key, { plazaId, stretchCode, plazaOrder, plazaName, weight });
    }
  };

  // Aggregate duplicate composite keys in memory (keep raw precision until final normalization)
  const aggregatedMap = new Map<string, AggregatedTollRow>();
  let rawTransactionRows = 0;
  let skippedBlankRows = 0;

  for (let idx = 0; idx < txnSheetRows.length; idx++) {
    const r = txnSheetRows[idx];
    const excelRowNum = idx + 2;

    const stretchCode = String(r.stretch ?? '').trim().toUpperCase();
    const vehicleClass = String(r.vehicle_class ?? '').trim();
    const fareType = String(r.fare_type ?? '').trim().toUpperCase();

    if (!stretchCode && !vehicleClass && !fareType) {
      skippedBlankRows++;
      continue;
    }

    if (!stretchCode) throw new Error(`Row ${excelRowNum}: Missing stretch value.`);
    if (!vehicleClass) throw new Error(`Row ${excelRowNum}: Missing vehicle_class value.`);
    if (!fareType) throw new Error(`Row ${excelRowNum}: Missing fare_type value.`);

    const txnMonth = parseTxnMonth(r.txn_month, excelRowNum);
    const entryPlazaId = parseIntStrict(r.entry_plaza_id, 'entry_plaza_id', excelRowNum);
    const entryPlazaOrder = parseIntStrict(r.entry_plaza_order, 'entry_plaza_order', excelRowNum);
    const entryPlazaName = String(r.entry_plaza_name ?? '').trim();
    const exitPlazaId = parseIntStrict(r.exit_plaza_id, 'exit_plaza_id', excelRowNum);
    const exitPlazaOrder = parseIntStrict(r.exit_plaza_order, 'exit_plaza_order', excelRowNum);
    const exitPlazaName = String(r.exit_plaza_name ?? '').trim();
    const txnCount = parseIntStrict(r.txn_count, 'txn_count', excelRowNum);
    const totalAmount = parseNumberStrict(r.total_amount, 'total_amount', excelRowNum);

    if (!entryPlazaName) throw new Error(`Row ${excelRowNum}: Missing entry_plaza_name.`);
    if (!exitPlazaName) throw new Error(`Row ${excelRowNum}: Missing exit_plaza_name.`);

    rawTransactionRows++;
    stretchSet.add(stretchCode);
    vehicleClassSet.add(vehicleClass);
    fareTypeSet.add(fareType);
    monthSet.add(txnMonth);

    recordVote(entryPlazaId, stretchCode, entryPlazaOrder, entryPlazaName, 1);
    recordVote(exitPlazaId, stretchCode, exitPlazaOrder, exitPlazaName, 1);

    // Track which stretch Sheet 1 plazas belong to
    for (const meta of metaSheetRows) {
      if (meta.plazaId === entryPlazaId || meta.plazaId === exitPlazaId) {
        stretchMatchForMeta.set(stretchCode, (stretchMatchForMeta.get(stretchCode) ?? 0) + 1);
      }
    }

    const compositeKey = `${txnMonth}|${stretchCode}|${entryPlazaId}|${exitPlazaId}|${vehicleClass}|${fareType}`;
    const existing = aggregatedMap.get(compositeKey);
    if (existing) {
      existing.txnCount += txnCount;
      existing.totalAmount += totalAmount;
    } else {
      aggregatedMap.set(compositeKey, {
        txnMonth,
        stretchCode,
        entryPlazaId,
        exitPlazaId,
        vehicleClass,
        fareType,
        txnCount,
        totalAmount,
      });
    }
  }

  // Incorporate Sheet 1 metadata plazas into the dominant matching stretch
  if (metaSheetRows.length > 0) {
    let dominantStretch = Array.from(stretchSet)[0];
    let bestCount = -1;
    for (const [st, cnt] of stretchMatchForMeta.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        dominantStretch = st;
      }
    }

    if (dominantStretch) {
      for (const meta of metaSheetRows) {
        // Sheet 1 defines the authoritative order/name for its stretch (weight 100)
        recordVote(meta.plazaId, dominantStretch, meta.plazaOrder, meta.plazaName, 100);
      }
    }
  }

  // Pick each plaza's dominant (stretchCode, plazaOrder, plazaName) and prevent
  // two different plaza_ids from claiming the same (stretchCode, plazaOrder).
  const rankedPlazas: Array<{ plazaId: number; options: PlazaVote[] }> = [];
  for (const [plazaId, candidateMap] of plazaVotes.entries()) {
    const options = Array.from(candidateMap.values()).sort((a, b) => b.weight - a.weight);
    rankedPlazas.push({ plazaId, options });
  }

  // Sort by highest primary weight descending so authoritative plazas win their slot first
  rankedPlazas.sort((a, b) => (b.options[0]?.weight ?? 0) - (a.options[0]?.weight ?? 0));

  const claimedStretchOrder = new Map<string, number>();
  const resolvedPlazas: ParsedPlazaCandidate[] = [];

  for (const item of rankedPlazas) {
    let chosen: PlazaVote | undefined;
    for (const opt of item.options) {
      const slotKey = `${opt.stretchCode}|${opt.plazaOrder}`;
      if (!claimedStretchOrder.has(slotKey)) {
        chosen = opt;
        claimedStretchOrder.set(slotKey, item.plazaId);
        break;
      }
    }

    if (!chosen) {
      const fallback = item.options[0];
      let nextOrder = fallback.plazaOrder;
      while (claimedStretchOrder.has(`${fallback.stretchCode}|${nextOrder}`)) {
        nextOrder++;
      }
      warnings.push(
        `Plaza ${item.plazaId} (${fallback.plazaName}) conflicted on ${fallback.stretchCode} order ${fallback.plazaOrder}; assigned order ${nextOrder}.`
      );
      chosen = { ...fallback, plazaOrder: nextOrder };
      claimedStretchOrder.set(`${chosen.stretchCode}|${chosen.plazaOrder}`, item.plazaId);
    } else if (item.options.length > 1) {
      warnings.push(
        `Plaza ${item.plazaId} (${chosen.plazaName}) appeared in multiple stretches; mapped home stretch to ${chosen.stretchCode} (order ${chosen.plazaOrder}).`
      );
    }

    resolvedPlazas.push({
      plazaId: chosen.plazaId,
      stretchCode: chosen.stretchCode,
      plazaOrder: chosen.plazaOrder,
      plazaName: chosen.plazaName,
    });
  }

  const plazaHomeStretch = new Map(resolvedPlazas.map((p) => [p.plazaId, p.stretchCode]));
  const normalizedAggMap = new Map<string, AggregatedTollRow>();
  let reassignedRows = 0;

  for (const row of aggregatedMap.values()) {
    const entryHome = plazaHomeStretch.get(row.entryPlazaId);
    const exitHome = plazaHomeStretch.get(row.exitPlazaId);
    const targetStretch =
      entryHome && exitHome && entryHome === exitHome ? entryHome : row.stretchCode;

    if (targetStretch !== row.stretchCode) {
      reassignedRows++;
    }

    const normKey = `${row.txnMonth}|${targetStretch}|${row.entryPlazaId}|${row.exitPlazaId}|${row.vehicleClass}|${row.fareType}`;
    const existing = normalizedAggMap.get(normKey);
    if (existing) {
      existing.txnCount += row.txnCount;
      existing.totalAmount += row.totalAmount;
    } else {
      normalizedAggMap.set(normKey, { ...row, stretchCode: targetStretch });
    }
  }

  if (reassignedRows > 0) {
    warnings.push(
      `Normalized ${reassignedRows} aggregated row(s) whose stretch label differed from both plazas' resolved home stretch.`
    );
  }

  const aggregatedRows = Array.from(normalizedAggMap.values()).map((row) => ({
    ...row,
    totalAmount: Math.round(row.totalAmount * 100) / 100,
  }));

  return {
    rawTransactionRows,
    skippedBlankRows,
    aggregatedRows,
    duplicatesMerged: rawTransactionRows - aggregatedRows.length,
    stretches: Array.from(stretchSet).sort(),
    plazas: resolvedPlazas.sort(
      (a, b) => a.stretchCode.localeCompare(b.stretchCode) || a.plazaOrder - b.plazaOrder
    ),
    vehicleClasses: Array.from(vehicleClassSet).sort(),
    fareTypes: Array.from(fareTypeSet)
      .sort()
      .map((fareCode) => ({
        fareCode,
        paymentCategory: categorizeFareType(fareCode),
      })),
    months: Array.from(monthSet).sort(),
    warnings,
  };
}

export async function ingestTollWorkbook(
  buffer: Buffer,
  fileName: string,
  uploadedByUserId: string
): Promise<IngestionSummary> {
  const parsed = parseTollWorkbook(buffer);
  const db = getPool();
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    // 1. Create batch log entry
    const batchInsert = await client.query<{ id: string }>(
      `INSERT INTO upload_batches (uploaded_by, file_name, row_count, status)
       VALUES ($1, $2, 0, 'PROCESSING')
       RETURNING id`,
      [uploadedByUserId, fileName]
    );
    const batchId = batchInsert.rows[0].id;

    // 2. Upsert stretches
    if (parsed.stretches.length > 0) {
      await client.query(
        `INSERT INTO stretches (stretch_code)
         SELECT UNNEST($1::text[])
         ON CONFLICT (stretch_code) DO NOTHING`,
        [parsed.stretches]
      );
    }
    const stretchesResult = await client.query<{ id: number; stretch_code: string }>(
      `SELECT id, stretch_code FROM stretches`
    );
    const stretchIdByCode = new Map(
      stretchesResult.rows.map((r) => [r.stretch_code, r.id])
    );

    // 3. Upsert plazas while respecting existing (stretch_id, plaza_order) constraints
    const existingPlazasResult = await client.query<{
      plaza_id: number;
      stretch_id: number;
      plaza_order: number;
    }>(`SELECT plaza_id, stretch_id, plaza_order FROM plazas`);

    const occupiedSlots = new Map<string, number>();
    for (const row of existingPlazasResult.rows) {
      occupiedSlots.set(`${row.stretch_id}|${row.plaza_order}`, row.plaza_id);
    }

    let plazasUpserted = 0;
    for (const p of parsed.plazas) {
      const stretchId = stretchIdByCode.get(p.stretchCode);
      if (!stretchId) continue;

      let targetOrder = p.plazaOrder;
      const occupant = occupiedSlots.get(`${stretchId}|${targetOrder}`);
      if (occupant !== undefined && occupant !== p.plazaId) {
        // Avoid colliding with an already-persisted different plaza_id at that order
        while (
          occupiedSlots.has(`${stretchId}|${targetOrder}`) &&
          occupiedSlots.get(`${stretchId}|${targetOrder}`) !== p.plazaId
        ) {
          targetOrder++;
        }
        parsed.warnings.push(
          `Existing plaza ${occupant} already holds ${p.stretchCode} order ${p.plazaOrder}; stored plaza ${p.plazaId} (${p.plazaName}) at order ${targetOrder}.`
        );
      }

      await client.query(
        `INSERT INTO plazas (plaza_id, stretch_id, plaza_order, plaza_name)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (plaza_id) DO UPDATE
         SET stretch_id = EXCLUDED.stretch_id,
             plaza_order = EXCLUDED.plaza_order,
             plaza_name = EXCLUDED.plaza_name`,
        [p.plazaId, stretchId, targetOrder, p.plazaName]
      );
      occupiedSlots.set(`${stretchId}|${targetOrder}`, p.plazaId);
      plazasUpserted++;
    }

    // 4. Upsert vehicle_classes (preserve existing display_order, append any new ones)
    const maxOrderResult = await client.query<{ max_order: number }>(
      `SELECT COALESCE(MAX(display_order), 0)::int AS max_order FROM vehicle_classes`
    );
    let nextDisplayOrder = (maxOrderResult.rows[0]?.max_order ?? 0) + 1;

    for (const className of parsed.vehicleClasses) {
      const res = await client.query(
        `INSERT INTO vehicle_classes (class_name, display_order)
         VALUES ($1, $2)
         ON CONFLICT (class_name) DO NOTHING`,
        [className, nextDisplayOrder]
      );
      if ((res.rowCount ?? 0) > 0) {
        nextDisplayOrder++;
      }
    }

    const vcResult = await client.query<{ id: number; class_name: string }>(
      `SELECT id, class_name FROM vehicle_classes`
    );
    const vcIdByName = new Map(vcResult.rows.map((r) => [r.class_name, r.id]));

    // 5. Upsert fare_types with ETC vs ANNUAL_PASS categorization
    for (const ft of parsed.fareTypes) {
      await client.query(
        `INSERT INTO fare_types (fare_code, payment_category)
         VALUES ($1, $2)
         ON CONFLICT (fare_code) DO UPDATE
         SET payment_category = EXCLUDED.payment_category`,
        [ft.fareCode, ft.paymentCategory]
      );
    }

    const ftResult = await client.query<{ id: number; fare_code: string }>(
      `SELECT id, fare_code FROM fare_types`
    );
    const ftIdByCode = new Map(ftResult.rows.map((r) => [r.fare_code, r.id]));

    // 6. Bulk upsert aggregated toll_transactions in chunks of 1000
    const CHUNK_SIZE = 1000;
    let totalTxnCount = 0;
    let totalAmount = 0;

    for (let i = 0; i < parsed.aggregatedRows.length; i += CHUNK_SIZE) {
      const chunk = parsed.aggregatedRows.slice(i, i + CHUNK_SIZE);

      const months: string[] = [];
      const stretchIds: number[] = [];
      const entryPlazaIds: number[] = [];
      const exitPlazaIds: number[] = [];
      const vcIds: number[] = [];
      const ftIds: number[] = [];
      const counts: number[] = [];
      const amounts: string[] = [];
      const batchIds: string[] = [];

      for (const row of chunk) {
        const stretchId = stretchIdByCode.get(row.stretchCode);
        const vcId = vcIdByName.get(row.vehicleClass);
        const ftId = ftIdByCode.get(row.fareType);
        if (!stretchId || !vcId || !ftId) {
          throw new Error(
            `Internal mapping error for ${row.stretchCode} / ${row.vehicleClass} / ${row.fareType}`
          );
        }

        months.push(row.txnMonth);
        stretchIds.push(stretchId);
        entryPlazaIds.push(row.entryPlazaId);
        exitPlazaIds.push(row.exitPlazaId);
        vcIds.push(vcId);
        ftIds.push(ftId);
        counts.push(row.txnCount);
        amounts.push(row.totalAmount.toFixed(2));
        batchIds.push(batchId);

        totalTxnCount += row.txnCount;
        totalAmount += row.totalAmount;
      }

      await client.query(
        `INSERT INTO toll_transactions (
           txn_month, stretch_id, entry_plaza_id, exit_plaza_id,
           vehicle_class_id, fare_type_id, txn_count, total_amount, batch_id
         )
         SELECT * FROM UNNEST(
           $1::date[],
           $2::int[],
           $3::int[],
           $4::int[],
           $5::int[],
           $6::int[],
           $7::bigint[],
           $8::numeric[],
           $9::uuid[]
         )
         ON CONFLICT (txn_month, stretch_id, entry_plaza_id, exit_plaza_id, vehicle_class_id, fare_type_id)
         DO UPDATE SET
           txn_count = EXCLUDED.txn_count,
           total_amount = EXCLUDED.total_amount,
           batch_id = EXCLUDED.batch_id,
           updated_at = NOW()`,
        [
          months,
          stretchIds,
          entryPlazaIds,
          exitPlazaIds,
          vcIds,
          ftIds,
          counts,
          amounts,
          batchIds,
        ]
      );
    }

    // 7. Finalize upload_batches record
    await client.query(
      `UPDATE upload_batches
       SET row_count = $1, status = 'COMPLETED'
       WHERE id = $2`,
      [parsed.aggregatedRows.length, batchId]
    );

    await client.query('COMMIT');

    return {
      batchId,
      fileName,
      rawTransactionRows: parsed.rawTransactionRows,
      aggregatedRowCount: parsed.aggregatedRows.length,
      duplicatesMerged: parsed.duplicatesMerged,
      stretchesUpserted: parsed.stretches.length,
      plazasUpserted,
      vehicleClassesCount: parsed.vehicleClasses.length,
      fareTypesCount: parsed.fareTypes.length,
      months: parsed.months,
      totalTxnCount,
      totalAmount: Math.round(totalAmount * 100) / 100,
      warnings: parsed.warnings,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
