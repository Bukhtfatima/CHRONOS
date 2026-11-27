import { useQuery } from '@tanstack/react-query';
import { authApi } from '@/api';
import { queryKeys } from './queryKeys';

/** GET /auth/setup – does the first Administrator still have to be created? */
export function useSetupStatus(enabled = true) {
  return useQuery({
    queryKey: queryKeys.auth.setup,
    queryFn: ({ signal }) => authApi.setupStatus(signal),
    staleTime: Infinity,
    enabled,
  });
}
