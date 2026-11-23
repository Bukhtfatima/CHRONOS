import { describe, expect, it } from 'vitest';
import { queryKeys } from '@/hooks/queryKeys';
import { CONFLICTS_STALE_TIME_MS, LIST_STALE_TIME_MS, createQueryClient } from './queryClient';

describe('createQueryClient', () => {
  it('keeps lists fresh for 30 s and conflict reports longer', () => {
    const client = createQueryClient();
    expect(client.getDefaultOptions().queries?.staleTime).toBe(LIST_STALE_TIME_MS);
    expect(client.getQueryDefaults(queryKeys.timetables.conflicts(7)).staleTime).toBe(
      CONFLICTS_STALE_TIME_MS,
    );
    expect(client.getQueryDefaults(queryKeys.timetables.detail(7)).staleTime).toBeUndefined();
  });
});
