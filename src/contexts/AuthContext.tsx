import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authService } from '@/src/services/auth.service';
import { registerUnauthorizedHandler, setApiToken } from '@/src/services/api';
import { useToast } from './ToastContext';
import type { User } from '@/src/types';

interface AuthContextValue {
  user: User | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: {
    name: string;
    email: string;
    phone?: string;
    password: string;
  }) => Promise<{ user: User; requiresEmailVerification?: boolean; message?: string }>;
  setAuthSession: (token: string, user: User) => void;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setUser(null);
      setApiToken(null, false);
      showToast({
        title: 'Session expired',
        description: 'Please sign in again to continue.',
        variant: 'info',
      });
    });
  }, [showToast]);

  useEffect(() => {
    let active = true;
    authService
      .session()
      .then((res) => {
        if (!active) return;
        if (res.authenticated && res.user) {
          setApiToken(res.token || null, true);
          setUser(res.user);
        }
      })
      .catch(() => {
        // Ignore cold boot network checks; user remains signed out
      })
      .finally(() => {
        if (active) setIsInitializing(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const setAuthSession = useCallback((token: string, nextUser: User) => {
    setApiToken(token || null, true);
    setUser(nextUser);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setIsLoading(true);
    try {
      const res = await authService.login({ email, password });
      setApiToken(res.token || null, true);
      setUser(res.user);
      return res.user;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const register = useCallback(
    async (payload: { name: string; email: string; phone?: string; password: string }) => {
      setIsLoading(true);
      try {
        const res = await authService.register(payload);
        if (res.token && !res.requiresEmailVerification) {
          setApiToken(res.token, true);
          setUser(res.user);
        }
        return {
          user: res.user,
          requiresEmailVerification: res.requiresEmailVerification,
          message: res.message,
        };
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // ignore network error during logout
    } finally {
      setApiToken(null, false);
      setUser(null);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await authService.me();
      setUser(res.user);
    } catch {
      // handled by unauthorizedHandler if 401
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isInitializing,
        isLoading,
        login,
        register,
        setAuthSession,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
