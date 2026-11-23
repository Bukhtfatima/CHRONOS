import { useMutation, useQuery } from '@tanstack/react-query';
import { publicApi } from '@/api';
import type { PublicTimetableParams } from '@/types';
import { saveBlob } from '@/utils/file';
import { queryKeys } from './queryKeys';

/** Departments and published versions for the public filters. Cached for 5 minutes. */
export function usePublicTimetableIndex() {
  return useQuery({
    queryKey: queryKeys.public.index,
    queryFn: ({ signal }) => publicApi.index(signal),
    staleTime: 5 * 60_000,
  });
}

/** Latest published timetable for a selection, or null when none is published (FR-72). */
export function usePublicTimetable(params: PublicTimetableParams | undefined) {
  return useQuery({
    queryKey: queryKeys.public.timetable(
      params ?? { department_id: -1, semester: -1, timetable_type: 'CLASS' },
    ),
    queryFn: ({ signal }) => publicApi.getTimetable(params as PublicTimetableParams, signal),
    enabled: params !== undefined,
  });
}

export function useDownloadPublicPdf() {
  return useMutation({
    mutationFn: ({ timetableId }: { timetableId: number; fileName: string }) =>
      publicApi.downloadPdf(timetableId),
    onSuccess: (blob, { fileName }) => saveBlob(blob, fileName),
  });
}
