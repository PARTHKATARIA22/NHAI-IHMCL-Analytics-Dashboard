import * as XLSX from 'xlsx';
import type { ActiveAnalyticsFilters, AnalyticsSummaryResponse, CollectionTotals, FilterVehicleClass } from '../types/analytics.ts';

function columns(t: CollectionTotals) {
  return {
    ETC_Amount_INR: t.etcAmount,
    ETC_Count: t.etcCount,
    Annual_Pass_Amount_INR: t.annualPassAmount,
    Annual_Pass_Count: t.annualPassCount,
    Total_Amount_INR: t.totalAmount,
    Total_Count: t.totalCount,
  };
}

export function buildAnalyticsWorkbook(summary: AnalyticsSummaryResponse, filters: ActiveAnalyticsFilters,
  dateRangeLabel: string, availableClasses: FilterVehicleClass[]) {
  const workbook = XLSX.utils.book_new();
  const {meta, kpis} = summary;
  const total = {...kpis, totalAmount: kpis.grandTotalAmount, totalCount: kpis.grandTotalCount};
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['IHMCL Toll Plaza Collection Report'],
    ['Stretch', meta.stretch.stretchCode],
    ['Toll Plaza', meta.plaza ? `${meta.plaza.plazaName} (${meta.plaza.plazaId})` : 'All available plazas'],
    ['Date Range', dateRangeLabel],
    ['Vehicle Classes', availableClasses.filter(c => !filters.vehicleClassIds.length || filters.vehicleClassIds.includes(c.id)).map(c => c.className).join(', ')],
    ['Payment Mode', filters.paymentMode],
    ['Data', summary.hasData ? 'Matching transactions' : 'No matching transactions'],
    [],
    ['Metric','Amount (INR)','Transaction Count'],
    ['ETC Collection',kpis.etcAmount,kpis.etcCount],
    ['Annual Pass Collection',kpis.annualPassAmount,kpis.annualPassCount],
    ['Grand Total',kpis.grandTotalAmount,kpis.grandTotalCount],
  ]), 'Summary KPIs');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([
    ...summary.plazas.map(p => ({Plaza_ID: p.plazaId as number | string, Toll_Plaza:p.plazaName, ...columns(p)})),
    {Plaza_ID:'', Toll_Plaza:'Grand total',...columns(total)},
  ]), 'Plaza Collection');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(summary.plazas.flatMap(p =>
    p.classBreakdown.map(c => ({Plaza_ID:p.plazaId,Toll_Plaza:p.plazaName,Vehicle_Class:c.className,...columns(c)}))),
    {header:['Plaza_ID','Toll_Plaza','Vehicle_Class',...Object.keys(columns(total))]}), 'Plaza Class Detail');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([
    ...summary.classBreakdown.map(c => ({Vehicle_Class:c.className,...columns(c)})),
    {Vehicle_Class:'Grand total',...columns(total)},
  ]), 'Class Breakdown');
  return workbook;
}

export function exportAnalyticsToExcel(summary: AnalyticsSummaryResponse, filters: ActiveAnalyticsFilters,
  dateRangeLabel: string, availableClasses: FilterVehicleClass[]) {
  const slug = (v: string) => v.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const plaza = summary.meta.plaza;
  XLSX.writeFile(buildAnalyticsWorkbook(summary,filters,dateRangeLabel,availableClasses),
    `IHMCL_${slug(summary.meta.stretch.stretchCode)}_${plaza ? slug(plaza.plazaName) + '_' + plaza.plazaId : 'all_plazas'}.xlsx`);
}
