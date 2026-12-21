import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DirectionSummary, FilterVehicleClass } from '../types/analytics.ts';
import {
  buildClassComparisonSeries,
  buildSegmentComparisonSeries,
  type ComparisonChartPoint,
} from '../utils/analyticsTransform.ts';
import { formatINRCompact, formatINRExact } from '../utils/formatters.ts';

interface ChartSectionProps {
  title: string;
  data: ComparisonChartPoint[];
  hasReverse: boolean;
  chartIdPrefix: string;
}

const SERIES_META = [
  {
    key: 'forwardEtc' as const,
    label: 'Forward – ETC',
    color: '#1e293b',
    dashed: false,
  },
  {
    key: 'reverseEtc' as const,
    label: 'Reverse – ETC',
    color: '#7b93ab',
    dashed: false,
  },
  {
    key: 'forwardAp' as const,
    label: 'Forward – Annual Pass',
    color: '#6d5596',
    dashed: true,
  },
  {
    key: 'reverseAp' as const,
    label: 'Reverse – Annual Pass',
    color: '#b2a6c9',
    dashed: true,
  },
];

function getScaleConfig(data: ComparisonChartPoint[]) {
  let maxVal = 0;
  for (const pt of data) {
    maxVal = Math.max(
      maxVal,
      pt.forwardEtc,
      pt.reverseEtc,
      pt.forwardAp,
      pt.reverseAp
    );
  }
  if (maxVal >= 5_000_000) {
    return { divisor: 1e7, unitLabel: 'Amount (₹ Crore)' };
  }
  if (maxVal >= 50_000) {
    return { divisor: 1e5, unitLabel: 'Amount (₹ Lakh)' };
  }
  return { divisor: 1, unitLabel: 'Amount (₹)' };
}

function CustomTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{
    name?: string;
    color?: string;
    payload?: ComparisonChartPoint & {
      scaledForwardEtc: number;
      scaledReverseEtc: number;
      scaledForwardAp: number;
      scaledReverseAp: number;
    };
    dataKey?: string;
  }>;
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const raw = payload[0]?.payload;
  if (!raw) return null;

  const rawByScaledKey: Record<string, number> = {
    scaledForwardEtc: raw.forwardEtc,
    scaledReverseEtc: raw.reverseEtc,
    scaledForwardAp: raw.forwardAp,
    scaledReverseAp: raw.reverseAp,
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white/95 backdrop-blur px-3.5 py-2.5 shadow-lg text-xs">
      <p className="font-semibold text-slate-900 mb-1.5">{label}</p>
      <div className="space-y-1">
        {payload.map((entry) => {
          const amount = rawByScaledKey[String(entry.dataKey ?? '')] ?? 0;
          return (
            <div
              key={String(entry.dataKey)}
              className="flex items-center justify-between gap-4"
            >
              <span className="flex items-center gap-1.5 text-slate-600">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: entry.color }}
                />
                {entry.name}
              </span>
              <span
                className="font-semibold text-slate-900"
                title={formatINRExact(amount)}
              >
                {formatINRCompact(amount)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ComparisonAreaCard({
  title,
  data,
  hasReverse,
  chartIdPrefix,
}: ChartSectionProps) {
  const { divisor, unitLabel } = getScaleConfig(data);

  const scaledData = data.map((d) => ({
    ...d,
    scaledForwardEtc: Number((d.forwardEtc / divisor).toFixed(4)),
    scaledReverseEtc: Number((d.reverseEtc / divisor).toFixed(4)),
    scaledForwardAp: Number((d.forwardAp / divisor).toFixed(4)),
    scaledReverseAp: Number((d.reverseAp / divisor).toFixed(4)),
  }));

  const visibleSeries = hasReverse
    ? SERIES_META
    : SERIES_META.filter((s) => s.key === 'forwardEtc' || s.key === 'forwardAp');

  const scaledKeyMap: Record<(typeof SERIES_META)[number]['key'], string> = {
    forwardEtc: 'scaledForwardEtc',
    reverseEtc: 'scaledReverseEtc',
    forwardAp: 'scaledForwardAp',
    reverseAp: 'scaledReverseAp',
  };

  return (
    <section className="rounded-3xl border border-white/80 bg-white/85 backdrop-blur-md shadow-sm p-5 sm:p-6 space-y-4">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-slate-800" />
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 px-1">
        {visibleSeries.map((s) => (
          <div key={s.key} className="flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: s.color }}
            />
            <span>{s.label}</span>
          </div>
        ))}
      </div>

      {scaledData.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-400">
          No chart data available for the selected filters.
        </div>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={scaledData}
              margin={{ top: 10, right: 24, left: 8, bottom: 10 }}
            >
              <defs>
                {visibleSeries.map((s) => (
                  <linearGradient
                    key={s.key}
                    id={`${chartIdPrefix}-${s.key}`}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="5%" stopColor={s.color} stopOpacity={0.22} />
                    <stop offset="95%" stopColor={s.color} stopOpacity={0.02} />
                  </linearGradient>
                ))}
              </defs>

              <CartesianGrid
                stroke="#e2e8f0"
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
                interval={0}
                angle={scaledData.length > 6 ? -18 : 0}
                textAnchor={scaledData.length > 6 ? 'end' : 'middle'}
                height={scaledData.length > 6 ? 54 : 32}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
                width={52}
                label={{
                  value: unitLabel,
                  angle: -90,
                  position: 'insideLeft',
                  style: { textAnchor: 'middle', fontSize: 11, fill: '#64748b' },
                }}
              />
              <Tooltip content={<CustomTooltip />} />

              {visibleSeries.map((s) => (
                <Area
                  key={s.key}
                  type="monotone"
                  dataKey={scaledKeyMap[s.key]}
                  name={s.label}
                  stroke={s.color}
                  strokeWidth={2}
                  strokeDasharray={s.dashed ? '4 4' : undefined}
                  fill={`url(#${chartIdPrefix}-${s.key})`}
                  dot={{
                    r: 3.5,
                    fill: s.color,
                    stroke: '#ffffff',
                    strokeWidth: 1.5,
                  }}
                  activeDot={{ r: 5 }}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

interface ForwardReverseChartsPanelProps {
  forward: DirectionSummary;
  reverse: DirectionSummary | null;
  isForwardIncreasing: boolean;
  availableClasses: FilterVehicleClass[];
  selectedClassIds: number[];
}

export function ForwardReverseChartsPanel({
  forward,
  reverse,
  isForwardIncreasing,
  availableClasses,
  selectedClassIds,
}: ForwardReverseChartsPanelProps) {
  const segmentData = buildSegmentComparisonSeries(
    forward,
    reverse,
    isForwardIncreasing
  );
  const classData = buildClassComparisonSeries(
    forward,
    reverse,
    availableClasses,
    selectedClassIds
  );

  return (
    <div className="space-y-6">
      <ComparisonAreaCard
        title="Segment amount — Forward vs Reverse"
        data={segmentData}
        hasReverse={Boolean(reverse)}
        chartIdPrefix="seg-chart"
      />
      <ComparisonAreaCard
        title="Vehicle class amount — Forward vs Reverse"
        data={classData}
        hasReverse={Boolean(reverse)}
        chartIdPrefix="cls-chart"
      />
    </div>
  );
}
