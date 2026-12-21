import { Fragment, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { DirectionSummary } from '../types/analytics.ts';
import {
  formatCountCompact,
  formatINRCompact,
  formatINRExact,
} from '../utils/formatters.ts';

interface PathSummaryPanelProps {
  title: string;
  pairLabel: string;
  dateLabel: string;
  stretchCode: string;
  summary: DirectionSummary;
}

export function PathSummaryPanel({
  title,
  pairLabel,
  dateLabel,
  stretchCode,
  summary,
}: PathSummaryPanelProps) {
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());

  const toggleRow = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  return (
    <section className="rounded-3xl border border-white/80 bg-white/85 backdrop-blur-md shadow-sm p-5 sm:p-6 space-y-5">
      {/* Direction Mini Summary Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 border-l-4 border-l-slate-800 bg-white px-5 py-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {title}
          </div>
          <div
            className="mt-1.5 text-2xl font-bold text-slate-900"
            title={formatINRExact(summary.totalAmount)}
          >
            {formatINRCompact(summary.totalAmount)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 border-l-4 border-l-slate-800 bg-white px-5 py-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            ETC
          </div>
          <div
            className="mt-1.5 text-2xl font-bold text-slate-900"
            title={formatINRExact(summary.etcAmount)}
          >
            {formatINRCompact(summary.etcAmount)}
          </div>
          <div
            className="mt-0.5 text-xs text-slate-500"
            title={`${summary.etcCount.toLocaleString('en-IN')} txns`}
          >
            {formatCountCompact(summary.etcCount)} txns
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 border-l-4 border-l-purple-600 bg-white px-5 py-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Annual Pass
          </div>
          <div
            className="mt-1.5 text-2xl font-bold text-purple-700"
            title={formatINRExact(summary.annualPassAmount)}
          >
            {formatINRCompact(summary.annualPassAmount)}
          </div>
          <div
            className="mt-0.5 text-xs text-slate-500"
            title={`${summary.annualPassCount.toLocaleString('en-IN')} txns`}
          >
            {formatCountCompact(summary.annualPassCount)} txns
          </div>
        </div>
      </div>

      {/* Pair Info Banner */}
      <div className="rounded-2xl border border-slate-200/80 border-l-4 border-l-slate-800 bg-slate-100/80 px-4 py-3 text-xs text-slate-600 space-y-1">
        <p className="text-sm text-slate-700">
          <span className="font-semibold text-slate-900">Pair:</span> {pairLabel}
          <span className="mx-2 text-slate-400">&bull;</span>
          <span className="font-semibold text-slate-900">Date:</span> {dateLabel}
          <span className="mx-2 text-slate-400">&bull;</span>
          <span className="font-semibold text-slate-900">Stretch:</span> {stretchCode}
        </p>
        <p>
          Below Transaction counts represent individual pair-wise transactions, not
          aggregate transaction counts
        </p>
        <p className="text-slate-500">Click any row to see vehicle class breakdown</p>
      </div>

      {/* Pairwise Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th colSpan={2} className="px-4 py-2.5 text-left" />
              <th
                colSpan={2}
                className="border-l border-slate-200/70 px-4 py-2.5 text-center text-slate-700"
              >
                ETC
              </th>
              <th
                colSpan={2}
                className="border-l border-slate-200/70 px-4 py-2.5 text-center text-purple-700"
              >
                Annual Pass
              </th>
              <th
                colSpan={2}
                className="border-l border-slate-200/70 px-4 py-2.5 text-center text-emerald-700"
              >
                Total
              </th>
            </tr>
            <tr className="border-b border-slate-200 bg-slate-50/40 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th className="px-4 py-2.5 text-left">From</th>
              <th className="px-4 py-2.5 text-left">To</th>
              <th className="border-l border-slate-100 px-4 py-2.5 text-right">Amount</th>
              <th className="px-4 py-2.5 text-right">Count</th>
              <th className="border-l border-slate-100 px-4 py-2.5 text-right">Amount</th>
              <th className="px-4 py-2.5 text-right">Count</th>
              <th className="border-l border-slate-100 px-4 py-2.5 text-right">Amount</th>
              <th className="px-4 py-2.5 text-right">Count</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {summary.segments.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">
                  No transactions match the selected filters in this direction.
                </td>
              </tr>
            ) : (
              summary.segments.map((seg) => {
                const rowKey = `${seg.entryPlazaId}->${seg.exitPlazaId}`;
                const isExpanded = expandedKeys.has(rowKey);

                return (
                  <Fragment key={rowKey}>
                    <tr
                      onClick={() => toggleRow(rowKey)}
                      className={`cursor-pointer transition ${
                        isExpanded ? 'bg-slate-100/80' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="px-4 py-3.5 font-medium text-slate-900 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4 text-slate-500" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-slate-400" />
                          )}
                          {seg.entryPlazaName}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                        {seg.exitPlazaName}
                      </td>
                      <td
                        className="px-4 py-3.5 text-right font-semibold text-slate-800 whitespace-nowrap"
                        title={formatINRExact(seg.etcAmount)}
                      >
                        {formatINRCompact(seg.etcAmount)}
                      </td>
                      <td
                        className="px-4 py-3.5 text-right text-slate-500 whitespace-nowrap"
                        title={seg.etcCount.toLocaleString('en-IN')}
                      >
                        {formatCountCompact(seg.etcCount)}
                      </td>
                      <td
                        className="px-4 py-3.5 text-right font-semibold text-purple-700 whitespace-nowrap"
                        title={formatINRExact(seg.annualPassAmount)}
                      >
                        {formatINRCompact(seg.annualPassAmount)}
                      </td>
                      <td
                        className="px-4 py-3.5 text-right text-slate-500 whitespace-nowrap"
                        title={seg.annualPassCount.toLocaleString('en-IN')}
                      >
                        {formatCountCompact(seg.annualPassCount)}
                      </td>
                      <td
                        className="px-4 py-3.5 text-right font-semibold text-emerald-700 whitespace-nowrap"
                        title={formatINRExact(seg.totalAmount)}
                      >
                        {formatINRCompact(seg.totalAmount)}
                      </td>
                      <td
                        className="px-4 py-3.5 text-right text-slate-600 whitespace-nowrap"
                        title={seg.totalCount.toLocaleString('en-IN')}
                      >
                        {formatCountCompact(seg.totalCount)}
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-slate-50/70">
                        <td colSpan={8} className="px-6 py-4">
                          <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-700">
                            <span className="h-2 w-2 rounded-full bg-slate-800" />
                            {seg.entryPlazaName} &rarr; {seg.exitPlazaName} &middot; Class-Wise Breakdown
                          </div>

                          <div className="max-w-4xl overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
                            <table className="min-w-full text-xs">
                              <thead>
                                <tr className="border-b border-slate-100 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                                  <th className="px-4 py-2.5 text-left">Vehicle Class</th>
                                  <th className="px-4 py-2.5 text-right">ETC Amount</th>
                                  <th className="px-4 py-2.5 text-right">ETC Count</th>
                                  <th className="px-4 py-2.5 text-right">AP Amount</th>
                                  <th className="px-4 py-2.5 text-right">AP Count</th>
                                  <th className="px-4 py-2.5 text-right">Total Amt</th>
                                  <th className="px-4 py-2.5 text-right">Total Cnt</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {seg.classBreakdown.map((cls) => (
                                  <tr key={cls.vehicleClassId} className="hover:bg-slate-50/60">
                                    <td className="px-4 py-2 font-medium text-slate-800">
                                      {cls.className}
                                    </td>
                                    <td
                                      className="px-4 py-2 text-right font-semibold text-slate-800"
                                      title={formatINRExact(cls.etcAmount)}
                                    >
                                      {formatINRCompact(cls.etcAmount)}
                                    </td>
                                    <td className="px-4 py-2 text-right text-slate-500">
                                      {cls.etcCount.toLocaleString('en-IN')}
                                    </td>
                                    <td
                                      className="px-4 py-2 text-right font-semibold text-purple-700"
                                      title={formatINRExact(cls.annualPassAmount)}
                                    >
                                      {formatINRCompact(cls.annualPassAmount)}
                                    </td>
                                    <td className="px-4 py-2 text-right text-slate-500">
                                      {cls.annualPassCount.toLocaleString('en-IN')}
                                    </td>
                                    <td
                                      className="px-4 py-2 text-right font-semibold text-emerald-700"
                                      title={formatINRExact(cls.totalAmount)}
                                    >
                                      {formatINRCompact(cls.totalAmount)}
                                    </td>
                                    <td className="px-4 py-2 text-right text-slate-600">
                                      {cls.totalCount.toLocaleString('en-IN')}
                                    </td>
                                  </tr>
                                ))}
                                <tr className="bg-slate-50/80 font-semibold text-slate-900">
                                  <td className="px-4 py-2">Total</td>
                                  <td className="px-4 py-2 text-right">
                                    {formatINRCompact(seg.etcAmount)}
                                  </td>
                                  <td className="px-4 py-2 text-right">
                                    {seg.etcCount.toLocaleString('en-IN')}
                                  </td>
                                  <td className="px-4 py-2 text-right text-purple-700">
                                    {formatINRCompact(seg.annualPassAmount)}
                                  </td>
                                  <td className="px-4 py-2 text-right">
                                    {seg.annualPassCount.toLocaleString('en-IN')}
                                  </td>
                                  <td className="px-4 py-2 text-right text-emerald-700">
                                    {formatINRCompact(seg.totalAmount)}
                                  </td>
                                  <td className="px-4 py-2 text-right">
                                    {seg.totalCount.toLocaleString('en-IN')}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>

          {summary.segments.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-slate-50/80 font-bold text-slate-900">
                <td colSpan={2} className="px-4 py-3.5">
                  Total
                </td>
                <td
                  className="px-4 py-3.5 text-right whitespace-nowrap"
                  title={formatINRExact(summary.etcAmount)}
                >
                  {formatINRCompact(summary.etcAmount)}
                </td>
                <td
                  className="px-4 py-3.5 text-right text-slate-700 whitespace-nowrap"
                  title={summary.etcCount.toLocaleString('en-IN')}
                >
                  {formatCountCompact(summary.etcCount)}
                </td>
                <td
                  className="px-4 py-3.5 text-right text-purple-700 whitespace-nowrap"
                  title={formatINRExact(summary.annualPassAmount)}
                >
                  {formatINRCompact(summary.annualPassAmount)}
                </td>
                <td
                  className="px-4 py-3.5 text-right text-slate-700 whitespace-nowrap"
                  title={summary.annualPassCount.toLocaleString('en-IN')}
                >
                  {formatCountCompact(summary.annualPassCount)}
                </td>
                <td
                  className="px-4 py-3.5 text-right text-emerald-700 whitespace-nowrap"
                  title={formatINRExact(summary.totalAmount)}
                >
                  {formatINRCompact(summary.totalAmount)}
                </td>
                <td
                  className="px-4 py-3.5 text-right text-slate-800 whitespace-nowrap"
                  title={summary.totalCount.toLocaleString('en-IN')}
                >
                  {formatCountCompact(summary.totalCount)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
}
