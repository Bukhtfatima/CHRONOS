import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ErrorState } from '@/components/ErrorState/ErrorState';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { useAuth } from '@/hooks/useAuth';
import type { Role } from '@/types';
import { HOME_BY_ROLE, PATHS } from './paths';

export interface ProtectedRouteProps {
  /** Roles allowed on the nested routes. When omitted, any signed-in user is allowed. */
  allow?: readonly Role[];
}

/** Full-page spinner shown while the session is being checked. */
export function FullPageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="page-loading">
      <LoadingSpinner size="lg" label={label} />
    </div>
  );
}

/** Shown when GET /auth/me failed (server unreachable, 5xx, timeout): not the same as signed out. */
export function SessionCheckError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="page-loading">
      <ErrorState
        className="page-loading__error"
        title="We could not check your session."
        message="Please try again. If the problem continues, contact your department administrator."
        onRetry={onRetry}
      />
    </div>
  );
}

/**
 * Guards nested routes.
 * - Not signed in -> /login (remembering where the user wanted to go).
 * - Wrong role -> that user's own home page.
 *
 * This only decides which pages to SHOW. Every API call is authorized again by the
 * FastAPI backend, which is the real security check.
 */
export function ProtectedRoute({ allow }: ProtectedRouteProps) {
  const { status, role, retrySession } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <FullPageLoader label="Checking your session…" />;
  if (status === 'error') return <SessionCheckError onRetry={retrySession} />;

  if (status !== 'authenticated' || !role) {
    return <Navigate to={PATHS.login} replace state={{ from: location.pathname }} />;
  }

  if (allow && !allow.includes(role)) {
    return <Navigate to={HOME_BY_ROLE[role]} replace />;
  }

  return <Outlet />;
}
