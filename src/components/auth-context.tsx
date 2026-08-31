'use client';

import * as React from 'react';

import type { AppRole } from '@/types/database';

/**
 * Whether the visitor is signed in, for components that must behave differently
 * for guests — adding to a local cart instead of the database, for example.
 *
 * This is a UI convenience only. It carries no permissions and grants no
 * access: every read and write is still authorised by the database.
 */
interface AuthState {
  isAuthenticated: boolean;
  role: AppRole | null;
}

const AuthContext = React.createContext<AuthState>({ isAuthenticated: false, role: null });

export function AuthProvider({
  isAuthenticated,
  role,
  children,
}: AuthState & { children: React.ReactNode }) {
  const value = React.useMemo(() => ({ isAuthenticated, role }), [isAuthenticated, role]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return React.useContext(AuthContext);
}
