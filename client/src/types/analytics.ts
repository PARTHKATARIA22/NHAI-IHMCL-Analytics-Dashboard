export type DirectionMode = 'FORWARD' | 'BOTH';
export type PaymentMode = 'ALL' | 'ETC' | 'ANNUAL_PASS';

export interface FilterStretch {
  id: number;
  stretchCode: string;
  stretchName: string | null;
}

export interface FilterPlaza {
  plazaId: number;
  stretchId: number;
  plazaOrder: number;
  plazaName: string;
}

export interface FilterMonth {
  value: string; // 'YYYY-MM-01'
  label: string; // 'Jan 2026'
}

export interface FilterVehicleClass {
  id: number;
  className: string;
  displayOrder: number;
}

export interface AnalyticsFiltersResponse {
  status: string;
  stretches: FilterStretch[];
  selectedStretchId: number | null;
  plazas: FilterPlaza[];
  months: FilterMonth[];
  vehicleClasses: FilterVehicleClass[];
}

export interface ClassBreakdownItem {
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

export interface SegmentSummaryItem {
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

export interface DirectionSummary {
  etcAmount: number;
  etcCount: number;
  annualPassAmount: number;
  annualPassCount: number;
  totalAmount: number;
  totalCount: number;
  segments: SegmentSummaryItem[];
  missingSegments?: string[];
}

export interface AnalyticsSummaryResponse {
  status: string;
  meta: {
    stretch: FilterStretch;
    entryPlaza: { plazaId: number; plazaOrder: number; plazaName: string };
    exitPlaza: { plazaId: number; plazaOrder: number; plazaName: string };
    direction: DirectionMode;
    paymentMode: PaymentMode;
  };
  kpis: {
    etcAmount: number;
    etcCount: number;
    annualPassAmount: number;
    annualPassCount: number;
    grandTotalAmount: number;
    grandTotalCount: number;
  };
  forward: DirectionSummary;
  reverse: DirectionSummary | null;
}

export interface ActiveAnalyticsFilters {
  stretchId: number;
  entryPlazaId: number;
  exitPlazaId: number;
  direction: DirectionMode;
  months: string[];
  vehicleClassIds: number[];
  paymentMode: PaymentMode;
}
