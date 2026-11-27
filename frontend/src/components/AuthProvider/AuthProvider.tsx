import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi } from '@/api/auth';
import { isApiError, onUnauthorized } from '@/api/client';
import { AuthContext, type AuthContextValue, type SignOutReason } from '@/hooks/authContext';
import { queryKeys } from '@/hooks/queryKeys';
import { openSessionChannel, type SessionChannel } from '@/hooks/sessionChannel';
import { IDLE_TIMEOUT_MS, useIdleTimer } from '@/hooks/useIdleTimer';
import type { User } from '@/types';

export interface AuthProviderProps {
  children: ReactNode;
  /** Inactivity limit before automatic sign-out. Defaults to 15 minutes (NFR-13). */
  idleTimeoutMs?: number;
}

/**
 * Holds the session for the whole app.
 * - The session itself is an httpOnly cookie; this provider only keeps the user returned by
 *   GET /auth/me in the TanStack Query cache (memory only, never web storage).
 * - Signs out after 15 minutes of inactivity and on any 401 response.
 * - Open tabs share one session cookie, so a sign-out in one tab also clears the others.
 * - When the session cannot be checked (server down, timeout), status is 'error' so the app
 *   can say so instead of pretending the user was signed out.
 * - Role information is for showing the right pages; the backend authorizes every request.
 */
export function AuthProvider({ children, idleTimeoutMs = IDLE_TIMEOUT_MS }: AuthProviderProps) {
  const queryClient = useQueryClient();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutReason, setSignOutReason] = useState<SignOutReason | null>(null);

  const meQuery = useQuery({
    queryKey: queryKeys.auth.me,
    queryFn: ({ signal }) => authApi.me(signal),
    staleTime: Infinity,
    gcTime: Infinity,
    // 401 already resolves to null. Retry a network error or 5xx once before giving up.
    retry: (failureCount, error) => failureCount < 1 && !isApiError(error, 401),
  });

  const user = meQuery.data ?? null;
  const status: AuthContextValue['status'] =
    meQuery.isPending || (meQuery.isError && meQuery.isFetching)
      ? 'loading'
      : user
        ? 'authenticated'
        : meQuery.isError
          ? 'error'
          : 'unauthenticated';
  const { refetch: refetchMe } = meQuery;
  const retrySession = useCallback(() => void refetchMe(), [refetchMe]);

  /** Drops every cached query except the session, then marks the user as signed out. */
  const clearSession = useCallback(() => {
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'auth' });
    queryClient.setQueryData<User | null>(queryKeys.auth.me, null);
  }, [queryClient]);

  // Latest status for event handlers (401 listener, other tabs).
  const statusRef = useRef(status);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  // A sign-out in another tab ends this tab's session too (no second server call).
  const channelRef = useRef<SessionChannel | null>(null);
  useEffect(() => {
    const channel = openSessionChannel((message) => {
      if (message.type !== 'logout' || statusRef.current !== 'authenticated') return;
      clearSession();
      setSignOutReason(message.reason === 'idle' ? 'idle' : 'expired');
    });
    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      channel.close();
    };
  }, [clearSession]);

  const signingOutRef = useRef(false);
  const logout = useCallback(
    async (reason: SignOutReason = 'user') => {
      if (signingOutRef.current) return;
      signingOutRef.current = true;
      setIsSigningOut(true);
      try {
        // When the session already expired the server call is harmless; ignore its result.
        await authApi.logout().catch(() => undefined);
      } finally {
        clearSession();
        channelRef.current?.post({ type: 'logout', reason });
        setSignOutReason(reason === 'user' ? null : reason);
        setIsSigningOut(false);
        signingOutRef.current = false;
      }
    },
    [clearSession],
  );

  /** Stores a freshly signed-in user; never shows the previous user's cached data. */
  const startSession = useCallback(
    (signedIn: User) => {
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'auth' });
      queryClient.setQueryData<User | null>(queryKeys.auth.me, signedIn);
      setSignOutReason(null);
      return signedIn;
    },
    [queryClient],
  );

  const login = useCallback(
    async (credentials: Parameters<AuthContextValue['login']>[0]) =>
      startSession(await authApi.login(credentials)),
    [startSession],
  );

  const setup = useCallback(
    async (body: Parameters<AuthContextValue['setup']>[0]) => {
      const admin = startSession(await authApi.setup(body));
      queryClient.setQueryData(queryKeys.auth.setup, { needs_setup: false });
      return admin;
    },
    [startSession, queryClient],
  );

  // Any 401 from a protected endpoint ends the session (NFR-13).
  useEffect(
    () =>
      onUnauthorized(() => {
        if (statusRef.current === 'authenticated') void logout('expired');
      }),
    [logout],
  );

  const onIdle = useCallback(() => void logout('idle'), [logout]);
  useIdleTimer({ onIdle, timeoutMs: idleTimeoutMs, enabled: status === 'authenticated' });

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      role: user?.role ?? null,
      login,
      setup,
      logout,
      isSigningOut,
      signOutReason,
      retrySession,
    }),
    [status, user, login, setup, logout, isSigningOut, signOutReason, retrySession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
