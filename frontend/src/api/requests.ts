import type {
  ChangeHistory,
  ChangeHistoryParams,
  CorrectionDecisionRequest,
  CorrectionRequest,
  CorrectionRequestListParams,
  CreateCorrectionRequest,
  Id,
  Paginated,
} from '@/types';
import { api } from './client';

/** /correction-requests endpoints (FR-61 – FR-65). */
export const correctionRequestsApi = {
  /** GET /correction-requests – teachers get their own, Department Heads their department's. */
  list: (params?: CorrectionRequestListParams, signal?: AbortSignal) =>
    api.get<CorrectionRequest[]>('/correction-requests', { query: params, signal }),

  /** POST /correction-requests – saved with status PENDING. */
  create: (body: CreateCorrectionRequest) =>
    api.post<CorrectionRequest>('/correction-requests', body),

  /** POST /correction-requests/{id}/decision – accept or reject with a remark. */
  decide: (id: Id, body: CorrectionDecisionRequest) =>
    api.post<CorrectionRequest>(
      `/correction-requests/${encodeURIComponent(String(id))}/decision`,
      body,
    ),
};

/** /change-history (FR-66 – FR-69). */
export const changeHistoryApi = {
  list: (params: ChangeHistoryParams, signal?: AbortSignal) =>
    api.get<Paginated<ChangeHistory>>('/change-history', { query: params, signal }),
};
