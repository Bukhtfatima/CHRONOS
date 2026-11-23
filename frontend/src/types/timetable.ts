import type { Id, IsoDate, IsoDateTime } from './common';
import type { Department } from './department';
import type { TimetableEntry } from './timetableEntry';

export const TIMETABLE_TYPES = ['CLASS', 'EXAMINATION'] as const;
export type TimetableType = (typeof TIMETABLE_TYPES)[number];

/** Approval workflow states (FR-51). Only APPROVED timetables can be published (BR-14). */
export const TIMETABLE_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'PUBLISHED',
] as const;
export type TimetableStatus = (typeof TIMETABLE_STATUSES)[number];

/** Table: Timetables. */
export interface Timetable {
  timetable_id: Id;
  department_id: Id;
  semester: number;
  timetable_type: TimetableType;
  /** Unique version number (NFR-12). */
  version: number;
  status: TimetableStatus;
  /** Scheduling period selected when generating. */
  start_date?: IsoDate;
  end_date?: IsoDate;
  created_at?: IsoDateTime;
  published_at?: IsoDateTime | null;
}

/** Request body for POST /timetables/generate. */
export interface GenerateTimetableRequest {
  timetable_type: TimetableType;
  department_id: Id;
  semester: number;
  start_date: IsoDate;
  end_date: IsoDate;
  /** Examination length in minutes (FR-25). Sent only for EXAMINATION timetables. */
  exam_duration_minutes?: number;
}

/** Conflict categories checked before saving (BR-10) plus capacity (BR-05). */
export const CONFLICT_TYPES = ['STUDENT', 'TEACHER', 'CLASSROOM', 'TIME_SLOT', 'CAPACITY'] as const;
export type ConflictType = (typeof CONFLICT_TYPES)[number];

export interface Conflict {
  conflict_type: ConflictType;
  description: string;
  entry_ids: Id[];
}

/** Result of POST /timetables/{id}/validate (FR-40). */
export interface ConflictReport {
  timetable_id: Id;
  conflicts: Conflict[];
  counts: Record<ConflictType, number>;
}

/** A timetable together with its entries, as returned by GET /timetables/{id}. */
export interface TimetableWithEntries {
  timetable: Timetable;
  entries: TimetableEntry[];
}

/** Response of POST /timetables/generate: the new draft and its conflict check. */
export interface GenerateTimetableResponse extends TimetableWithEntries {
  conflicts: ConflictReport;
}

/** Query parameters for GET /timetables. */
export interface TimetableListParams {
  department_id?: Id;
  semester?: number;
  timetable_type?: TimetableType;
  status?: TimetableStatus;
}

/** Body of POST /timetables/{id}/reject (BR-13: reason of at least 10 characters). */
export interface RejectTimetableRequest {
  reason: string;
}

export const EXPORT_FORMATS = ['xlsx', 'pdf'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

/** Query parameters for the public viewer (FR-71). */
export interface PublicTimetableParams {
  department_id: Id;
  semester: number;
  timetable_type: TimetableType;
}

/** One published timetable listed by the public index (no entries). */
export type PublishedTimetableSummary = Pick<
  Timetable,
  'timetable_id' | 'department_id' | 'semester' | 'timetable_type' | 'version' | 'published_at'
>;

/**
 * GET /public/timetables without filters: the departments for the filter and which
 * timetables are published. Contains published versions only.
 */
export interface PublicTimetableIndex {
  departments: Department[];
  published: PublishedTimetableSummary[];
}

/** Latest published timetable for the public viewer (FR-72). Never a draft. */
export interface PublicTimetable extends TimetableWithEntries {
  department_name: string;
}
