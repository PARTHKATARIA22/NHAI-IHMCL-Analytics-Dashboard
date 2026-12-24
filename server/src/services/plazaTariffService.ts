export const TARIFF_VEHICLE_CLASSES = [
  'Car/Jeep/Van',
  'LCV',
  'Bus/Truck',
  'Upto 3 Axle Vehicle',
  '4 to 6 Axle',
  'HCM/EME',
  '7 or more Axle',
] as const;

export type TariffMatchType =
  | 'EXACT'
  | 'CARRIED_FORWARD'
  | 'UPDATE_IN_RANGE'
  | 'RECORD';

export interface TariffRow {
  vehicleClass: string;
  singleJourney: number;
  returnJourney: number;
  monthlyPass: number;
  commercialDistrict: number;
}

export interface NormalizedTariffUpdate {
  date: string; // 'YYYY-MM-DD'
  concessionaireName: string;
  singleJourney: number[];
  returnJourney: number[];
  monthlyPass: number[];
  commercialDistrict: number[];
  hasDistrictCommercialData: boolean;
  rows: TariffRow[];
}

export interface MatchedTariffSnapshot extends NormalizedTariffUpdate {
  matchType: TariffMatchType;
}

export interface NormalizedPlazaTariffDoc {
  netcCode: string;
  plazaName: string;
  updates: NormalizedTariffUpdate[];
  earliestDate: string | null;
  latestDate: string | null;
}

export interface PlazaTariffSearchResult {
  netcCode: string;
  plazaName: string;
  totalUpdates: number;
  earliestDate: string | null;
  latestDate: string | null;
  snapshots: MatchedTariffSnapshot[];
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidYmd(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Parses Date objects, ISO strings (YYYY-MM-DD), and DD-MM-YYYY / DD/MM/YYYY
 * strings into a canonical 'YYYY-MM-DD' string without local timezone shifts.
 */
export function parseIsoDate(raw: unknown): string | null {
  if (!raw) return null;

  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    return `${raw.getUTCFullYear()}-${pad2(raw.getUTCMonth() + 1)}-${pad2(
      raw.getUTCDate()
    )}`;
  }

  const text = String(raw).trim();
  if (!text) return null;

  // YYYY-MM-DD (optionally followed by time component)
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(text);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (isValidYmd(y, m, d)) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
    return null;
  }

  // DD-MM-YYYY or D-M-YYYY (e.g. '1-02-2002', '02/03/2002')
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(text);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (isValidYmd(y, m, d)) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
    return null;
  }

  const fallback = new Date(text);
  if (!Number.isNaN(fallback.getTime())) {
    return `${fallback.getUTCFullYear()}-${pad2(
      fallback.getUTCMonth() + 1
    )}-${pad2(fallback.getUTCDate())}`;
  }

  return null;
}

function toNumberArray(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const num = Number(item);
    return Number.isFinite(num) ? num : 0;
  });
}

function pickFirstString(
  obj: Record<string, unknown>,
  keys: readonly string[]
): string {
  for (const key of keys) {
    const val = obj[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function pickFirstValue(
  obj: Record<string, unknown>,
  keys: readonly string[]
): unknown {
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null) {
      return obj[key];
    }
  }
  return undefined;
}

function buildRows(
  singleJourney: number[],
  returnJourney: number[],
  monthlyPass: number[],
  commercialDistrict: number[]
): TariffRow[] {
  return TARIFF_VEHICLE_CLASSES.map((vehicleClass, idx) => ({
    vehicleClass,
    singleJourney: singleJourney[idx] ?? 0,
    returnJourney: returnJourney[idx] ?? 0,
    monthlyPass: monthlyPass[idx] ?? 0,
    commercialDistrict: commercialDistrict[idx] ?? 0,
  }));
}

function normalizeUpdateEntry(raw: unknown): NormalizedTariffUpdate | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const dateRaw = pickFirstValue(obj, [
    'date',
    'effective_date',
    'effectiveDate',
    'updated_at',
    'updatedAt',
    'update_date',
    'updateDate',
  ]);
  const date = parseIsoDate(dateRaw);
  if (!date) return null;

  const concessionaireName =
    pickFirstString(obj, [
      'concessionaire_name',
      'concessionaireName',
      'concessionaire',
      'operator_name',
      'operator',
    ]) || 'Unknown Concessionaire';

  let singleJourney: number[] = [];
  let returnJourney: number[] = [];
  let monthlyPass: number[] = [];
  let commercialDistrict: number[] = [];
  let hasDistrictCommercialData = false;

  const matrixCandidate = pickFirstValue(obj, [
    'rates',
    'tariffs',
    'arr',
    'values',
    'prices',
    'fares',
    'data',
  ]);

  if (Array.isArray(matrixCandidate) && matrixCandidate.length > 0) {
    singleJourney = toNumberArray(matrixCandidate[0]);
    returnJourney = toNumberArray(matrixCandidate[1]);
    monthlyPass = toNumberArray(matrixCandidate[2]);
    if (Array.isArray(matrixCandidate[3])) {
      commercialDistrict = toNumberArray(matrixCandidate[3]);
      hasDistrictCommercialData = true;
    }
  } else {
    singleJourney = toNumberArray(
      pickFirstValue(obj, [
        'single_journey',
        'singleJourney',
        'single',
        'one_way',
      ])
    );
    returnJourney = toNumberArray(
      pickFirstValue(obj, [
        'return_journey',
        'returnJourney',
        'return',
        'round_trip',
      ])
    );
    monthlyPass = toNumberArray(
      pickFirstValue(obj, ['monthly_pass', 'monthlyPass', 'monthly'])
    );
    const rawDistrict = pickFirstValue(obj, [
      'commercial_district',
      'commercialDistrict',
      'district_commercial',
      'local_commercial',
    ]);
    if (Array.isArray(rawDistrict)) {
      commercialDistrict = toNumberArray(rawDistrict);
      hasDistrictCommercialData = true;
    }
  }

  return {
    date,
    concessionaireName,
    singleJourney,
    returnJourney,
    monthlyPass,
    commercialDistrict,
    hasDistrictCommercialData,
    rows: buildRows(singleJourney, returnJourney, monthlyPass, commercialDistrict),
  };
}

export function normalizePlazaTariffDocument(
  rawDoc: Record<string, unknown>
): NormalizedPlazaTariffDoc | null {
  const netcCode = pickFirstString(rawDoc, [
    'netc_code',
    'netcCode',
    'NETC_code',
    'netc',
    'plaza_code',
    'plazaCode',
    'plaza_id',
  ]);
  const plazaName = pickFirstString(rawDoc, [
    'plaza_name',
    'plazaName',
    'toll_plaza_name',
    'name',
  ]);

  if (!netcCode && !plazaName) {
    return null;
  }

  const rawUpdates = pickFirstValue(rawDoc, [
    'updates',
    'history',
    'snapshots',
    'revisions',
  ]);

  const parsedUpdates: NormalizedTariffUpdate[] = [];
  if (Array.isArray(rawUpdates)) {
    for (const item of rawUpdates) {
      const normalized = normalizeUpdateEntry(item);
      if (normalized) {
        parsedUpdates.push(normalized);
      }
    }
  }

  // Sort ascending by date; stable order ensures later updates on same date win
  parsedUpdates.sort((a, b) => a.date.localeCompare(b.date));

  return {
    netcCode: netcCode || 'N/A',
    plazaName: plazaName || 'Unnamed Plaza',
    updates: parsedUpdates,
    earliestDate: parsedUpdates[0]?.date ?? null,
    latestDate: parsedUpdates[parsedUpdates.length - 1]?.date ?? null,
  };
}

/**
 * Resolves effective snapshots from an ascending list of updates:
 * - No dates provided: returns all recorded snapshots (newest first).
 * - Single pinpoint date D (or fromDate === toDate): returns the latest snapshot
 *   with update.date <= D (exact match or immediately preceding snapshot).
 * - Range [fromDate, toDate]: returns the snapshot in effect at fromDate (if any)
 *   plus every update occurring in (fromDate, toDate], sorted newest first.
 */
export function resolveSnapshotsForQuery(
  updatesAscending: NormalizedTariffUpdate[],
  fromDateRaw?: string | null,
  toDateRaw?: string | null
): MatchedTariffSnapshot[] {
  if (updatesAscending.length === 0) return [];

  const fromDate = fromDateRaw ? parseIsoDate(fromDateRaw) : null;
  const toDate = toDateRaw ? parseIsoDate(toDateRaw) : null;

  // All history
  if (!fromDate && !toDate) {
    return [...updatesAscending]
      .reverse()
      .map((u) => ({ ...u, matchType: 'RECORD' as const }));
  }

  // Pinpoint single date lookup
  const isPinpoint =
    (fromDate && !toDate) || (!fromDate && toDate) || fromDate === toDate;

  if (isPinpoint) {
    const targetDate = (fromDate || toDate)!;
    let candidate: NormalizedTariffUpdate | null = null;
    for (const u of updatesAscending) {
      if (u.date <= targetDate) {
        candidate = u;
      } else {
        break;
      }
    }
    if (!candidate) return [];
    return [
      {
        ...candidate,
        matchType: candidate.date === targetDate ? 'EXACT' : 'CARRIED_FORWARD',
      },
    ];
  }

  // Date range lookup (normalize order if user reversed from/to)
  const start = fromDate! <= toDate! ? fromDate! : toDate!;
  const end = fromDate! <= toDate! ? toDate! : fromDate!;

  let baseline: NormalizedTariffUpdate | null = null;
  const inRange: NormalizedTariffUpdate[] = [];

  for (const u of updatesAscending) {
    if (u.date <= start) {
      baseline = u;
    } else if (u.date <= end) {
      inRange.push(u);
    } else {
      break;
    }
  }

  const combined: MatchedTariffSnapshot[] = [];
  if (baseline) {
    combined.push({
      ...baseline,
      matchType: baseline.date === start ? 'EXACT' : 'CARRIED_FORWARD',
    });
  }
  for (const u of inRange) {
    combined.push({ ...u, matchType: 'UPDATE_IN_RANGE' });
  }

  // Return newest first so latest effective rates appear on top
  return combined.reverse();
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
