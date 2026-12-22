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

export interface CollectionTotals {
  etcAmount: number;
  etcCount: number;
  annualPassAmount: number;
  annualPassCount: number;
  totalAmount: number;
  totalCount: number;
}

export interface ClassBreakdownItem extends CollectionTotals {
  vehicleClassId: number;
  className: string;
  displayOrder: number;
}

export interface PlazaCollection extends FilterPlaza, CollectionTotals {
  classBreakdown: ClassBreakdownItem[];
}

export interface AnalyticsSummaryResponse {
  status: string;
  hasData: boolean;
  meta: {
    stretch: FilterStretch;
    plaza: FilterPlaza | null;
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
  plazas: PlazaCollection[];
  classBreakdown: ClassBreakdownItem[];
}

export interface ActiveAnalyticsFilters {
  stretchId: number;
  plazaId: number | null;
  months: string[];
  vehicleClassIds: number[];
  paymentMode: PaymentMode;
}
