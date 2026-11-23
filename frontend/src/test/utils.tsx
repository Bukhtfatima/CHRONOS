import type { ReactElement, ReactNode } from 'react';
import { render, type RenderOptions } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { AuthProvider } from '@/components/AuthProvider/AuthProvider';
import { ToastProvider } from '@/components/Toast/Toast';
import { AppRoutes } from '@/routes/AppRoutes';

interface ProviderOptions {
  route?: string;
}

/** Renders a component inside the same providers the app uses (router + query client). */
export function renderWithProviders(
  ui: ReactElement,
  { route = '/', ...options }: ProviderOptions & Omit<RenderOptions, 'wrapper'> = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
      </QueryClientProvider>
    );
  }
  return { queryClient, ...render(ui, { wrapper: Wrapper, ...options }) };
}

/**
 * Renders the whole app (auth + routes + toasts) at a URL, against the MSW mock API.
 * Use setMockSession(userId) before calling to start signed in.
 */
export function renderApp(route = '/', idleTimeoutMs?: number) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[route]}>
          <AuthProvider idleTimeoutMs={idleTimeoutMs}>
            <ToastProvider>
              <AppRoutes />
              <LocationProbe />
            </ToastProvider>
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  };
}

/** Renders the current path so tests can assert redirects. */
function LocationProbe() {
  const location = useLocation();
  return (
    <output data-testid="location" hidden>
      {location.pathname}
    </output>
  );
}
