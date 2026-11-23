import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { changeHistoryApi, correctionRequestsApi } from '@/api';
import type {
  ChangeHistoryParams,
  CorrectionDecisionRequest,
  CorrectionRequestListParams,
  CreateCorrectionRequest,
  Id,
} from '@/types';
import { queryKeys } from './queryKeys';

export function useCorrectionRequests(params?: CorrectionRequestListParams) {
  return useQuery({
    queryKey: queryKeys.correctionRequests.list(params),
    queryFn: ({ signal }) => correctionRequestsApi.list(params, signal),
  });
}

export function useCreateCorrectionRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateCorrectionRequest) => correctionRequestsApi.create(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.correctionRequests.all }),
  });
}

export function useDecideCorrectionRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: CorrectionDecisionRequest }) =>
      correctionRequestsApi.decide(id, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.correctionRequests.all }),
  });
}

/** Paginated change history (FR-69). */
export function useChangeHistory(params: ChangeHistoryParams) {
  return useQuery({
    queryKey: queryKeys.changeHistory.list(params),
    queryFn: ({ signal }) => changeHistoryApi.list(params, signal),
    placeholderData: keepPreviousData,
  });
}
