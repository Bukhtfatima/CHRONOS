import { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/hooks/queryKeys';
import { ApiError } from './client';

/** Lists stay fresh for ~30 s (project performance rule). */
export const LIST_STALE_TIME_MS = 30_000;

/**
 * A conflict report is a full server-side validation (FR-36 – FR-40). Every mutation that can
 * change it (entry edit, generate) invalidates or replaces it, so it is not re-run on each visit.
 */
export const CONFLICTS_STALE_TIME_MS = 5 * 60_000;

export function createQueryClient(): QueryClient {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: LIST_STALE_TIME_MS,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          // Never retry client errors (401/403/404/422...). Retry network/server errors once.
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
          return failureCount < 1;
        },
      },
      mutations: {
        retry: false,
      },
    },
  });
  // Applies to every conflict-report query, including the Dashboard's useQueries.
  queryClient.setQueryDefaults(queryKeys.timetables.conflictsAll, {
    staleTime: CONFLICTS_STALE_TIME_MS,
  });
  return queryClient;
}
