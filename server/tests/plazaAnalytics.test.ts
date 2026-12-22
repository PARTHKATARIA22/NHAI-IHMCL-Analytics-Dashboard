import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCollectionQuery, buildPlazaScope, summarizeCollections, type CollectionRow, type Plaza } from '../src/services/plazaAnalytics.js';
import { buildAnalyticsWorkbook } from '../../client/src/utils/exportExcel.ts';
import * as XLSX from 'xlsx';

const plazas: Plaza[] = [
  {plazaId: 10, stretchId: 1, plazaOrder: 1, plazaName: 'A'},
  {plazaId: 20, stretchId: 1, plazaOrder: 2, plazaName: 'B'},
  {plazaId: 30, stretchId: 1, plazaOrder: 3, plazaName: 'C'},
];
const row = (exit: number, category: CollectionRow['payment_category'], amount: string, count: string, cls = 1): CollectionRow => ({
  exit_plaza_id: exit, vehicle_class_id: cls, class_name: cls === 1 ? 'Car' : 'Truck', display_order: cls,
  payment_category: category, total_amount: amount, txn_count: count,
});
const rows = [row(10,'ETC','20.10','2'), row(20,'ETC','100.20','10'),
  row(20,'ANNUAL_PASS','50.05','5'), row(20,'ETC','70.77','7',2)];

test('destination totals, class totals and KPIs reconcile to the paise', () => {
  const result = summarizeCollections(plazas, rows);
  assert.equal(result.hasData, true);
  assert.deepEqual(result.kpis, {etcAmount:191.07,etcCount:19,annualPassAmount:50.05,annualPassCount:5,grandTotalAmount:241.12,grandTotalCount:24});
  assert.equal(result.plazas[1].totalAmount,221.02);
  assert.equal(result.plazas[1].totalCount,22);
  assert.equal(result.plazas[2].totalAmount,0);
  assert.equal(result.classBreakdown[0].totalAmount,170.35);
  assert.equal(result.classBreakdown[1].totalAmount,70.77);
});

test('single destination scope and empty selection', () => {
  const result = summarizeCollections([plazas[1]], rows);
  assert.equal(result.kpis.grandTotalAmount,221.02);
  assert.deepEqual(result.plazas.map(p => p.plazaId),[20]);
  const empty = summarizeCollections([plazas[2]], []);
  assert.equal(empty.hasData, false);
  assert.equal(empty.kpis.grandTotalCount,0);
  assert.equal(empty.plazas[0].totalAmount,0);
});

test('SQL scopes strictly to authorised exit plazas, even with an empty scope', () => {
  const restricted = buildPlazaScope(false,[1],[20]);
  assert.match(restricted.sql,/p\.stretch_id = ANY\(\$1::int\[\]\) OR p\.plaza_id = ANY\(\$2::int\[\]\)/);
  assert.deepEqual(restricted.params,[[1],[20]]);
  assert.deepEqual(buildPlazaScope(false,[],[]).params,[[],[]]);
  assert.equal(buildPlazaScope(true,[],[]).sql,'TRUE');

  const query = buildCollectionQuery([20],['2026-01-01'],[2],'ANNUAL_PASS');
  assert.deepEqual(query.params,[[20],['2026-01-01'],[2],'ANNUAL_PASS']);
  assert.match(query.sql,/t\.exit_plaza_id = ANY\(\$1::int\[\]\)/);
  assert.match(query.sql,/t\.txn_month = ANY\(\$2::date\[\]\)/);
  assert.match(query.sql,/t\.vehicle_class_id = ANY\(\$3::int\[\]\)/);
  assert.match(query.sql,/ft\.payment_category = \$4/);
  assert.doesNotMatch(query.sql,/entry_plaza_id|t\.stretch_id/);
  assert.deepEqual(buildCollectionQuery([],[],[],'ALL').params,[[]]);
});

test('workbook matches dashboard values and has no journey or direction fields', () => {
  const summary = { status:'ok', meta:{stretch:{id:1,stretchCode:'S1',stretchName:null},plaza:null,paymentMode:'ALL' as const},...summarizeCollections(plazas, rows) };
  const workbook = buildAnalyticsWorkbook(summary,{stretchId:1,plazaId:null,months:['2026-01-01'],vehicleClassIds:[],paymentMode:'ALL'},'Jan 2026',[]);
  assert.deepEqual(workbook.SheetNames,['Summary KPIs','Plaza Collection','Plaza Class Detail','Class Breakdown']);
  const exported = XLSX.utils.sheet_to_json<Record<string,unknown>>(workbook.Sheets['Plaza Collection']);
  assert.equal(exported[1].Total_Amount_INR,221.02);
  assert.equal(exported[3].Total_Amount_INR,241.12);
  assert.equal(exported[3].Total_Count,24);
  for (const sheet of workbook.SheetNames) {
    assert.doesNotMatch(XLSX.utils.sheet_to_csv(workbook.Sheets[sheet]),/From_Plaza|To_Plaza|Direction|Forward|Reverse/);
  }
});
