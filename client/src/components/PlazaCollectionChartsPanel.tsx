import { BarChart, Bar, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { AnalyticsSummaryResponse } from '../types/analytics.ts';
import { formatINRCompact, formatINRExact } from '../utils/formatters.ts';

interface Point { label: string; etcAmount: number; annualPassAmount: number }

function CollectionChart({title, data}: {title: string; data: Point[]}) {
  return <section className="rounded-3xl border border-white/80 bg-white/90 p-5 sm:p-6 shadow-sm">
    <h2 className="text-base font-semibold mb-4">{title}</h2>
    {data.length === 0 ? <div className="text-center p-8 text-sm text-slate-500">No data for these filters.</div> :
      <div className="overflow-x-auto">
        <div style={{minWidth: Math.max(320, data.length * 100), height: 340}}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{top:10,right:16,left:24,bottom:30}}>
              <CartesianGrid strokeDasharray="3 3" vertical={false}/>
              <XAxis dataKey="label" interval={0} tick={{fontSize:11}} angle={-20} textAnchor="end" height={64}/>
              <YAxis tickFormatter={formatINRCompact} width={85} tick={{fontSize:11}}/>
              <Tooltip formatter={value => formatINRExact(Number(value))}/>
              <Legend/>
              <Bar dataKey="etcAmount" name="ETC" fill="#5579bf" stackId="collection"/>
              <Bar dataKey="annualPassAmount" name="Annual Pass" fill="#a28ad9" stackId="collection"/>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>}
  </section>;
}

export function PlazaCollectionChartsPanel({summary}: {summary: AnalyticsSummaryResponse}) {
  return <div className="space-y-6">
    <CollectionChart title="Collection by toll plaza" data={summary.plazas.map(p => ({...p, label: p.plazaName}))}/>
    <CollectionChart title="Collection by vehicle class" data={summary.classBreakdown.map(c => ({...c,label:c.className}))}/>
  </div>;
}
