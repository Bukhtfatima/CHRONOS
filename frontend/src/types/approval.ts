import type { Id, IsoDateTime } from './common';

export const APPROVAL_DECISIONS = ['APPROVED', 'REJECTED'] as const;
export type ApprovalDecision = (typeof APPROVAL_DECISIONS)[number];

/** Table: Approvals. Rejections require a reason of at least 10 characters (BR-13). */
export interface Approval {
  approval_id: Id;
  timetable_id: Id;
  reviewer_id: Id;
  decision: ApprovalDecision;
  reason: string | null;
  decided_at: IsoDateTime;
}

/** Minimum rejection reason length (BR-13). */
export const MIN_REJECTION_REASON_LENGTH = 10;
