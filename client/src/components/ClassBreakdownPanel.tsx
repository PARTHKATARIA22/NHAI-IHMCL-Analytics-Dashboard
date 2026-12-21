import type {
  ClassBreakdownItem,
  DirectionSummary,
  FilterVehicleClass,
} from '../types/analytics.ts';
import { aggregateDirectionByClass } from '../utils/analyticsTransform.ts';
import {
  formatCountCompact,
  formatINRCompact,
  formatINRExact,
} from '../utils/formatters.ts';

interface ClassBreakdownCardProps {
  title: 'Forward' | 'Reverse';
  pairLabel: string;
  dateLabel: string;
  stretchCode: string;
  summary: DirectionSummary;
  rows: ClassBreakdownItem[];
}

function ClassBreakdownCard({
  title,
  pairLabel,
  dateLabel,
  stretchCode,
  summary,
  rows,
}: ClassBreakdownCardProps) {
  const isForward = title === 'Forward';

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 px-1">
        {isForward ? (
          <span className="h-3 w-3 rounded-full bg-indigo-600 shadow-2xs" />
        ) : (
          <span className="h-2.5 w-2.5 rotate-45 bg-blue-600 shadow-2xs" />
        )}
        <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
      </div>

      <section className="rounded-3xl border border-white/80 bg-white/85 backdrop-blur-md shadow-sm p-5 space-y-4">
        <div className="rounded-2xl border border-slate-200/80 border-l-4 border-l-slate-800 bg-slate-100/80 px-4 py-2.5 text-xs text-slate-700">
          <span className="font-semibold text-slate-900">Pair:</span> {pairLabel}
          <span className="mx-2 text-slate-400">&bull;</span>
          <span className="font-semibold text-slate-900">Date:</span> {dateLabel}
          <span className="mx-2 text-slate-400">&bull;</span>
          <span className="font-semibold text-slate-900">Stretch:</span> {stretchCode}
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white">
          <table className="min-w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/80 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-3.5 py-2.5 text-left" />
                <th
                  colSpan={2}
                  className="border-l border-slate-200/70 px-3 py-2.5 text-center text-slate-700"
                >
                  ETC
                </th>
                <th
                  colSpan={2}
                  className="border-l border-slate-200/70 px-3 py-2.5 text-center text-purple-700"
                >
                  Annual Pass
                </th>
                <th
                  colSpan={2}
                  className="border-l border-slate-200/70 px-3 py-2.5 text-center text-emerald-700"
                >
                  Total
                </th>
              </tr>
              <tr className="border-b border-slate-200 bg-slate-50/40 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-3.5 py-2.5 text-left">Vehicle Class</th>
                <th className="border-l border-slate-100 px-3 py-2.5 text-right">Amount</th>
                <th className="px-3 py-2.5 text-right">Count</th>
                <th className="border-l border-slate-100 px-3 py-2.5 text-right">Amount</th>
                <th className="px-3 py-2.5 text-right">Count</th>
                <th className="border-l border-slate-100 px-3 py-2.5 text-right">Amount</th>
                <th className="px-3 py-2.5 text-right">Count</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-400">
                    No vehicle class data available.
                  </td>
                </tr>
              ) : (
                rows.map((cls) => (
                  <tr key={cls.vehicleClassId} className="hover:bg-slate-50/70">
                    <td className="px-3.5 py-3 font-medium text-slate-900 whitespace-nowrap">
                      {cls.className}
                    </td>
                    <td
                      className="px-3 py-3 text-right font-semibold text-slate-800 whitespace-nowrap"
                      title={formatINRExact(cls.etcAmount)}
                    >
                      {formatINRCompact(cls.etcAmount)}
                    </td>
                    <td
                      className="px-3 py-3 text-right text-slate-500 whitespace-nowrap"
                      title={cls.etcCount.toLocaleString('en-IN')}
                    >
                      {formatCountCompact(cls.etcCount)}
                    </td>
                    <td
                      className="px-3 py-3 text-right font-semibold text-purple-700 whitespace-nowrap"
                      title={formatINRExact(cls.annualPassAmount)}
                    >
                      {formatINRCompact(cls.annualPassAmount)}
                    </td>
                    <td
                      className="px-3 py-3 text-right text-slate-500 whitespace-nowrap"
                      title={cls.annualPassCount.toLocaleString('en-IN')}
                    >
                      {formatCountCompact(cls.annualPassCount)}
                    </td>
                    <td
                      className="px-3 py-3 text-right font-semibold text-emerald-700 whitespace-nowrap"
                      title={formatINRExact(cls.totalAmount)}
                    >
                      {formatINRCompact(cls.totalAmount)}
                    </td>
                    <td
                      className="px-3 py-3 text-right text-slate-600 whitespace-nowrap"
                      title={cls.totalCount.toLocaleString('en-IN')}
                    >
                      {formatCountCompact(cls.totalCount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>

            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-slate-50/80 font-bold text-slate-900">
                <td className="px-3.5 py-3">Total</td>
                <td
                  className="px-3 py-3 text-right whitespace-nowrap"
                  title={formatINRExact(summary.etcAmount)}
                >
                  {formatINRCompact(summary.etcAmount)}
                </td>
                <td
                  className="px-3 py-3 text-right text-slate-700 whitespace-nowrap"
                  title={summary.etcCount.toLocaleString('en-IN')}
                >
                  {formatCountCompact(summary.etcCount)}
                </td>
                <td
                  className="px-3 py-3 text-right text-purple-700 whitespace-nowrap"
                  title={formatINRExact(summary.annualPassAmount)}
                >
                  {formatINRCompact(summary.annualPassAmount)}
                </td>
                <td
                  className="px-3 py-3 text-right text-slate-700 whitespace-nowrap"
                  title={summary.annualPassCount.toLocaleString('en-IN')}
                >
                  {formatCountCompact(summary.annualPassCount)}
                </td>
                <td
                  className="px-3 py-3 text-right text-emerald-700 whitespace-nowrap"
                  title={formatINRExact(summary.totalAmount)}
                >
                  {formatINRCompact(summary.totalAmount)}
                </td>
                <td
                  className="px-3 py-3 text-right text-slate-800 whitespace-nowrap"
                  title={summary.totalCount.toLocaleString('en-IN')}
                >
                  {formatCountCompact(summary.totalCount)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}

interface ClassBreakdownPanelProps {
  forwardPairLabel: string;
  reversePairLabel: string;
  dateLabel: string;
  stretchCode: string;
  forward: DirectionSummary;
  reverse: DirectionSummary | null;
  availableClasses: FilterVehicleClass[];
  selectedClassIds: number[];
}

export function ClassBreakdownPanel({
  forwardPairLabel,
  reversePairLabel,
  dateLabel,
  stretchCode,
  forward,
  reverse,
  availableClasses,
  selectedClassIds,
}: ClassBreakdownPanelProps) {
  const forwardRows = aggregateDirectionByClass(
    forward,
    availableClasses,
    selectedClassIds
  );
  const reverseRows = reverse
    ? aggregateDirectionByClass(reverse, availableClasses, selectedClassIds)
    : [];

  return (
    <div
      className={`grid grid-cols-1 gap-6 ${
        reverse ? 'xl:grid-cols-2' : ''
      }`}
    >
      <ClassBreakdownCard
        title="Forward"
        pairLabel={forwardPairLabel}
        dateLabel={dateLabel}
        stretchCode={stretchCode}
        summary={forward}
        rows={forwardRows}
      />

      {reverse && (
        <ClassBreakdownCard
          title="Reverse"
          pairLabel={reversePairLabel}
          dateLabel={dateLabel}
          stretchCode={stretchCode}
          summary={reverse}
          rows={reverseRows}
        />
      )}
    </div>
  );
}
