import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AdminDashboardPage } from './pages/AdminDashboardPage.tsx';
import { AuthPage } from './pages/AuthPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { PendingVerificationPage } from './pages/PendingVerificationPage.tsx';
import { PlazaTariffsPage } from './pages/PlazaTariffsPage.tsx';
import { PortalPlaceholderPage } from './pages/PortalPlaceholderPage.tsx';

function AppRouter() {
  const { configured, session, profile, loading, authError, signOut, refreshProfile } = useAuth();
  const [adminView, setAdminView] = useState<'admin' | 'dashboard' | 'tariffs'>('dashboard');
  const [ihmclView, setIhmclView] = useState<'upload' | 'dashboard'>('upload');

  useEffect(() => {
    if (profile?.role === 'admin') {
      setAdminView('dashboard');
    } else if (profile?.role === 'ihmcl') {
      setIhmclView('upload');
    }
  }, [profile?.id, profile?.role]);

  if (!configured) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="max-w-lg rounded-2xl border border-amber-200 bg-white p-8 shadow-sm">
          <div className="flex items-center gap-3 text-amber-700">
            <AlertTriangle className="h-6 w-6" />
            <h1 className="text-lg font-semibold text-slate-900">
              Supabase Client Configuration Required
            </h1>
          </div>
          <p className="mt-3 text-sm text-slate-600">
            Create <code>client/.env</code> from <code>client/.env.example</code> and set{' '}
            <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then restart
            the Vite dev server.
          </p>
        </div>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          {session ? 'Loading your profile…' : 'Loading session…'}
        </div>
      </main>
    );
  }

  if (!session) {
    return <AuthPage />;
  }

  if (authError || !profile) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-rose-200 bg-white p-6 shadow-sm space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Profile Unavailable</h2>
          <p className="text-sm text-rose-700">
            {authError || 'Could not load your user profile from the server.'}
          </p>
          <button
            type="button"
            onClick={() => void refreshProfile()}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer mr-2"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={() => void signOut()}
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
          >
            Back to Sign In
          </button>
        </div>
      </main>
    );
  }

  if (!profile.isVerified) {
    return <PendingVerificationPage />;
  }

  if (profile.role === 'admin') {
    if (adminView === 'tariffs') {
      return (
        <PlazaTariffsPage
          onOpenDashboard={() => setAdminView('dashboard')}
          onOpenAdmin={() => setAdminView('admin')}
        />
      );
    }
    return adminView === 'dashboard' ? (
      <DashboardPage
        onOpenAdmin={() => setAdminView('admin')}
        onOpenTariffs={() => setAdminView('tariffs')}
      />
    ) : (
      <AdminDashboardPage
        onOpenDashboard={() => setAdminView('dashboard')}
        onOpenTariffs={() => setAdminView('tariffs')}
      />
    );
  }

  if (profile.role === 'ihmcl') {
    return ihmclView === 'dashboard' && profile.canViewDashboard ? (
      <DashboardPage onOpenUpload={() => setIhmclView('upload')} />
    ) : (
      <PortalPlaceholderPage onOpenDashboard={() => setIhmclView('dashboard')} />
    );
  }

  if (!profile.canViewDashboard) {
    return <PortalPlaceholderPage />;
  }

  return <DashboardPage />;
}

export function App() {
  return (
    <AuthProvider>
      <AppRouter />
    </AuthProvider>
  );
}

export default App;
