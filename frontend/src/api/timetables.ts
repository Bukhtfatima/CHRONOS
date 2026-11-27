import type {
  ConflictReport,
  ExportFormat,
  GenerateTimetableRequest,
  GenerateTimetableResponse,
  Id,
  RejectTimetableRequest,
  Timetable,
  TimetableEntry,
  TimetableListParams,
  TimetableType,
  TimetableWithEntries,
  UpdateTimetableEntryRequest,
} from '@/types';
import { api } from './client';

const one = (id: Id) => `/timetables/${encodeURIComponent(String(id))}`;

/** /timetables and /timetable-entries endpoints (FR-23 – FR-59). */
export const timetablesApi = {
  /** GET /timetables */
  list: (params?: TimetableListParams, signal?: AbortSignal) =>
    api.get<Timetable[]>('/timetables', { query: params, signal }),

  /**
   * GET /timetables/mine – teachers: for every semester they teach in, the latest published
   * version with only their own classes (FR-53, FR-54).
   */
  mine: (timetableType: TimetableType, signal?: AbortSignal) =>
    api.get<TimetableWithEntries[]>('/timetables/mine', {
      query: { timetable_type: timetableType },
      signal,
    }),

  /** GET /timetables/{id} – timetable with all entries. */
  get: (id: Id, signal?: AbortSignal) => api.get<TimetableWithEntries>(one(id), { signal }),

  /** POST /timetables/generate – builds a new draft and checks it for conflicts. */
  generate: (body: GenerateTimetableRequest) =>
    api.post<GenerateTimetableResponse>('/timetables/generate', body),

  /** POST /timetables/{id}/validate – runs the conflict checks again (FR-36 – FR-40). */
  validate: (id: Id, signal?: AbortSignal) =>
    api.post<ConflictReport>(`${one(id)}/validate`, undefined, { signal }),

  /** POST /timetables/{id}/submit – "Send to review": DRAFT -> PENDING_APPROVAL. */
  submitForReview: (id: Id) => api.post<Timetable>(`${one(id)}/submit`),

  /** POST /timetables/{id}/approve – Department Head only (BR-12). */
  approve: (id: Id) => api.post<Timetable>(`${one(id)}/approve`),

  /** POST /timetables/{id}/reject – reason is required (BR-13). */
  reject: (id: Id, body: RejectTimetableRequest) => api.post<Timetable>(`${one(id)}/reject`, body),

  /** POST /timetables/{id}/publish – only approved timetables (BR-14). */
  publish: (id: Id) => api.post<Timetable>(`${one(id)}/publish`),

  /** GET /timetables/{id}/export?format=xlsx|pdf – file download (FR-55 – FR-59). */
  export: (id: Id, format: ExportFormat) =>
    api.get<Blob>(`${one(id)}/export`, { query: { format }, responseType: 'blob' }),

  /**
   * PATCH /timetable-entries/{id} – edits one entry only (BR-11).
   * The server rejects conflicting changes with 409 and keeps the original entry (FR-45).
   */
  updateEntry: (entryId: Id, body: UpdateTimetableEntryRequest) =>
    api.patch<TimetableEntry>(`/timetable-entries/${encodeURIComponent(String(entryId))}`, body),
};
