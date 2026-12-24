import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BarChart3,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  MapPin,
  Plus,
  RefreshCw,
  Route,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { AccessAssignmentModal } from '../components/AccessAssignmentModal.tsx';
import { ExcelUploadPanel } from '../components/ExcelUploadPanel.tsx';
import { TopBar } from '../components/TopBar.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import type { PlazaRecord, StretchRecord, UserProfile } from '../types/auth.ts';

type UserFilterTab = 'pending' | 'all' | 'toll_plaza' | 'ihmcl';

export function AdminDashboardPage({
  onOpenDashboard,
  onOpenTariffs,
}: {
  onOpenDashboard?: () => void;
  onOpenTariffs?: () => void;
}) {
  const { profile: currentAdmin } = useAuth();
  const [activeSection, setActiveSection] = useState<'users' | 'locations' | 'upload'>('users');
  const [userFilter, setUserFilter] = useState<UserFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [stretches, setStretches] = useState<StretchRecord[]>([]);
  const [plazas, setPlazas] = useState<PlazaRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  const [assigningUser, setAssigningUser] = useState<UserProfile | null>(null);
  const [savingAccess, setSavingAccess] = useState(false);

  // Add stretch form state
  const [newStretchCode, setNewStretchCode] = useState('');
  const [newStretchName, setNewStretchName] = useState('');

  // Add plaza form state
  const [newPlazaId, setNewPlazaId] = useState('');
  const [newPlazaStretchId, setNewPlazaStretchId] = useState('');
  const [newPlazaOrder, setNewPlazaOrder] = useState('');
  const [newPlazaName, setNewPlazaName] = useState('');
  const [savingLocation, setSavingLocation] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setBannerError(null);
    try {
      const [usersRes, locRes] = await Promise.all([
        apiRequest<{ status: string; users: UserProfile[] }>('/api/admin/users'),
        apiRequest<{ status: string; stretches: StretchRecord[]; plazas: PlazaRecord[] }>(
          '/api/admin/locations'
        ),
      ]);
      setUsers(usersRes.users);
      setStretches(locRes.stretches);
      setPlazas(locRes.plazas);
      if (locRes.stretches.length > 0) {
        setNewPlazaStretchId((prev) => prev || String(locRes.stretches[0].id));
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to load admin data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const pendingCount = useMemo(
    () => users.filter((u) => !u.isVerified).length,
    [users]
  );

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (userFilter === 'pending' && u.isVerified) return false;
      if (userFilter === 'toll_plaza' && u.role !== 'toll_plaza') return false;
      if (userFilter === 'ihmcl' && u.role !== 'ihmcl') return false;

      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        (u.fullName ?? '').toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [users, userFilter, searchQuery]);

  const handleToggleVerify = async (user: UserProfile, isVerified: boolean) => {
    setActionBusyId(user.id);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const res = await apiRequest<{ user: UserProfile }>(
        `/api/admin/users/${user.id}/verify`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isVerified }),
        }
      );
      setUsers((prev) => prev.map((u) => (u.id === user.id ? res.user : u)));
      setBannerSuccess(
        `${user.fullName || user.email} ${isVerified ? 'approved' : 'suspended'}.`
      );
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Verification update failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleToggleDashboard = async (user: UserProfile) => {
    setActionBusyId(user.id);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const res = await apiRequest<{ user: UserProfile }>(
        `/api/admin/users/${user.id}/permissions`,
        {
          method: 'PATCH',
          body: JSON.stringify({ canViewDashboard: !user.canViewDashboard }),
        }
      );
      setUsers((prev) => prev.map((u) => (u.id === user.id ? res.user : u)));
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Permission update failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDeleteUser = async (user: UserProfile) => {
    const confirmed = window.confirm(
      `Reject and delete ${user.fullName || user.email} (${user.email})? This cannot be undone.`
    );
    if (!confirmed) return;

    setActionBusyId(user.id);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      await apiRequest(`/api/admin/users/${user.id}`, { method: 'DELETE' });
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      setBannerSuccess(`Removed account ${user.email}.`);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to delete user.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSaveAccess = async (
    userId: string,
    stretchIds: number[],
    plazaIds: number[]
  ) => {
    setSavingAccess(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>(
        `/api/admin/users/${userId}/access`,
        {
          method: 'PUT',
          body: JSON.stringify({ stretchIds, plazaIds }),
        }
      );
      setUsers((prev) => prev.map((u) => (u.id === userId ? res.user : u)));
      setBannerSuccess(`Updated stretch/plaza scope for ${res.user.email}.`);
    } finally {
      setSavingAccess(false);
    }
  };

  const handleAddStretch = async (e: FormEvent) => {
    e.preventDefault();
    setSavingLocation(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      await apiRequest('/api/admin/stretches', {
        method: 'POST',
        body: JSON.stringify({
          stretchCode: newStretchCode,
          stretchName: newStretchName,
        }),
      });
      setNewStretchCode('');
      setNewStretchName('');
      setBannerSuccess('Stretch saved.');
      await fetchData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to add stretch.');
    } finally {
      setSavingLocation(false);
    }
  };

  const handleAddPlaza = async (e: FormEvent) => {
    e.preventDefault();
    setSavingLocation(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      await apiRequest('/api/admin/plazas', {
        method: 'POST',
        body: JSON.stringify({
          plazaId: Number(newPlazaId),
          stretchId: Number(newPlazaStretchId),
          plazaOrder: Number(newPlazaOrder),
          plazaName: newPlazaName,
        }),
      });
      setNewPlazaId('');
      setNewPlazaOrder('');
      setNewPlazaName('');
      setBannerSuccess('Plaza saved.');
      await fetchData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to add plaza.');
    } finally {
      setSavingLocation(false);
    }
  };

  const handleSeedSampleLocations = async () => {
    setSavingLocation(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      await apiRequest('/api/admin/locations/seed-sample', { method: 'POST' });
      setBannerSuccess('Sample stretches (AJE-1, AJE-2) and plazas seeded.');
      await fetchData();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to seed locations.');
    } finally {
      setSavingLocation(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-slate-50 to-indigo-50/40">
      <TopBar
        subtitle="Admin Control Center • User Verification & Scope Assignment"
        actions={
          <div className="flex items-center gap-2">
            {onOpenTariffs && (
              <button
                type="button"
                onClick={onOpenTariffs}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-800 hover:bg-indigo-100 cursor-pointer"
              >
                <Building2 className="h-3.5 w-3.5" />
                Plaza Tariffs
              </button>
            )}
            {onOpenDashboard && (
              <button
                type="button"
                onClick={onOpenDashboard}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Analytics Dashboard
              </button>
            )}
          </div>
        }
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
        {/* Top KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white/90 p-5 shadow-xs">
            <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-slate-500">
              <span>Total Users</span>
              <Users className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">{users.length}</p>
            <p className="mt-1 text-xs text-slate-500">Registered accounts</p>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5 shadow-xs">
            <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-amber-700">
              <span>Pending Approval</span>
              <UserCheck className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-900">{pendingCount}</p>
            <p className="mt-1 text-xs text-amber-700">Awaiting verification</p>
          </div>

          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5 shadow-xs">
            <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-indigo-700">
              <span>Stretches</span>
              <Route className="h-4 w-4 text-indigo-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-indigo-950">{stretches.length}</p>
            <p className="mt-1 text-xs text-indigo-700">Available for assignment</p>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-xs">
            <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-emerald-700">
              <span>Toll Plazas</span>
              <MapPin className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-emerald-950">{plazas.length}</p>
            <p className="mt-1 text-xs text-emerald-700">Configured plazas</p>
          </div>
        </div>

        {/* Navigation Pill + Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setActiveSection('users')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-sm font-medium transition cursor-pointer ${
                activeSection === 'users'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="h-4 w-4" />
              Users &amp; Access
              {pendingCount > 0 && (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                  {pendingCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('locations')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-sm font-medium transition cursor-pointer ${
                activeSection === 'locations'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MapPin className="h-4 w-4" />
              Stretches &amp; Plazas
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('upload')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-sm font-medium transition cursor-pointer ${
                activeSection === 'upload'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" />
              Excel Upload
            </button>
          </div>

          <button
            type="button"
            onClick={() => void fetchData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {bannerError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {bannerError}
          </div>
        )}
        {bannerSuccess && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {bannerSuccess}
          </div>
        )}

        {activeSection === 'upload' ? (
          <ExcelUploadPanel
            isAdmin={true}
            onIngestionComplete={() => {
              void fetchData();
            }}
          />
        ) : activeSection === 'users' ? (
          <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: 'all', label: 'All Users' },
                    { key: 'pending', label: `Pending (${pendingCount})` },
                    { key: 'toll_plaza', label: 'Toll Plaza' },
                    { key: 'ihmcl', label: 'IHMCL' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setUserFilter(tab.key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                      userFilter === tab.key
                        ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name or email..."
                className="w-full sm:w-64 rounded-xl border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3">User</th>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Dashboard</th>
                    <th className="px-5 py-3">Assigned Scope</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
                        Loading users...
                      </td>
                    </tr>
                  ) : filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
                        No matching user accounts found.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((user) => {
                      const isSelf = user.id === currentAdmin?.id;
                      const busy = actionBusyId === user.id;

                      return (
                        <tr key={user.id} className="hover:bg-slate-50/60">
                          <td className="px-5 py-3.5">
                            <div className="font-medium text-slate-900">
                              {user.fullName || '—'}{' '}
                              {isSelf && (
                                <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500">{user.email}</div>
                          </td>

                          <td className="px-5 py-3.5">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                user.role === 'admin'
                                  ? 'bg-indigo-50 text-indigo-700'
                                  : user.role === 'ihmcl'
                                    ? 'bg-sky-50 text-sky-700'
                                    : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {user.role}
                            </span>
                          </td>

                          <td className="px-5 py-3.5">
                            {user.isVerified ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                Verified
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                Pending
                              </span>
                            )}
                          </td>

                          <td className="px-5 py-3.5">
                            {user.role === 'admin' ? (
                              <span className="text-xs text-slate-400">Always enabled</span>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggleDashboard(user)}
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                                  user.canViewDashboard
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                    : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                              >
                                {user.canViewDashboard ? (
                                  <>
                                    <Eye className="h-3.5 w-3.5" /> Visible
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="h-3.5 w-3.5" /> Hidden
                                  </>
                                )}
                              </button>
                            )}
                          </td>

                          <td className="px-5 py-3.5">
                            {user.role !== 'toll_plaza' ? (
                              <span className="text-xs text-slate-400">
                                {user.role === 'admin' ? 'All stretches & plazas' : 'Upload & logs'}
                              </span>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {user.assignedStretches.map((s) => (
                                  <span
                                    key={`s-${s.id}`}
                                    className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700"
                                  >
                                    {s.stretchCode}
                                  </span>
                                ))}
                                {user.assignedPlazas.map((p) => (
                                  <span
                                    key={`p-${p.plazaId}`}
                                    className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700"
                                  >
                                    {p.plazaName}
                                  </span>
                                ))}
                                {user.assignedStretches.length === 0 &&
                                  user.assignedPlazas.length === 0 && (
                                    <span className="text-xs text-amber-600">
                                      No scope assigned
                                    </span>
                                  )}
                              </div>
                            )}
                          </td>

                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {user.role === 'toll_plaza' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setAssigningUser(user)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  <SlidersHorizontal className="h-3.5 w-3.5" />
                                  Assign Scope
                                </button>
                              )}

                              {!isSelf && (
                                <>
                                  {user.isVerified ? (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleToggleVerify(user, false)}
                                      className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
                                    >
                                      <UserX className="h-3.5 w-3.5" />
                                      Suspend
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleToggleVerify(user, true)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
                                    >
                                      <UserCheck className="h-3.5 w-3.5" />
                                      Approve
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleDeleteUser(user)}
                                    title="Reject / Delete user"
                                    className="inline-flex items-center rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Forms */}
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">Quick Sample Setup</h3>
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                </div>
                <p className="text-xs text-slate-500">
                  Populate reference stretches (<code>AJE-1</code>, <code>AJE-2</code>) and plazas
                  for Phase 2 testing before Excel uploads are built in Phase 3.
                </p>
                <button
                  type="button"
                  disabled={savingLocation}
                  onClick={() => void handleSeedSampleLocations()}
                  className="w-full rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                >
                  Seed Sample Stretches &amp; Plazas
                </button>
              </div>

              <form
                onSubmit={(e) => void handleAddStretch(e)}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
              >
                <h3 className="text-sm font-semibold text-slate-900">Add Stretch</h3>
                <input
                  type="text"
                  required
                  value={newStretchCode}
                  onChange={(e) => setNewStretchCode(e.target.value)}
                  placeholder="Stretch code (e.g. AJE-1)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
                <input
                  type="text"
                  value={newStretchName}
                  onChange={(e) => setNewStretchName(e.target.value)}
                  placeholder="Stretch name (optional)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={savingLocation}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Save Stretch
                </button>
              </form>

              <form
                onSubmit={(e) => void handleAddPlaza(e)}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
              >
                <h3 className="text-sm font-semibold text-slate-900">Add Toll Plaza</h3>
                <select
                  required
                  value={newPlazaStretchId}
                  onChange={(e) => setNewPlazaStretchId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                >
                  <option value="" disabled>
                    Select Stretch
                  </option>
                  {stretches.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.stretchCode}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    required
                    min={1}
                    value={newPlazaId}
                    onChange={(e) => setNewPlazaId(e.target.value)}
                    placeholder="Plaza ID (e.g. 536123)"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                  <input
                    type="number"
                    required
                    min={1}
                    value={newPlazaOrder}
                    onChange={(e) => setNewPlazaOrder(e.target.value)}
                    placeholder="Order (e.g. 1)"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
                <input
                  type="text"
                  required
                  value={newPlazaName}
                  onChange={(e) => setNewPlazaName(e.target.value)}
                  placeholder="Plaza Name (e.g. Sangariya Toll Plaza)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={savingLocation || stretches.length === 0}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Save Toll Plaza
                </button>
              </form>
            </div>

            {/* Existing Stretches & Plazas list */}
            <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
              <div className="border-b border-slate-100 px-5 py-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Configured Stretches &amp; Toll Plazas
                </h3>
              </div>
              <div className="divide-y divide-slate-100">
                {stretches.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-400">
                    No stretches configured yet.
                  </div>
                ) : (
                  stretches.map((stretch) => {
                    const stretchPlazas = plazas.filter((p) => p.stretchId === stretch.id);
                    return (
                      <div key={stretch.id} className="p-5">
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="text-sm font-semibold text-slate-900">
                              {stretch.stretchCode}
                            </span>
                            {stretch.stretchName && (
                              <span className="ml-2 text-xs text-slate-500">
                                {stretch.stretchName}
                              </span>
                            )}
                          </div>
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                            {stretchPlazas.length} plazas
                          </span>
                        </div>

                        {stretchPlazas.length > 0 && (
                          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {stretchPlazas.map((p) => (
                              <div
                                key={p.plazaId}
                                className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs"
                              >
                                <span className="font-medium text-slate-800">
                                  #{p.plazaOrder} {p.plazaName}
                                </span>
                                <span className="font-mono text-slate-500">{p.plazaId}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </section>
        )}
      </main>

      <AccessAssignmentModal
        user={assigningUser}
        stretches={stretches}
        plazas={plazas}
        saving={savingAccess}
        onClose={() => setAssigningUser(null)}
        onSave={handleSaveAccess}
      />
    </div>
  );
}
