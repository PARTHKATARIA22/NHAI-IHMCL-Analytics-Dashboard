import { useEffect, useState } from 'react';
import { MapPin, Route, X } from 'lucide-react';
import type { PlazaRecord, StretchRecord, UserProfile } from '../types/auth.ts';

interface AccessAssignmentModalProps {
  user: UserProfile | null;
  stretches: StretchRecord[];
  plazas: PlazaRecord[];
  saving: boolean;
  onClose: () => void;
  onSave: (userId: string, stretchIds: number[], plazaIds: number[]) => Promise<void>;
}

export function AccessAssignmentModal({
  user,
  stretches,
  plazas,
  saving,
  onClose,
  onSave,
}: AccessAssignmentModalProps) {
  const [selectedStretchIds, setSelectedStretchIds] = useState<number[]>([]);
  const [selectedPlazaIds, setSelectedPlazaIds] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setSelectedStretchIds(user.assignedStretchIds);
      setSelectedPlazaIds(user.assignedPlazaIds);
      setError(null);
    }
  }, [user]);

  if (!user) return null;

  const toggleStretch = (stretchId: number) => {
    setSelectedStretchIds((prev) =>
      prev.includes(stretchId)
        ? prev.filter((id) => id !== stretchId)
        : [...prev, stretchId]
    );
  };

  const togglePlaza = (plazaId: number) => {
    setSelectedPlazaIds((prev) =>
      prev.includes(plazaId) ? prev.filter((id) => id !== plazaId) : [...prev, plazaId]
    );
  };

  const handleSubmit = async () => {
    setError(null);
    try {
      await onSave(user.id, selectedStretchIds, selectedPlazaIds);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save assignments.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Assign Stretch &amp; Plaza Scope
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              User: <span className="font-medium text-slate-700">{user.fullName || user.email}</span> ({user.email})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto px-6 py-5 space-y-6">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
              {error}
            </div>
          )}

          {stretches.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              No stretches or plazas exist in the database yet. Use the{' '}
              <span className="font-semibold">Stretches &amp; Plazas</span> tab to add them or seed sample locations first.
            </div>
          ) : (
            <>
              <section>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 mb-2.5">
                  <Route className="h-4 w-4 text-indigo-600" />
                  Whole Stretch Access
                </div>
                <p className="text-xs text-slate-500 mb-3">
                  Assigning a stretch grants access to every plaza belonging to that stretch.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {stretches.map((stretch) => {
                    const checked = selectedStretchIds.includes(stretch.id);
                    return (
                      <label
                        key={stretch.id}
                        className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition ${
                          checked
                            ? 'border-indigo-300 bg-indigo-50/70'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStretch(stretch.id)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
                        />
                        <div>
                          <div className="text-sm font-medium text-slate-900">
                            {stretch.stretchCode}
                          </div>
                          {stretch.stretchName && (
                            <div className="text-xs text-slate-500">{stretch.stretchName}</div>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </section>

              <section>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 mb-2.5">
                  <MapPin className="h-4 w-4 text-emerald-600" />
                  Specific Toll Plaza Access
                </div>
                <p className="text-xs text-slate-500 mb-3">
                  Restrict a user to individual toll plazas (useful when a whole stretch is not assigned).
                </p>

                <div className="space-y-4">
                  {stretches.map((stretch) => {
                    const stretchPlazas = plazas.filter((p) => p.stretchId === stretch.id);
                    if (stretchPlazas.length === 0) return null;
                    const wholeStretchAssigned = selectedStretchIds.includes(stretch.id);

                    return (
                      <div
                        key={stretch.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                            {stretch.stretchCode}
                          </span>
                          {wholeStretchAssigned && (
                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                              Covered by whole stretch
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {stretchPlazas.map((plaza) => {
                            const checked = selectedPlazaIds.includes(plaza.plazaId);
                            return (
                              <label
                                key={plaza.plazaId}
                                className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm cursor-pointer ${
                                  checked
                                    ? 'border-emerald-300 bg-emerald-50/70'
                                    : 'border-slate-200 bg-white hover:bg-slate-50'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePlaza(plaza.plazaId)}
                                  className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                                />
                                <div className="min-w-0">
                                  <div className="truncate font-medium text-slate-800">
                                    #{plaza.plazaOrder} {plaza.plazaName}
                                  </div>
                                  <div className="text-[11px] text-slate-400">
                                    ID: {plaza.plazaId}
                                  </div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-6 py-4">
          <div className="text-xs text-slate-500">
            Selected: <span className="font-medium text-slate-700">{selectedStretchIds.length}</span>{' '}
            stretch(es),{' '}
            <span className="font-medium text-slate-700">{selectedPlazaIds.length}</span> plaza(s)
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={saving}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Assignments'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
