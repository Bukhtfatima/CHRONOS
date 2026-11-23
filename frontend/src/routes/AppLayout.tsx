import { Suspense, useCallback, useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { LoadingSpinner } from '@/components/LoadingSpinner/LoadingSpinner';
import { Sidebar } from '@/components/Sidebar/Sidebar';
import { useAuth } from '@/hooks/useAuth';

/** Shell for signed-in pages: role-based sidebar + main content. Pages load lazily inside. */
export function AppLayout() {
  const { user, role, logout, isSigningOut } = useAuth();
  const onSignOut = useCallback(() => void logout('user'), [logout]);
  const { pathname } = useLocation();
  const mainRef = useRef<HTMLElement>(null);

  // After navigating from a link or button inside the page (which unmounts with the old page),
  // focus would fall to <body> and the next Tab would start at the top. Move it to the main
  // region instead. Focus that is still on something (e.g. a sidebar link) is left alone.
  const previousPathRef = useRef(pathname);
  useEffect(() => {
    if (previousPathRef.current === pathname) return;
    previousPathRef.current = pathname;
    const active = document.activeElement;
    if (!active || active === document.body) mainRef.current?.focus({ preventScroll: true });
  }, [pathname]);

  // ProtectedRoute renders this only for signed-in users.
  if (!user || !role) return null;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <Sidebar role={role} userName={user.name} onSignOut={onSignOut} signingOut={isSigningOut} />
      <main className="app-main" id="main-content" tabIndex={-1} ref={mainRef}>
        <Suspense fallback={<LoadingSpinner size="lg" label="Loading page…" />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
