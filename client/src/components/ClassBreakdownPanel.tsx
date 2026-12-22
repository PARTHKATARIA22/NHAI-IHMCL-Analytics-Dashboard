import type { AnalyticsSummaryResponse } from '../types/analytics.ts';
import { CollectionCells, CollectionHeaders } from './PlazaCollectionPanel.tsx';

export function ClassBreakdownPanel({summary}: {summary: AnalyticsSummaryResponse}) {
  const {kpis} = summary;
  return <section className="rounded-3xl border border-white/80 bg-white/90 p-5 sm:p-6 shadow-sm">
    <h2 className="text-base font-semibold">Vehicle Class Breakdown</h2>
    <p className="text-xs mt-1 text-slate-500">Collections across the selected toll plazas and filters.</p>
    <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full text-xs">
        <CollectionHeaders label="Vehicle class"/>
        <tbody className="divide-y divide-slate-100">
          {summary.classBreakdown.map(cls => <tr key={cls.vehicleClassId}>
            <th scope="row" className="px-4 py-3 text-left whitespace-nowrap font-medium">{cls.className}</th>
            <CollectionCells totals={cls}/>
          </tr>)}
          {!summary.classBreakdown.length && <tr><td colSpan={7} className="p-6 text-center text-slate-500">No transactions match the selected filters.</td></tr>}
        </tbody>
        <tfoot className="bg-slate-100 font-semibold"><tr>
          <th scope="row" className="px-4 py-3 text-left">Grand total</th>
          <CollectionCells totals={{...kpis,totalAmount:kpis.grandTotalAmount,totalCount:kpis.grandTotalCount}}/>
        </tr></tfoot>
      </table>
    </div>
  </section>;
}
