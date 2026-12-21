import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { apiRequest } from '../lib/api.ts';
import { isSupabaseConfigured, supabase } from '../lib/supabase.ts';
import type { UserProfile, UserRole } from '../types/auth.ts';

interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
  role: UserRole;
  adminBootstrapCode?: string;
}

interface AuthContextValue {
  configured: boolean;
  session: Session | null;
  profile: UserProfile | null;
  loading: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<{ message: string; autoVerified: boolean }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadProfile = useCallback(async (activeSession: Session | null) => {
    if (!activeSession) {
      setProfile(null);
      setAuthError(null);
      return;
    }

    try {
      const data = await apiRequest<{ status: string; user: UserProfile }>('/api/auth/me');
      setProfile(data.user);
      setAuthError(null);
    } catch (err) {
      setProfile(null);
      setAuthError(err instanceof Error ? err.message : 'Unable to load user profile.');
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    const client = supabase;
    let mounted = true;

    const init = async () => {
      const {
        data: { session: initialSession },
      } = await client.auth.getSession();
      if (!mounted) return;
      setSession(initialSession);
      await loadProfile(initialSession);
      if (mounted) setLoading(false);
    };

    void init();

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      void loadProfile(nextSession).finally(() => {
        if (mounted) setLoading(false);
      });
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = async (email: string, password: string) => {
    if (!supabase) {
      throw new Error('Supabase client is not configured in client/.env.');
    }
    setAuthError(null);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) {
      throw new Error(error.message);
    }
    setSession(data.session);
    await loadProfile(data.session);
  };

  const register = async (payload: RegisterPayload) => {
    const res = await apiRequest<{
      status: string;
      message: string;
      user: { isVerified: boolean };
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return {
      message: res.message,
      autoVerified: res.user.isVerified,
    };
  };

  const signOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setProfile(null);
    setAuthError(null);
  };

  const refreshProfile = async () => {
    await loadProfile(session);
  };

  return (
    <AuthContext.Provider
      value={{
        configured: isSupabaseConfigured,
        session,
        profile,
        loading,
        authError,
        signIn,
        register,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
