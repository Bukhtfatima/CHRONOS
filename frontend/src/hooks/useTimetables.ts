import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { timetablesApi } from '@/api';
import { CONFLICTS_STALE_TIME_MS } from '@/api/queryClient';
import type {
  ExportFormat,
  GenerateTimetableRequest,
  Id,
  Timetable,
  TimetableListParams,
  UpdateTimetableEntryRequest,
} from '@/types';
import { saveBlob } from '@/utils/file';
import { queryKeys } from './queryKeys';

export function useTimetables(params?: TimetableListParams) {
  return useQuery({
    queryKey: queryKeys.timetables.list(params),
    queryFn: ({ signal }) => timetablesApi.list(params, signal),
  });
}

export function useTimetable(id: Id | undefined) {
  return useQuery({
    queryKey: queryKeys.timetables.detail(id ?? -1),
    queryFn: ({ signal }) => timetablesApi.get(id as Id, signal),
    enabled: id !== undefined,
  });
}

/** Conflict report for a timetable (FR-40). Runs the server-side validation. */
export function useTimetableConflicts(id: Id | undefined) {
  return useQuery({
    queryKey: queryKeys.timetables.conflicts(id ?? -1),
    queryFn: ({ signal }) => timetablesApi.validate(id as Id, signal),
    enabled: id !== undefined,
    // Edits and generation refresh this key themselves (see below).
    staleTime: CONFLICTS_STALE_TIME_MS,
  });
}

export function useGenerateTimetable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: GenerateTimetableRequest) => timetablesApi.generate(body),
    onSuccess: (result) => {
      queryClient.setQueryData(queryKeys.timetables.detail(result.timetable.timetable_id), {
        timetable: result.timetable,
        entries: result.entries,
      });
      queryClient.setQueryData(
        queryKeys.timetables.conflicts(result.timetable.timetable_id),
        result.conflicts,
      );
      return queryClient.invalidateQueries({ queryKey: queryKeys.timetables.lists });
    },
  });
}

/** After a status change, refresh this timetable, the lists and the change history. */
function refreshAfterStatusChange(queryClient: QueryClient, timetable: Timetable) {
  queryClient.setQueryData(
    queryKeys.timetables.detail(timetable.timetable_id),
    (old: { timetable: Timetable } | undefined) => (old ? { ...old, timetable } : old),
  );
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.timetables.lists }),
    queryClient.invalidateQueries({ queryKey: queryKeys.changeHistory.all }),
  ]);
}

export function useSubmitForReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: Id) => timetablesApi.submitForReview(id),
    onSuccess: (timetable) => refreshAfterStatusChange(queryClient, timetable),
  });
}

export function useApproveTimetable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: Id) => timetablesApi.approve(id),
    onSuccess: (timetable) => refreshAfterStatusChange(queryClient, timetable),
  });
}

export function useRejectTimetable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: Id; reason: string }) =>
      timetablesApi.reject(id, { reason }),
    onSuccess: (timetable) => refreshAfterStatusChange(queryClient, timetable),
  });
}

export function usePublishTimetable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: Id) => timetablesApi.publish(id),
    onSuccess: async (timetable) => {
      await refreshAfterStatusChange(queryClient, timetable);
      await queryClient.invalidateQueries({ queryKey: queryKeys.public.all });
    },
  });
}

/** Edits one entry (BR-11). On success only that timetable and the history are refreshed. */
export function useUpdateTimetableEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ entryId, body }: { entryId: Id; body: UpdateTimetableEntryRequest }) =>
      timetablesApi.updateEntry(entryId, body),
    onSuccess: (entry) =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.timetables.detail(entry.timetable_id),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.timetables.conflicts(entry.timetable_id),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.changeHistory.all }),
      ]),
  });
}

/** Downloads a timetable as Excel or PDF (FR-56, FR-57). */
export function useExportTimetable() {
  return useMutation({
    mutationFn: ({ id, format }: { id: Id; format: ExportFormat; fileName?: string }) =>
      timetablesApi.export(id, format),
    onSuccess: (blob, { id, format, fileName }) =>
      saveBlob(blob, fileName ?? `chronos_timetable_${id}.${format}`),
  });
}
