import { useState } from 'react';
import { Clock, RefreshCw, ShieldAlert } from 'lucide-react';
import { TopBar } from '../components/TopBar.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiRequest } from '../lib/api.ts';

export function PendingVerificationPage() {
  const { profile, refreshProfile } = useAuth();
  const [checking, setChecking] = useState(false);
  const [guardResult, setGuardResult] = useState<string | null>(null);

  const handleRefresh = async () => {
    setChecking(true);
    setGuardResult(null);
    try {
      await refreshProfile();
    } finally {
      setChecking(false);
    }
  };

  const testBackendBlock = async () => {
    setGuardResult(null);
    try {
      await apiRequest('/api/portal/status');
      setGuardResult('200 OK — Account is now verified.');
      await refreshProfile();
    } catch (err) {
      if (err instanceof ApiError) {
        setGuardResult(`Blocked by backend (${err.status} ${err.code || ''}): ${err.message}`);
      } else {
        setGuardResult(err instanceof Error ? err.message : 'Request blocked.');
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar subtitle="Verification Required" />

      <main className="mx-auto max-w-xl px-4 py-16">
        <div className="rounded-2xl border border-amber-200 bg-white p-8 shadow-sm text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
            <Clock className="h-7 w-7" />
          </div>

          <h2 className="mt-4 text-xl font-semibold text-slate-900">
            Account Pending Verification
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Your <span className="font-medium text-slate-800">{profile?.role}</span> account (
            <span className="font-medium text-slate-800">{profile?.email}</span>) has been
            registered, but an Administrator must approve it before you can access portal
            features.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={checking}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
              Check Approval Status
            </button>

            <button
              type="button"
              onClick={() => void testBackendBlock()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ShieldAlert className="h-4 w-4 text-amber-600" />
              Test Backend Guard
            </button>
          </div>

          {guardResult && (
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 text-left font-mono">
              {guardResult}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
