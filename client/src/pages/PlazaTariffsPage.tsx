import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BarChart3,
  Building2,
  Calendar,
  ChevronDown,
  ChevronRight,
  Database,
  Loader2,
  RefreshCw,
  Search,
  Settings,
} from 'lucide-react';
import { TopBar } from '../components/TopBar.tsx';
import { ApiError, apiRequest } from '../lib/api.ts';
import type {
  PlazaTariffOption,
  PlazaTariffSearchResponse,
  PlazaTariffSearchResult,
  PlazaTariffStatusResponse,
  TariffMatchType,
} from '../types/plazaTariff.ts';

type DateFilterMode = 'pinpoint' | 'range' | 'all';

interface PlazaTariffsPageProps {
  onOpenDashboard: () => void;
  onOpenAdmin: () => void;
}

const MATCH_BADGE: Record<TariffMatchType, { label: string; className: string }> = {
  EXACT: {
    label: 'Exact Match',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  CARRIED_FORWARD: {
    label: 'Previous Effective Snapshot',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  UPDATE_IN_RANGE: {
    label: 'Updated in Range',
    className: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  RECORD: {
    label: 'Snapshot',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

function formatDisplayDate(iso: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatRate(value: number): string {
  return value.toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  });
}

export function PlazaTariffsPage({
  onOpenDashboard,
  onOpenAdmin,
}: PlazaTariffsPageProps) {
  const [mongoStatus, setMongoStatus] = useState<PlazaTariffStatusResponse | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(true);

  const [queryText, setQueryText] = useState('');
  const [dateMode, setDateMode] = useState<DateFilterMode>('pinpoint');
  const [pinpointDate, setPinpointDate] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [plazaOptions, setPlazaOptions] = useState<PlazaTariffOption[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [results, setResults] = useState<PlazaTariffSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Track expanded accordion rows by `${netcCode}|${plazaName}|${snapshot.date}|${idx}`
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());

  const runSearch = useCallback(
    async (
      qVal: string,
      mode: DateFilterMode,
      pinVal: string,
      fromVal: string,
      toVal: string
    ) => {
      setLoading(true);
      setError(null);
      setHasSearched(true);
      setExpandedKeys(new Set());

      const params = new URLSearchParams();
      if (qVal.trim()) params.set('q', qVal.trim());

      if (mode === 'pinpoint' && pinVal) {
        params.set('fromDate', pinVal);
        params.set('toDate', pinVal);
      } else if (mode === 'range') {
        if (fromVal) params.set('fromDate', fromVal);
        if (toVal) params.set('toDate', toVal);
      }

      try {
        const res = await apiRequest<PlazaTariffSearchResponse>(
          `/api/admin/plaza-tariffs?${params.toString()}`
        );
        setResults(res.results);
      } catch (err) {
        setResults([]);
        if (err instanceof ApiError && err.code === 'MONGODB_NOT_CONFIGURED') {
          setError(null);
        } else {
          setError(err instanceof Error ? err.message : 'Unable to fetch tariff history.');
        }
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const checkStatusAndLoadOptions = useCallback(async () => {
    setCheckingStatus(true);
    setError(null);
    try {
      const statusRes = await apiRequest<PlazaTariffStatusResponse>(
        '/api/admin/plaza-tariffs/status'
      );
      setMongoStatus(statusRes);

      if (statusRes.configured && statusRes.connected) {
        const optRes = await apiRequest<{ status: string; plazas: PlazaTariffOption[] }>(
          '/api/admin/plaza-tariffs/plazas'
        );
        setPlazaOptions(optRes.plazas);
      } else {
        setPlazaOptions([]);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setMongoStatus({
          status: 'error',
          configured: err.code !== 'MONGODB_NOT_CONFIGURED',
          connected: false,
          collectionName: 'plaza_tariffs',
          message: err.message,
        });
      } else {
        setError(err instanceof Error ? err.message : 'Unable to check MongoDB status.');
      }
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    void checkStatusAndLoadOptions();
  }, [checkStatusAndLoadOptions]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setShowSuggestions(false);
    void runSearch(queryText, dateMode, pinpointDate, fromDate, toDate);
  };

  const handleReset = () => {
    setQueryText('');
    setDateMode('pinpoint');
    setPinpointDate('');
    setFromDate('');
    setToDate('');
    setResults([]);
    setHasSearched(false);
    setExpandedKeys(new Set());
    setError(null);
  };

  const toggleRow = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const setPlazaExpandedAll = (plaza: PlazaTariffSearchResult, expand: boolean) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      plaza.snapshots.forEach((snap, idx) => {
        const key = `${plaza.netcCode}|${plaza.plazaName}|${snap.date}|${idx}`;
        if (expand) next.add(key);
        else next.delete(key);
      });
      return next;
    });
  };

  const filteredSuggestions = plazaOptions.filter((opt) => {
    const q = queryText.trim().toLowerCase();
    if (!q) return true;
    return (
      opt.netcCode.toLowerCase().includes(q) ||
      opt.plazaName.toLowerCase().includes(q)
    );
  });

  const isConnected = Boolean(mongoStatus?.configured && mongoStatus?.connected);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-slate-50 to-indigo-50/50">
      <TopBar
        subtitle="Admin Only • Concessionaire & Historical Tariff Lookup (MongoDB Atlas)"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenDashboard}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Analytics
            </button>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5" />
              Admin Panel
            </button>
          </div>
        }
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
        {/* MongoDB Atlas Status Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/90 px-5 py-3.5 shadow-xs">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                isConnected
                  ? 'bg-emerald-50 text-emerald-600'
                  : 'bg-amber-50 text-amber-600'
              }`}
            >
              <Database className="h-4.5 w-4.5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {checkingStatus
                  ? 'Checking MongoDB Atlas connection…'
                  : isConnected
                    ? `Connected to ${mongoStatus?.dbName || 'MongoDB'} · ${mongoStatus?.collectionName}`
                    : mongoStatus?.configured
                      ? 'MongoDB Atlas Connection Issue'
                      : 'MongoDB Atlas Setup Pending'}
              </p>
              <p className="text-xs text-slate-500">
                {checkingStatus
                  ? 'Please wait'
                  : isConnected
                    ? `${mongoStatus?.documentCount ?? 0} toll plaza document(s) indexed`
                    : mongoStatus?.message ||
                      'Add MONGODB_URI to server/.env when your Atlas collection is ready.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void checkStatusAndLoadOptions()}
            disabled={checkingStatus}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingStatus ? 'animate-spin' : ''}`} />
            Recheck Connection
          </button>
        </div>

        {/* Setup Guide Card when MongoDB is not configured yet */}
        {!checkingStatus && !mongoStatus?.configured && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 text-sm text-amber-950 space-y-2">
            <p className="font-semibold">
              Ready to plug in your friend&apos;s MongoDB Atlas collection
            </p>
            <p className="text-xs text-amber-900">
              Once your friend shares the Atlas connection details, add these variables to{' '}
              <code className="rounded bg-white/80 px-1.5 py-0.5">server/.env</code> and
              restart the backend server:
            </p>
            <pre className="overflow-x-auto rounded-xl bg-slate-900 px-4 py-3 text-xs text-slate-100">
{`MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/
MONGODB_DB_NAME=<database_name>
MONGODB_COLLECTION_NAME=<collection_name>`}
            </pre>
            <p className="text-xs text-amber-900">
              Supported document shape: <code>netc_code</code>, <code>plaza_name</code>, and{' '}
              <code>updates[]</code> (each with <code>date</code>,{' '}
              <code>concessionaire_name</code>, and 3 rate arrays in fixed vehicle order:{' '}
              Single Journey, Return Journey, Monthly Pass — plus optional 4th array for district
              commercial vehicles).
            </p>
          </div>
        )}

        {/* Search & Date Filter Card */}
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-200 bg-white/95 p-5 shadow-xs space-y-5"
        >
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Search NETC / Plaza Name */}
            <div className="relative lg:col-span-5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                NETC Code or Toll Plaza Name
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={queryText}
                  onChange={(e) => {
                    setQueryText(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                  placeholder="e.g. 536123 or Sangariya Toll Plaza"
                  className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
                />
              </div>

              {showSuggestions && filteredSuggestions.length > 0 && (
                <div className="absolute z-20 mt-1.5 max-h-60 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                  {filteredSuggestions.slice(0, 12).map((opt) => (
                    <button
                      key={`${opt.netcCode}-${opt.plazaName}`}
                      type="button"
                      onMouseDown={() => {
                        setQueryText(opt.netcCode !== 'N/A' ? opt.netcCode : opt.plazaName);
                        setShowSuggestions(false);
                      }}
                      className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs hover:bg-indigo-50 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-900">{opt.plazaName}</span>
                        <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                          {opt.netcCode}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11px] text-slate-400">
                        {opt.totalUpdates} updates
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Date Filter Mode */}
            <div className="lg:col-span-3">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                Date Lookup Mode
              </label>
              <div className="grid grid-cols-3 rounded-xl border border-slate-200 bg-slate-100 p-1">
                {(
                  [
                    { key: 'pinpoint', label: 'Single' },
                    { key: 'range', label: 'Range' },
                    { key: 'all', label: 'All' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setDateMode(tab.key)}
                    className={`rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                      dateMode === tab.key
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Date Input(s) */}
            <div className="lg:col-span-4">
              {dateMode === 'pinpoint' && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                    As of Date
                  </label>
                  <div className="relative">
                    <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="date"
                      value={pinpointDate}
                      onChange={(e) => setPinpointDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              )}

              {dateMode === 'range' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                      From
                    </label>
                    <input
                      type="date"
                      value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                      To
                    </label>
                    <input
                      type="date"
                      value={toDate}
                      onChange={(e) => setToDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              )}

              {dateMode === 'all' && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                    Date Filter
                  </label>
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-500">
                    Showing all recorded snapshots
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-slate-500">
              {dateMode === 'pinpoint'
                ? 'Returns the exact snapshot on the selected date, or the most recent earlier snapshot.'
                : dateMode === 'range'
                  ? 'Includes the snapshot in effect on the start date plus every update through the end date.'
                  : 'Displays the complete historical revision list newest first.'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Reset
              </button>
              <button
                type="submit"
                disabled={loading || !isConnected}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Searching...
                  </>
                ) : (
                  <>
                    <Search className="h-3.5 w-3.5" />
                    Search Snapshots
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {/* Results */}
        {loading ? (
          <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
            Fetching snapshots from MongoDB Atlas...
          </div>
        ) : hasSearched && results.length === 0 && !error ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <p className="text-sm font-semibold text-slate-800">
              No matching toll plazas found
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Try a different NETC code or partial toll plaza name.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {results.map((plaza) => {
              const allExpanded =
                plaza.snapshots.length > 0 &&
                plaza.snapshots.every((snap, idx) =>
                  expandedKeys.has(`${plaza.netcCode}|${plaza.plazaName}|${snap.date}|${idx}`)
                );

              return (
                <section
                  key={`${plaza.netcCode}-${plaza.plazaName}`}
                  className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden"
                >
                  {/* Plaza Card Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-5 py-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-slate-900">
                          {plaza.plazaName}
                        </h2>
                        <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-700">
                          NETC: {plaza.netcCode}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {plaza.snapshots.length} snapshot(s) matched &bull; {plaza.totalUpdates}{' '}
                        total revision(s) recorded
                        {plaza.earliestDate && plaza.latestDate && (
                          <>
                            {' '}
                            &bull; Available: {formatDisplayDate(plaza.earliestDate)} –{' '}
                            {formatDisplayDate(plaza.latestDate)}
                          </>
                        )}
                      </p>
                    </div>

                    {plaza.snapshots.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setPlazaExpandedAll(plaza, !allExpanded)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {allExpanded ? 'Collapse All' : 'Expand All'}
                      </button>
                    )}
                  </div>

                  {/* Accordion Snapshot Rows */}
                  {plaza.snapshots.length === 0 ? (
                    <div className="px-5 py-8 text-center text-xs text-slate-500">
                      No snapshot exists on or before the selected date.
                      {plaza.earliestDate && (
                        <>
                          {' '}
                          Earliest recorded update is{' '}
                          <span className="font-semibold text-slate-700">
                            {formatDisplayDate(plaza.earliestDate)}
                          </span>
                          .
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {plaza.snapshots.map((snap, idx) => {
                        const rowKey = `${plaza.netcCode}|${plaza.plazaName}|${snap.date}|${idx}`;
                        const isOpen = expandedKeys.has(rowKey);
                        const badge = MATCH_BADGE[snap.matchType];
                        const carRow = snap.rows[0];

                        return (
                          <div key={rowKey}>
                            {/* Unexpanded Summary Row */}
                            <button
                              type="button"
                              onClick={() => toggleRow(rowKey)}
                              className={`flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left transition cursor-pointer ${
                                isOpen ? 'bg-indigo-50/40' : 'hover:bg-slate-50/80'
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-3 min-w-0">
                                {isOpen ? (
                                  <ChevronDown className="h-4 w-4 shrink-0 text-indigo-600" />
                                ) : (
                                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                                )}

                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-semibold text-slate-900">
                                      {formatDisplayDate(snap.date)}
                                    </span>
                                    <span
                                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                                    >
                                      {badge.label}
                                    </span>
                                  </div>
                                  <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                                    <Building2 className="h-3.5 w-3.5 text-slate-400" />
                                    <span className="font-medium text-slate-800">
                                      {snap.concessionaireName}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {carRow && (
                                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                                    Car Single: <strong>₹{formatRate(carRow.singleJourney)}</strong>
                                  </span>
                                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                                    Return: <strong>₹{formatRate(carRow.returnJourney)}</strong>
                                  </span>
                                  <span className="rounded-lg bg-purple-50 px-2.5 py-1 text-purple-800">
                                    Monthly: <strong>₹{formatRate(carRow.monthlyPass)}</strong>
                                  </span>
                                </div>
                              )}
                            </button>

                            {/* Expanded Tariff Table (Matching Screenshot Exactly) */}
                            {isOpen && (
                              <div className="border-t border-slate-100 bg-slate-50/50 px-5 py-5 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                                  <div>
                                    <span className="font-semibold text-slate-900">
                                      Concessionaire:
                                    </span>{' '}
                                    {snap.concessionaireName}
                                  </div>
                                  <div>
                                    <span className="font-semibold text-slate-900">
                                      Effective Snapshot Date:
                                    </span>{' '}
                                    {formatDisplayDate(snap.date)}
                                  </div>
                                </div>

                                <div className="overflow-x-auto rounded-xl border border-slate-300 bg-white shadow-2xs">
                                  <table className="min-w-full border-collapse text-sm">
                                    <thead>
                                      <tr className="bg-slate-200/80 text-slate-900">
                                        <th className="border border-slate-300 px-4 py-3 text-center font-bold">
                                          Type of vehicle
                                        </th>
                                        <th className="border border-slate-300 px-4 py-3 text-center font-bold">
                                          Single Journey
                                        </th>
                                        <th className="border border-slate-300 px-4 py-3 text-center font-bold">
                                          Return Journey
                                        </th>
                                        <th className="border border-slate-300 px-4 py-3 text-center font-bold">
                                          Monthly Pass
                                        </th>
                                        <th className="border border-slate-300 px-4 py-3 text-center font-bold">
                                          Commercial Vehicle Registered within the district of
                                          plaza
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {snap.rows.map((row, rowIdx) => (
                                        <tr
                                          key={row.vehicleClass}
                                          className={
                                            rowIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/90'
                                          }
                                        >
                                          <td className="border border-slate-200 px-4 py-2.5 text-center font-bold text-slate-900 whitespace-nowrap">
                                            {row.vehicleClass}
                                          </td>
                                          <td className="border border-slate-200 px-4 py-2.5 text-center text-slate-800">
                                            {formatRate(row.singleJourney)}
                                          </td>
                                          <td className="border border-slate-200 px-4 py-2.5 text-center text-slate-800">
                                            {formatRate(row.returnJourney)}
                                          </td>
                                          <td className="border border-slate-200 px-4 py-2.5 text-center text-slate-800">
                                            {formatRate(row.monthlyPass)}
                                          </td>
                                          <td className="border border-slate-200 px-4 py-2.5 text-center text-slate-800">
                                            {formatRate(row.commercialDistrict)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>

                                {!snap.hasDistrictCommercialData && (
                                  <p className="text-[11px] text-slate-500">
                                    Note: This snapshot contains 3 tariff arrays (Single, Return,
                                    Monthly); district commercial vehicle rates default to 0 until a
                                    4th array is provided.
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
