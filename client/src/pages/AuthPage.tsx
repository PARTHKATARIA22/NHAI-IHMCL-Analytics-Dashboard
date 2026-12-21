import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import type { UserRole } from '../types/auth.ts';

export function AuthPage() {
  const { signIn, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('toll_plaza');
  const [adminBootstrapCode, setAdminBootstrapCode] = useState('');

  const [hasAdmin, setHasAdmin] = useState<boolean | null>(null);
  const [requiresBootstrapCode, setRequiresBootstrapCode] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ hasAdmin: boolean; requiresBootstrapCode: boolean }>(
      '/api/auth/bootstrap-status'
    )
      .then((res) => {
        if (!active) return;
        setHasAdmin(res.hasAdmin);
        setRequiresBootstrapCode(res.requiresBootstrapCode);
      })
      .catch(() => {
        if (active) setHasAdmin(null);
      });
    return () => {
      active = false;
    };
  }, [mode]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await signIn(email, password);
      } else {
        const result = await register({
          email,
          password,
          fullName,
          role,
          adminBootstrapCode: adminBootstrapCode.trim() || undefined,
        });
        setSuccessMessage(result.message);
        setMode('login');
        setPassword('');
        setAdminBootstrapCode('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-100 via-slate-50 to-indigo-100/70 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur shadow-lg overflow-hidden">
        <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                IHMCL Closed Tolling Portal
              </h1>
              <p className="text-xs text-slate-500">
                Role-Based Access &amp; Toll Collection Analytics
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 rounded-xl bg-slate-200/70 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`rounded-lg py-1.5 text-sm font-medium transition cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
                setSuccessMessage(null);
              }}
              className={`rounded-lg py-1.5 text-sm font-medium transition cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Register
            </button>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          {successMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
              <span>{successMessage}</span>
            </div>
          )}

          {mode === 'register' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Rajesh Kumar"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@ihmcl.com"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
            />
          </div>

          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Account Role
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
                >
                  <option value="toll_plaza">Toll Plaza User (Scoped Analytics)</option>
                  <option value="ihmcl">IHMCL Personnel (Data Uploader)</option>
                  {(hasAdmin === false || requiresBootstrapCode) && (
                    <option value="admin">
                      Administrator {hasAdmin === false ? '(Initial Setup)' : ''}
                    </option>
                  )}
                </select>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {role === 'admin'
                    ? hasAdmin === false
                      ? 'No admin exists yet — the first Administrator is automatically verified.'
                      : 'Requires Admin Bootstrap Secret.'
                    : 'IHMCL and Toll Plaza accounts require Admin verification before portal access.'}
                </p>
              </div>

              {role === 'admin' && hasAdmin && requiresBootstrapCode && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Admin Bootstrap Secret
                  </label>
                  <input
                    type="password"
                    required
                    value={adminBootstrapCode}
                    onChange={(e) => setAdminBootstrapCode(e.target.value)}
                    placeholder="Enter ADMIN_BOOTSTRAP_SECRET"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
                  />
                </div>
              )}
            </>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {mode === 'login' ? (
              <>
                <Lock className="h-4 w-4" />
                {submitting ? 'Signing in...' : 'Sign In'}
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" />
                {submitting ? 'Creating account...' : 'Create Account'}
              </>
            )}
          </button>
        </form>
      </div>
    </main>
  );
}
