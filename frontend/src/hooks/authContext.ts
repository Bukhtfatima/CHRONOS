import { createContext } from 'react';
import type { LoginRequest, Role, SetupRequest, User } from '@/types';

/** 'error': the session could not be checked (server unreachable, 5xx, timeout). */
export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'error';

/** Why the user was signed out, so the login page can explain it. */
export type SignOutReason = 'user' | 'idle' | 'expired';

export interface AuthContextValue {
  status: AuthStatus;
  /** The signed-in user. Display only: the backend authorizes every request. */
  user: User | null;
  role: Role | null;
  /** Signs in; resolves with the user or rejects with an ApiError (generic message). */
  login: (credentials: LoginRequest) => Promise<User>;
  /** First-run setup: creates the first Administrator and signs them in. */
  setup: (body: SetupRequest) => Promise<User>;
  /** Signs out on the server and clears all cached data. */
  logout: (reason?: SignOutReason) => Promise<void>;
  isSigningOut: boolean;
  /** Set after an automatic sign-out (idle or expired session); cleared on the next login. */
  signOutReason: SignOutReason | null;
  /** Checks the session again after status 'error'. */
  retrySession: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
