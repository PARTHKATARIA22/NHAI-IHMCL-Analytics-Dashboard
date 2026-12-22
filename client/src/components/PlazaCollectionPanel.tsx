import { Fragment, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { AnalyticsSummaryResponse, CollectionTotals } from '../types/analytics.ts';
import { formatINRExact } from '../utils/formatters.ts';

export function CollectionCells({totals}: {totals: CollectionTotals}) {
  return <>
    <td className="px-4 py-3 text-right tabular-nums">{formatINRExact(totals.etcAmount)}</td>
    <td className="px-4 py-3 text-right tabular-nums">{totals.etcCount.toLocaleString('en-IN')}</td>
    <td className="px-4 py-3 text-right tabular-nums">{formatINRExact(totals.annualPassAmount)}</td>
    <td className="px-4 py-3 text-right tabular-nums">{totals.annualPassCount.toLocaleString('en-IN')}</td>
    <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatINRExact(totals.totalAmount)}</td>
    <td className="px-4 py-3 text-right font-semibold tabular-nums">{totals.totalCount.toLocaleString('en-IN')}</td>
  </>;
}

export function CollectionHeaders({label}: {label: string}) {
  return <thead className="bg-slate-100 text-xs text-slate-600">
    <tr>
      <th scope="col" className="text-left px-4 py-3">{label}</th>
      {['ETC amount', 'ETC count', 'Annual Pass amount', 'Annual Pass count', 'Total amount', 'Total count'].map(title =>
        <th scope="col" key={title} className="text-right whitespace-nowrap px-4 py-3">{title}</th>)}
    </tr>
  </thead>;
}

export function PlazaCollectionPanel({summary}: {summary: AnalyticsSummaryResponse}) {
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const toggle = (id: number) => setExpanded(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const {kpis, plazas} = summary;
  const total = { ...kpis, totalAmount: kpis.grandTotalAmount, totalCount: kpis.grandTotalCount };
  return <section className="rounded-3xl border border-white/80 bg-white/90 p-5 sm:p-6 shadow-sm">
    <h2 className="text-base font-semibold">Plaza-wise Collection</h2>
    <p className="text-xs mt-1 text-slate-500">Collection attributed to the toll plaza where each transaction ends. Expand a plaza to view vehicle classes.</p>
    <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full text-xs">
        <CollectionHeaders label="Toll plaza"/>
        <tbody className="divide-y divide-slate-100">
          {plazas.map(p => <Fragment key={p.plazaId}>
            <tr>
              <th scope="row" className="px-4 py-3 text-left font-medium whitespace-nowrap">
                <button type="button" aria-expanded={expanded.has(p.plazaId)} onClick={() => toggle(p.plazaId)}
                  disabled={!p.classBreakdown.length} className="inline-flex items-center gap-2 cursor-pointer disabled:cursor-default">
                  {p.classBreakdown.length > 0 && (expanded.has(p.plazaId) ? <ChevronDown size={14}/> : <ChevronRight size={14}/>)}
                  <span>{p.plazaName} <span className="text-slate-400 font-normal">({p.plazaId})</span></span>
                </button>
              </th>
              <CollectionCells totals={p}/>
            </tr>
            {expanded.has(p.plazaId) && p.classBreakdown.map(cls => <tr key={cls.vehicleClassId} className="bg-slate-50/80">
              <th scope="row" className="pl-10 pr-4 py-3 text-left text-slate-600 font-normal whitespace-nowrap">{cls.className}</th>
              <CollectionCells totals={cls}/>
            </tr>)}
          </Fragment>)}
        </tbody>
        <tfoot className="bg-slate-100 font-semibold"><tr><th scope="row" className="px-4 py-3 text-left">Grand total</th><CollectionCells totals={total}/></tr></tfoot>
      </table>
    </div>
  </section>;
}
