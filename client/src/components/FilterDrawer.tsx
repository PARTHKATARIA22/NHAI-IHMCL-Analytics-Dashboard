import { useEffect, useMemo, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import type {
  ActiveAnalyticsFilters,
  DirectionMode,
  FilterMonth,
  FilterPlaza,
  FilterStretch,
  FilterVehicleClass,
  PaymentMode,
} from '../types/analytics.ts';

interface FilterDrawerProps {
  open: boolean;
  stretches: FilterStretch[];
  allPlazas: FilterPlaza[];
  months: FilterMonth[];
  vehicleClasses: FilterVehicleClass[];
  currentFilters: ActiveAnalyticsFilters;
  onClose: () => void;
  onApply: (next: ActiveAnalyticsFilters) => void;
}

export function FilterDrawer({
  open,
  stretches,
  allPlazas,
  months,
  vehicleClasses,
  currentFilters,
  onClose,
  onApply,
}: FilterDrawerProps) {
  const [draft, setDraft] = useState<ActiveAnalyticsFilters>(currentFilters);

  useEffect(() => {
    if (open) {
      setDraft(currentFilters);
    }
  }, [open, currentFilters]);

  const stretchPlazas = useMemo(
    () =>
      allPlazas
        .filter((p) => p.stretchId === draft.stretchId)
        .sort((a, b) => a.plazaOrder - b.plazaOrder),
    [allPlazas, draft.stretchId]
  );

  if (!open) return null;

  const handleStretchChange = (newStretchId: number) => {
    const plazasInStretch = allPlazas
      .filter((p) => p.stretchId === newStretchId)
      .sort((a, b) => a.plazaOrder - b.plazaOrder);

    const first = plazasInStretch[0]?.plazaId ?? 0;
    const fourthOrLast =
      plazasInStretch[Math.min(3, Math.max(0, plazasInStretch.length - 1))]?.plazaId ?? first;

    setDraft((prev) => ({
      ...prev,
      stretchId: newStretchId,
      entryPlazaId: first,
      exitPlazaId: fourthOrLast === first && plazasInStretch.length > 1 ? plazasInStretch[1].plazaId : fourthOrLast,
    }));
  };

  const toggleMonth = (val: string) => {
    setDraft((prev) => {
      const exists = prev.months.includes(val);
      if (exists) {
        if (prev.months.length <= 1) return prev; // keep at least 1 month
        return { ...prev, months: prev.months.filter((m) => m !== val) };
      }
      return { ...prev, months: [...prev.months, val].sort() };
    });
  };

  const toggleClass = (id: number) => {
    setDraft((prev) => {
      const exists = prev.vehicleClassIds.includes(id);
      if (exists) {
        if (prev.vehicleClassIds.length <= 1) return prev;
        return { ...prev, vehicleClassIds: prev.vehicleClassIds.filter((c) => c !== id) };
      }
      return { ...prev, vehicleClassIds: [...prev.vehicleClassIds, id] };
    });
  };

  const canApply =
    draft.stretchId > 0 &&
    draft.entryPlazaId > 0 &&
    draft.exitPlazaId > 0 &&
    draft.entryPlazaId !== draft.exitPlazaId;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl border-l border-slate-200">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-slate-700" />
            <h2 className="text-base font-semibold text-slate-900">Dashboard Filters</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* 1. Stretch */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
              Stretch
            </label>
            <select
              value={draft.stretchId}
              onChange={(e) => handleStretchChange(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-indigo-500"
            >
              {stretches.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.stretchCode}
                  {s.stretchName ? ` — ${s.stretchName}` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Entry & Exit Plazas */}
          <div className="grid grid-cols-1 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                Entry Plaza (Origin)
              </label>
              <select
                value={draft.entryPlazaId}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, entryPlazaId: Number(e.target.value) }))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500"
              >
                {stretchPlazas.map((p) => (
                  <option key={p.plazaId} value={p.plazaId}>
                    {p.plazaOrder}. {p.plazaName} ({p.plazaId})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                Exit Plaza (Destination)
              </label>
              <select
                value={draft.exitPlazaId}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, exitPlazaId: Number(e.target.value) }))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500"
              >
                {stretchPlazas.map((p) => (
                  <option key={p.plazaId} value={p.plazaId}>
                    {p.plazaOrder}. {p.plazaName} ({p.plazaId})
                  </option>
                ))}
              </select>
              {draft.entryPlazaId === draft.exitPlazaId && (
                <p className="mt-1 text-xs text-rose-600">
                  Entry Plaza and Exit Plaza must be different.
                </p>
              )}
            </div>
          </div>

          {/* 3. Direction Toggle */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
              Direction
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: 'BOTH', label: 'Forward + Reverse' },
                  { value: 'FORWARD', label: 'Forward Only' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, direction: opt.value as DirectionMode }))
                  }
                  className={`rounded-xl border px-3 py-2 text-xs font-medium transition cursor-pointer ${
                    draft.direction === opt.value
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 4. Months Duration */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Months Duration
              </label>
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({ ...prev, months: months.map((m) => m.value) }))
                }
                className="text-xs font-medium text-indigo-600 hover:underline cursor-pointer"
              >
                Select all
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {months.map((m) => {
                const selected = draft.months.includes(m.value);
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => toggleMonth(m.value)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                      selected
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Vehicle Classes */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Vehicle Classes
              </label>
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    vehicleClassIds: vehicleClasses.map((vc) => vc.id),
                  }))
                }
                className="text-xs font-medium text-indigo-600 hover:underline cursor-pointer"
              >
                All classes
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {vehicleClasses.map((vc) => {
                const selected = draft.vehicleClassIds.includes(vc.id);
                return (
                  <label
                    key={vc.id}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer ${
                      selected
                        ? 'border-indigo-300 bg-indigo-50/70 text-indigo-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggleClass(vc.id)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                    />
                    <span className="truncate">{vc.className}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* 6. Payment Mode */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
              Payment Mode
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { value: 'ALL', label: 'All Modes' },
                  { value: 'ETC', label: 'ETC Only' },
                  { value: 'ANNUAL_PASS', label: 'Annual Pass' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, paymentMode: opt.value as PaymentMode }))
                  }
                  className={`rounded-xl border px-2.5 py-2 text-xs font-medium transition cursor-pointer ${
                    draft.paymentMode === opt.value
                      ? 'border-purple-400 bg-purple-50 text-purple-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canApply}
            onClick={() => {
              onApply(draft);
              onClose();
            }}
            className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            Apply Filters
          </button>
        </div>
      </div>
    </div>
  );
}
