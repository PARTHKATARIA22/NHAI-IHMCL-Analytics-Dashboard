import { useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, EyeOff, MapPin, Route } from 'lucide-react';
import { ExcelUploadPanel } from '../components/ExcelUploadPanel.tsx';
import { TopBar } from '../components/TopBar.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import type { AssignedPlaza, AssignedStretch } from '../types/auth.ts';

interface PortalStatusResponse {
  status: string;
  verified: boolean;
  role: string;
  canViewDashboard: boolean;
  assignedStretches: AssignedStretch[];
  assignedPlazas: AssignedPlaza[];
  effectivePlazas: AssignedPlaza[];
}

export function PortalPlaceholderPage({
  onOpenDashboard,
}: {
  onOpenDashboard?: () => void;
}) {
  const { profile } = useAuth();
  const [portalStatus, setPortalStatus] = useState<PortalStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<PortalStatusResponse>('/api/portal/status')
      .then((res) => {
        if (active) setPortalStatus(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load portal status.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (!profile) return null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-slate-50 to-indigo-50/40">
      <TopBar
        subtitle={
          profile.role === 'ihmcl'
            ? 'IHMCL Data Ingestion Portal'
            : 'Toll Plaza Scoped Analytics Portal'
        }
        actions={
          profile.canViewDashboard && onOpenDashboard ? (
            <button
              type="button"
              onClick={onOpenDashboard}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Analytics Dashboard
            </button>
          ) : undefined
        }
      />

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-6">
        <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-xs">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600 mt-0.5" />
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Account Verified &amp; Authenticated
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Signed in as <span className="font-medium text-slate-800">{profile.email}</span>{' '}
                with role <code className="rounded bg-slate-100 px-1.5 py-0.5">{profile.role}</code>.
              </p>
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            {error}
          </div>
        )}

        {!profile.canViewDashboard && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
            <EyeOff className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
            <div>
              <p className="font-semibold">Dashboard Visibility Disabled</p>
              <p className="mt-0.5 text-amber-800">
                An Administrator has currently toggled off analytics dashboard visibility for your account.
              </p>
            </div>
          </div>
        )}

        {profile.role === 'ihmcl' ? (
          <ExcelUploadPanel isAdmin={false} />
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Your Admin-Assigned Access Scope
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Backend API queries strictly enforce these stretch and plaza boundaries.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-indigo-700">
                  <Route className="h-4 w-4" />
                  Assigned Stretches
                </div>
                {portalStatus?.assignedStretches.length ? (
                  <ul className="mt-3 space-y-1.5 text-sm text-slate-800">
                    {portalStatus.assignedStretches.map((s) => (
                      <li key={s.id} className="font-medium">
                        {s.stretchCode}
                        {s.stretchName && (
                          <span className="ml-1.5 text-xs font-normal text-slate-500">
                            ({s.stretchName})
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-xs text-slate-500">No full stretches assigned.</p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  <MapPin className="h-4 w-4" />
                  Effective Accessible Plazas
                </div>
                {portalStatus?.effectivePlazas.length ? (
                  <ul className="mt-3 space-y-1.5 text-sm text-slate-800">
                    {portalStatus.effectivePlazas.map((p) => (
                      <li key={p.plazaId}>
                        <span className="font-medium">
                          #{p.plazaOrder} {p.plazaName}
                        </span>{' '}
                        <span className="text-xs text-slate-500">({p.stretchCode})</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-xs text-slate-500">
                    No plazas assigned yet. Ask an Admin to assign stretches or plazas.
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
              Closed-loop pairwise analytics &amp; dashboard views will appear here in Phase 4 &amp; Phase 5.
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
