import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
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
  // undefined means the initial auth event has not arrived yet.
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [sessionVersion, setSessionVersion] = useState(0);
  const sessionRef = useRef<Session | null>(null);
  const profileRequest = useRef<AbortController | null>(null);
  const [profileResult, setProfileResult] = useState<{
    userId: string;
    profile: UserProfile | null;
    error: string | null;
  } | null>(null);
  const userId = session?.user.id;
  const result = profileResult?.userId === userId ? profileResult : null;
  const loading = session === undefined || (!!session && !result);
  const profile = result?.profile ?? null;
  const authError = result?.error ?? null;

  const loadProfile = useCallback(async () => {
    const activeSession = sessionRef.current;
    if (!activeSession) return;
    profileRequest.current?.abort();
    const controller = new AbortController();
    profileRequest.current = controller;
    setProfileResult(null);
    try {
      const data = await apiRequest<{ status: string; user: UserProfile }>('/api/auth/me', {
        headers: { Authorization: `Bearer ${activeSession.access_token}` },
        signal: controller.signal,
      });
      if (data.user?.id !== activeSession.user.id) throw new Error('Invalid profile response.');
      if (!controller.signal.aborted && sessionRef.current?.user.id === activeSession.user.id) {
        setProfileResult({ userId: activeSession.user.id, profile: data.user, error: null });
      }
    } catch (err) {
      if (!controller.signal.aborted && sessionRef.current?.user.id === activeSession.user.id) {
        setProfileResult({ userId: activeSession.user.id, profile: null,
          error: err instanceof Error ? err.message : 'Unable to load user profile.' });
      }
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setSession(null);
      return;
    }
    // Keep the callback synchronous. Supabase may emit while holding its auth lock.
    // Profile retrieval runs in a separate effect with the emitted access token.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (sessionRef.current?.user.id !== nextSession?.user.id) {
        profileRequest.current?.abort();
        setProfileResult(null);
        setSessionVersion(version => version + 1);
      }
      sessionRef.current = nextSession;
      setSession(nextSession);
    });
    return () => {
      subscription.unsubscribe();
      profileRequest.current?.abort();
      sessionRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    void loadProfile();
    return () => profileRequest.current?.abort();
  }, [userId, sessionVersion, loadProfile]);

  const signIn = async (email: string, password: string) => {
    if (!supabase) {
      throw new Error('Supabase client is not configured in client/.env.');
    }
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) throw new Error(error.message);
    // The subscription owns session state and starts the single profile request.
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
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    }
    profileRequest.current?.abort();
    sessionRef.current = null;
    setSession(null);
    setProfileResult(null);
  };

  const refreshProfile = loadProfile;

  return (
    <AuthContext.Provider
      value={{
        configured: isSupabaseConfigured,
        session: session ?? null,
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
