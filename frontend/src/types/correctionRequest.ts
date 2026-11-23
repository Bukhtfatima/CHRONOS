import type { Id, IsoDateTime } from './common';

export const CORRECTION_STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED'] as const;
export type CorrectionStatus = (typeof CORRECTION_STATUSES)[number];

/** Table: CorrectionRequests (FR-61 – FR-65). */
export interface CorrectionRequest {
  request_id: Id;
  teacher_id: string;
  entry_id: Id;
  description: string;
  status: CorrectionStatus;
  response: string | null;
  reviewed_by: Id | null;
  created_at: IsoDateTime;
  /** Extra fields returned by the API for display. */
  change_type?: CorrectionChangeType;
  teacher_name?: string;
  /** Short description of the entry, e.g. "SE-361 · Tuesday 10:00 – 11:30". */
  entry_label?: string;
}

/** Body of POST /correction-requests/{id}/decision. */
export interface CorrectionDecisionRequest {
  status: Exclude<CorrectionStatus, 'PENDING'>;
  response: string;
}

/** What the teacher wants changed ("What needs to change?" on the Availability page). */
export const CORRECTION_CHANGE_TYPES = ['DAY_OR_TIME', 'ROOM', 'OTHER'] as const;
export type CorrectionChangeType = (typeof CORRECTION_CHANGE_TYPES)[number];

/** Body of POST /correction-requests. The teacher is taken from the session on the server. */
export interface CreateCorrectionRequest {
  entry_id: Id;
  change_type: CorrectionChangeType;
  description: string;
}

/** Query parameters for GET /correction-requests. */
export interface CorrectionRequestListParams {
  status?: CorrectionStatus;
  timetable_id?: Id;
}
