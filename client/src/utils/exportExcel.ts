import * as XLSX from 'xlsx';
import type {
  ActiveAnalyticsFilters,
  AnalyticsSummaryResponse,
  DirectionSummary,
  FilterVehicleClass,
} from '../types/analytics.ts';
import { aggregateDirectionByClass } from './analyticsTransform.ts';

function buildPathSummaryRows(label: string, summary: DirectionSummary) {
  const rows = summary.segments.map((seg) => ({
    Direction: label,
    From_Plaza_Order: seg.entryPlazaOrder,
    From_Plaza: seg.entryPlazaName,
    To_Plaza_Order: seg.exitPlazaOrder,
    To_Plaza: seg.exitPlazaName,
    ETC_Amount_INR: seg.etcAmount,
    ETC_Count: seg.etcCount,
    Annual_Pass_Amount_INR: seg.annualPassAmount,
    Annual_Pass_Count: seg.annualPassCount,
    Total_Amount_INR: seg.totalAmount,
    Total_Count: seg.totalCount,
  }));

  rows.push({
    Direction: `${label} TOTAL`,
    From_Plaza_Order: 0,
    From_Plaza: 'Total',
    To_Plaza_Order: 0,
    To_Plaza: '',
    ETC_Amount_INR: summary.etcAmount,
    ETC_Count: summary.etcCount,
    Annual_Pass_Amount_INR: summary.annualPassAmount,
    Annual_Pass_Count: summary.annualPassCount,
    Total_Amount_INR: summary.totalAmount,
    Total_Count: summary.totalCount,
  });

  return rows;
}

function buildSegmentClassRows(label: string, summary: DirectionSummary) {
  const rows: Array<Record<string, string | number>> = [];
  for (const seg of summary.segments) {
    for (const cls of seg.classBreakdown) {
      rows.push({
        Direction: label,
        From_Plaza: seg.entryPlazaName,
        To_Plaza: seg.exitPlazaName,
        Vehicle_Class: cls.className,
        ETC_Amount_INR: cls.etcAmount,
        ETC_Count: cls.etcCount,
        Annual_Pass_Amount_INR: cls.annualPassAmount,
        Annual_Pass_Count: cls.annualPassCount,
        Total_Amount_INR: cls.totalAmount,
        Total_Count: cls.totalCount,
      });
    }
  }
  return rows;
}

export function exportAnalyticsToExcel(
  summary: AnalyticsSummaryResponse,
  filters: ActiveAnalyticsFilters,
  dateRangeLabel: string,
  availableClasses: FilterVehicleClass[]
) {
  const workbook = XLSX.utils.book_new();

  // Sheet 1: KPI & Filter Summary
  const kpiRows = [
    ['IHMCL Closed-Loop Tolling Collection Report'],
    ['Stretch', summary.meta.stretch.stretchCode],
    [
      'Route',
      `${summary.meta.entryPlaza.plazaName} (${summary.meta.entryPlaza.plazaOrder}) -> ${summary.meta.exitPlaza.plazaName} (${summary.meta.exitPlaza.plazaOrder})`,
    ],
    ['Date Range', dateRangeLabel],
    ['Direction', filters.direction === 'BOTH' ? 'Forward + Reverse' : 'Forward Only'],
    ['Payment Mode', filters.paymentMode],
    [],
    ['Metric', 'Amount (INR)', 'Transaction Count'],
    ['ETC Collection', summary.kpis.etcAmount, summary.kpis.etcCount],
    ['Annual Pass Collection', summary.kpis.annualPassAmount, summary.kpis.annualPassCount],
    ['Grand Total', summary.kpis.grandTotalAmount, summary.kpis.grandTotalCount],
  ];
  const wsKpi = XLSX.utils.aoa_to_sheet(kpiRows);
  XLSX.utils.book_append_sheet(workbook, wsKpi, 'Summary KPIs');

  // Sheet 2: Path Summary
  const pathRows = [
    ...buildPathSummaryRows('Forward', summary.forward),
    ...(summary.reverse ? buildPathSummaryRows('Reverse', summary.reverse) : []),
  ];
  const wsPath = XLSX.utils.json_to_sheet(pathRows);
  XLSX.utils.book_append_sheet(workbook, wsPath, 'Path Summary');

  // Sheet 3: Segment Class Breakdown
  const segClassRows = [
    ...buildSegmentClassRows('Forward', summary.forward),
    ...(summary.reverse ? buildSegmentClassRows('Reverse', summary.reverse) : []),
  ];
  const wsSegClass = XLSX.utils.json_to_sheet(segClassRows);
  XLSX.utils.book_append_sheet(workbook, wsSegClass, 'Segment Class Detail');

  // Sheet 4: Class Breakdown (Forward vs Reverse)
  const fwdClasses = aggregateDirectionByClass(
    summary.forward,
    availableClasses,
    filters.vehicleClassIds
  ).map((c) => ({
    Direction: 'Forward',
    Vehicle_Class: c.className,
    ETC_Amount_INR: c.etcAmount,
    ETC_Count: c.etcCount,
    Annual_Pass_Amount_INR: c.annualPassAmount,
    Annual_Pass_Count: c.annualPassCount,
    Total_Amount_INR: c.totalAmount,
    Total_Count: c.totalCount,
  }));

  const revClasses = summary.reverse
    ? aggregateDirectionByClass(
        summary.reverse,
        availableClasses,
        filters.vehicleClassIds
      ).map((c) => ({
        Direction: 'Reverse',
        Vehicle_Class: c.className,
        ETC_Amount_INR: c.etcAmount,
        ETC_Count: c.etcCount,
        Annual_Pass_Amount_INR: c.annualPassAmount,
        Annual_Pass_Count: c.annualPassCount,
        Total_Amount_INR: c.totalAmount,
        Total_Count: c.totalCount,
      }))
    : [];

  const wsClass = XLSX.utils.json_to_sheet([...fwdClasses, ...revClasses]);
  XLSX.utils.book_append_sheet(workbook, wsClass, 'Class Breakdown');

  const safeSlug = (v: string) => v.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const fileName = `IHMCL_${safeSlug(summary.meta.stretch.stretchCode)}_${safeSlug(
    summary.meta.entryPlaza.plazaName
  )}_to_${safeSlug(summary.meta.exitPlaza.plazaName)}.xlsx`;

  XLSX.writeFile(workbook, fileName);
}
