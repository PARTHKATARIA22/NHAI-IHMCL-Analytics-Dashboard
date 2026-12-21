import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Download,
  Loader2,
  LogOut,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  UploadCloud,
} from 'lucide-react';
import { ClassBreakdownPanel } from '../components/ClassBreakdownPanel.tsx';
import { FilterDrawer } from '../components/FilterDrawer.tsx';
import { ForwardReverseChartsPanel } from '../components/ForwardReverseChartsPanel.tsx';
import { PathSummaryPanel } from '../components/PathSummaryPanel.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import type {
  ActiveAnalyticsFilters,
  AnalyticsFiltersResponse,
  AnalyticsSummaryResponse,
} from '../types/analytics.ts';
import { exportAnalyticsToExcel } from '../utils/exportExcel.ts';
import {
  formatCountCompact,
  formatINRCompact,
  formatINRExact,
  formatMonthRangeLabel,
} from '../utils/formatters.ts';

type DashboardTab = 'path' | 'class' | 'charts';

interface DashboardPageProps {
  onOpenAdmin?: () => void;
  onOpenUpload?: () => void;
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="h-14 w-80 rounded-2xl bg-slate-200/80" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="h-24 w-48 rounded-2xl bg-slate-200/80" />
          <div className="h-24 w-48 rounded-2xl bg-indigo-200/60" />
          <div className="h-24 w-48 rounded-2xl bg-emerald-200/60" />
        </div>
      </div>
      <div className="h-10 w-80 rounded-2xl bg-white/70" />
      <div className="h-80 rounded-3xl bg-white/80 p-6 space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="h-20 rounded-2xl bg-slate-100" />
          <div className="h-20 rounded-2xl bg-slate-100" />
          <div className="h-20 rounded-2xl bg-slate-100" />
        </div>
        <div className="h-14 rounded-2xl bg-slate-100" />
        <div className="h-32 rounded-2xl bg-slate-100" />
      </div>
    </div>
  );
}

export function DashboardPage({ onOpenAdmin, onOpenUpload }: DashboardPageProps) {
  const { profile, signOut } = useAuth();
  const [filterMeta, setFilterMeta] = useState<AnalyticsFiltersResponse | null>(null);
  const [activeFilters, setActiveFilters] = useState<ActiveAnalyticsFilters | null>(null);
  const [summary, setSummary] = useState<AnalyticsSummaryResponse | null>(null);
  const [activeTab, setActiveTab] = useState<DashboardTab>('path');

  const [loadingFilters, setLoadingFilters] = useState(true);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const loadFilters = useCallback(async () => {
    setLoadingFilters(true);
    setError(null);
    try {
      const meta = await apiRequest<AnalyticsFiltersResponse>('/api/analytics/filters');
      setFilterMeta(meta);

      if (meta.stretches.length > 0 && meta.selectedStretchId) {
        const plazas = meta.plazas
          .filter((p) => p.stretchId === meta.selectedStretchId)
          .sort((a, b) => a.plazaOrder - b.plazaOrder);

        if (plazas.length >= 2) {
          const entryPlaza = plazas[0];
          const exitPlaza = plazas[Math.min(3, plazas.length - 1)];
          setActiveFilters({
            stretchId: meta.selectedStretchId,
            entryPlazaId: entryPlaza.plazaId,
            exitPlazaId:
              exitPlaza.plazaId === entryPlaza.plazaId
                ? plazas[1].plazaId
                : exitPlaza.plazaId,
            direction: 'BOTH',
            months: meta.months.map((m) => m.value),
            vehicleClassIds: meta.vehicleClasses.map((vc) => vc.id),
            paymentMode: 'ALL',
          });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard filters.');
    } finally {
      setLoadingFilters(false);
    }
  }, []);

  useEffect(() => {
    void loadFilters();
  }, [loadFilters]);

  useEffect(() => {
    if (!activeFilters) return;
    let cancelled = false;
    setLoadingSummary(true);
    setError(null);

    const params = new URLSearchParams({
      stretchId: String(activeFilters.stretchId),
      entryPlazaId: String(activeFilters.entryPlazaId),
      exitPlazaId: String(activeFilters.exitPlazaId),
      direction: activeFilters.direction,
      paymentMode: activeFilters.paymentMode,
    });

    if (activeFilters.months.length > 0) {
      params.set('months', activeFilters.months.join(','));
    }
    if (activeFilters.vehicleClassIds.length > 0) {
      params.set('vehicleClassIds', activeFilters.vehicleClassIds.join(','));
    }

    apiRequest<AnalyticsSummaryResponse>(`/api/analytics/summary?${params.toString()}`)
      .then((data) => {
        if (!cancelled) setSummary(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load analytics summary.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSummary(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeFilters, reloadTick]);

  const dateRangeLabel = useMemo(() => {
    if (!filterMeta || !activeFilters) return '—';
    return formatMonthRangeLabel(activeFilters.months, filterMeta.months);
  }, [filterMeta, activeFilters]);

  const classFilterLabel = useMemo(() => {
    if (!filterMeta || !activeFilters) return 'All classes';
    if (
      activeFilters.vehicleClassIds.length === 0 ||
      activeFilters.vehicleClassIds.length === filterMeta.vehicleClasses.length
    ) {
      return 'All classes';
    }
    if (activeFilters.vehicleClassIds.length === 1) {
      const found = filterMeta.vehicleClasses.find(
        (vc) => vc.id === activeFilters.vehicleClassIds[0]
      );
      return found?.className ?? '1 class';
    }
    return `${activeFilters.vehicleClassIds.length} classes`;
  }, [filterMeta, activeFilters]);

  const paymentLabel = useMemo(() => {
    if (!activeFilters) return 'All (ETC + Annual Pass)';
    if (activeFilters.paymentMode === 'ETC') return 'ETC Only';
    if (activeFilters.paymentMode === 'ANNUAL_PASS') return 'Annual Pass Only';
    return 'All (ETC + Annual Pass)';
  }, [activeFilters]);

  const selectedStretch = useMemo(
    () => filterMeta?.stretches.find((s) => s.id === activeFilters?.stretchId),
    [filterMeta, activeFilters]
  );

  const selectedEntryPlaza = useMemo(
    () => filterMeta?.plazas.find((p) => p.plazaId === activeFilters?.entryPlazaId),
    [filterMeta, activeFilters]
  );

  const selectedExitPlaza = useMemo(
    () => filterMeta?.plazas.find((p) => p.plazaId === activeFilters?.exitPlazaId),
    [filterMeta, activeFilters]
  );

  const routeBadgeText =
    selectedEntryPlaza && selectedExitPlaza
      ? `${selectedEntryPlaza.plazaName} – ${selectedEntryPlaza.plazaOrder} → ${selectedExitPlaza.plazaName} – ${selectedExitPlaza.plazaOrder}`
      : 'Select route';

  const handleExportExcel = () => {
    if (!summary || !activeFilters || !filterMeta) return;
    exportAnalyticsToExcel(
      summary,
      activeFilters,
      dateRangeLabel,
      filterMeta.vehicleClasses
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-blue-50/40 to-indigo-100/50 text-slate-900">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            {/* IHMCL Highway Emblem */}
            <div className="flex h-9 w-11 items-center justify-center rounded-xl border border-slate-200 bg-gradient-to-b from-sky-50 to-emerald-50 shadow-2xs">
              <svg viewBox="0 0 40 28" className="h-6 w-8" fill="none">
                <path
                  d="M6 22C6 12 12 6 20 6C28 6 34 12 34 22"
                  stroke="#0f766e"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <path d="M13 22L18 11H22L27 22H13Z" fill="#1e3a8a" />
                <path d="M20 12V22" stroke="#f8fafc" strokeWidth="1.5" strokeDasharray="2 2" />
              </svg>
            </div>
            <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
              Closed Tolling Collection Dashboard
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {profile?.role === 'admin' && onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5" />
                Admin Panel
              </button>
            )}
            {profile?.role === 'ihmcl' && onOpenUpload && (
              <button
                type="button"
                onClick={onOpenUpload}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <UploadCloud className="h-3.5 w-3.5" />
                Excel Upload
              </button>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>

        {/* Showing Filter Pill Strip */}
        <div className="border-t border-slate-100 bg-slate-50/70">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-slate-500 mr-1">Showing:</span>
              <span className="rounded-full border border-slate-200/90 bg-slate-200/60 px-3 py-1 font-semibold text-slate-800">
                {selectedStretch?.stretchCode ?? '—'}
              </span>
              <span className="rounded-full border border-slate-200/90 bg-slate-200/60 px-3 py-1 font-medium text-slate-800">
                {routeBadgeText}
              </span>
              <span className="rounded-full border border-slate-200/90 bg-slate-200/60 px-3 py-1 font-medium text-slate-700">
                {dateRangeLabel}
              </span>
              <span className="rounded-full border border-slate-200/90 bg-slate-200/60 px-3 py-1 font-medium text-slate-700">
                {classFilterLabel}
              </span>
              <span className="rounded-full border border-purple-200/90 bg-purple-100/70 px-3 py-1 font-medium text-purple-800">
                {paymentLabel}
              </span>
            </div>

            <button
              type="button"
              disabled={!activeFilters}
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Edit filters
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
        {loadingFilters ? (
          <DashboardSkeleton />
        ) : !filterMeta || filterMeta.stretches.length === 0 || !activeFilters ? (
          <div className="rounded-3xl border border-amber-200 bg-white/90 p-8 text-center shadow-xs">
            <AlertCircle className="mx-auto h-8 w-8 text-amber-500" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">
              No Analytics Data Available
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {profile?.role === 'toll_plaza'
                ? 'No stretches or plazas have been assigned to your account yet, or no Excel data has been ingested.'
                : 'Upload an Excel summary file in the Excel Upload section to populate stretches, plazas, and toll transactions.'}
            </p>
            <button
              type="button"
              onClick={() => void loadFilters()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        ) : (
          <>
            {error && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setReloadTick((t) => t + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry
                </button>
              </div>
            )}

            {loadingSummary && !summary ? (
              <DashboardSkeleton />
            ) : (
              <>
                {/* Hero Route Pill + Top 3 KPI Cards */}
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="inline-flex items-center rounded-2xl border border-white/80 bg-slate-200/65 backdrop-blur-md px-5 py-3.5 shadow-xs">
                    <span className="text-lg font-bold tracking-tight text-slate-800 sm:text-2xl">
                      {routeBadgeText}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {/* ETC Collection */}
                    <div className="min-w-[190px] rounded-2xl border border-white/80 bg-slate-200/65 backdrop-blur-md px-5 py-4 shadow-xs">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        ETC Collection
                      </div>
                      <div
                        className="mt-1 text-2xl font-bold text-slate-900"
                        title={summary ? formatINRExact(summary.kpis.etcAmount) : undefined}
                      >
                        {formatINRCompact(summary?.kpis.etcAmount ?? 0)}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-600">
                        {formatCountCompact(summary?.kpis.etcCount ?? 0)} transactions
                      </div>
                    </div>

                    {/* Annual Pass Collection */}
                    <div className="min-w-[190px] rounded-2xl border border-white/80 bg-indigo-200/50 backdrop-blur-md px-5 py-4 shadow-xs">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Annual Pass Collection
                      </div>
                      <div
                        className="mt-1 text-2xl font-bold text-slate-900"
                        title={
                          summary ? formatINRExact(summary.kpis.annualPassAmount) : undefined
                        }
                      >
                        {formatINRCompact(summary?.kpis.annualPassAmount ?? 0)}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-600">
                        {formatCountCompact(summary?.kpis.annualPassCount ?? 0)} transactions
                      </div>
                    </div>

                    {/* Grand Total */}
                    <div className="min-w-[190px] rounded-2xl border border-white/80 bg-emerald-200/50 backdrop-blur-md px-5 py-4 shadow-xs">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                        Grand Total
                      </div>
                      <div
                        className="mt-1 text-2xl font-bold text-emerald-800"
                        title={
                          summary ? formatINRExact(summary.kpis.grandTotalAmount) : undefined
                        }
                      >
                        {formatINRCompact(summary?.kpis.grandTotalAmount ?? 0)}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-600">
                        {formatCountCompact(summary?.kpis.grandTotalCount ?? 0)} transactions
                      </div>
                    </div>
                  </div>
                </div>

                {/* Dashboard Tabs + Export Excel Button */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="inline-flex rounded-2xl border border-white/80 bg-white/80 backdrop-blur p-1.5 shadow-2xs">
                      {(
                        [
                          { id: 'path', label: 'Path Summary' },
                          { id: 'class', label: 'Class Breakdown' },
                          { id: 'charts', label: 'Forward vs Reverse' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveTab(tab.id)}
                          className={`rounded-xl px-4 py-1.5 text-xs font-semibold transition cursor-pointer ${
                            activeTab === tab.id
                              ? 'bg-slate-300/75 text-slate-900 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {loadingSummary && (
                      <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                        Updating...
                      </div>
                    )}
                  </div>

                  {activeTab !== 'charts' && (
                    <button
                      type="button"
                      disabled={!summary}
                      onClick={handleExportExcel}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-700/80 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export Excel
                    </button>
                  )}
                </div>

                {/* Tab Views */}
                {summary && activeTab === 'path' && (
                  <div className="space-y-6">
                    <PathSummaryPanel
                      title="PAIR 1 (FORWARD) – TOTAL"
                      pairLabel={`${summary.meta.entryPlaza.plazaName} – ${summary.meta.entryPlaza.plazaOrder} to ${summary.meta.exitPlaza.plazaName} – ${summary.meta.exitPlaza.plazaOrder}`}
                      dateLabel={dateRangeLabel}
                      stretchCode={summary.meta.stretch.stretchCode}
                      summary={summary.forward}
                    />

                    {summary.reverse && (
                      <PathSummaryPanel
                        title="PAIR 2 (REVERSE) – TOTAL"
                        pairLabel={`${summary.meta.exitPlaza.plazaName} – ${summary.meta.exitPlaza.plazaOrder} to ${summary.meta.entryPlaza.plazaName} – ${summary.meta.entryPlaza.plazaOrder}`}
                        dateLabel={dateRangeLabel}
                        stretchCode={summary.meta.stretch.stretchCode}
                        summary={summary.reverse}
                      />
                    )}
                  </div>
                )}

                {summary && activeTab === 'class' && (
                  <ClassBreakdownPanel
                    forwardPairLabel={`${summary.meta.entryPlaza.plazaName} – ${summary.meta.entryPlaza.plazaOrder} to ${summary.meta.exitPlaza.plazaName} – ${summary.meta.exitPlaza.plazaOrder}`}
                    reversePairLabel={`${summary.meta.exitPlaza.plazaName} – ${summary.meta.exitPlaza.plazaOrder} to ${summary.meta.entryPlaza.plazaName} – ${summary.meta.entryPlaza.plazaOrder}`}
                    dateLabel={dateRangeLabel}
                    stretchCode={summary.meta.stretch.stretchCode}
                    forward={summary.forward}
                    reverse={summary.reverse}
                    availableClasses={filterMeta.vehicleClasses}
                    selectedClassIds={activeFilters.vehicleClassIds}
                  />
                )}

                {summary && activeTab === 'charts' && (
                  <ForwardReverseChartsPanel
                    forward={summary.forward}
                    reverse={summary.reverse}
                    isForwardIncreasing={
                      summary.meta.entryPlaza.plazaOrder <
                      summary.meta.exitPlaza.plazaOrder
                    }
                    availableClasses={filterMeta.vehicleClasses}
                    selectedClassIds={activeFilters.vehicleClassIds}
                  />
                )}
              </>
            )}
          </>
        )}
      </main>

      <footer className="py-6 text-center text-xs text-slate-500">
        Toll Analytics &bull; Enterprise Dashboard
      </footer>

      {filterMeta && activeFilters && (
        <FilterDrawer
          open={drawerOpen}
          stretches={filterMeta.stretches}
          allPlazas={filterMeta.plazas}
          months={filterMeta.months}
          vehicleClasses={filterMeta.vehicleClasses}
          currentFilters={activeFilters}
          onClose={() => setDrawerOpen(false)}
          onApply={(next) => setActiveFilters(next)}
        />
      )}
    </div>
  );
}
