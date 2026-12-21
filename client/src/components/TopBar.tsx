import type { ReactNode } from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { UserRole } from '../types/auth.ts';

const ROLE_LABELS: Record<UserRole, { label: string; badgeClass: string }> = {
  admin: {
    label: 'Administrator',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  },
  ihmcl: {
    label: 'IHMCL Personnel',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
  },
  toll_plaza: {
    label: 'Toll Plaza User',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
};

export function TopBar({
  subtitle,
  actions,
}: {
  subtitle?: string;
  actions?: ReactNode;
}) {
  const { profile, signOut } = useAuth();
  const roleInfo = profile ? ROLE_LABELS[profile.role] : null;

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold text-slate-900 sm:text-lg">
                IHMCL Closed Tolling Portal
              </h1>
              {roleInfo && (
                <span
                  className={`hidden sm:inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${roleInfo.badgeClass}`}
                >
                  {roleInfo.label}
                </span>
              )}
            </div>
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
        </div>

        {profile && (
          <div className="flex items-center gap-3">
            {actions}
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium text-slate-800">
                {profile.fullName || profile.email}
              </p>
              <p className="text-xs text-slate-500">{profile.email}</p>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
