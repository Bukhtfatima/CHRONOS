import { useMemo } from 'react';
import { useCorrectionRequests } from '@/hooks/useRequests';
import type { CorrectionRequest } from '@/types';

/** Keeps only the rows that belong to `teacherId` (none when the id is unknown). */
export function ownRows<T extends { teacher_id: string }>(
  rows: readonly T[],
  teacherId: string | null | undefined,
): T[] {
  return teacherId ? rows.filter((row) => row.teacher_id === teacherId) : [];
}

/**
 * The signed-in teacher's correction requests (FR-62, FR-65). The server only returns the
 * teacher's own requests and remains the real check; the list is filtered again here so a
 * server regression can never show another teacher's requests or remarks.
 */
export function useMyCorrectionRequests(teacherId: string | null) {
  const query = useCorrectionRequests();
  const data = useMemo<CorrectionRequest[] | undefined>(
    () => (query.data ? ownRows(query.data, teacherId) : undefined),
    [query.data, teacherId],
  );
  return {
    data,
    isPending: query.isPending,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}
