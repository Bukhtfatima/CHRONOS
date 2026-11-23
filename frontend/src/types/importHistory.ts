import type { Id, IsoDateTime } from './common';

export const IMPORT_STATUSES = ['COMPLETED', 'NEEDS_FIXES', 'REJECTED'] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

/** Table: ImportHistory (FR-22). */
export interface ImportHistory {
  import_id: Id;
  uploaded_by: Id;
  file_name: string;
  status: ImportStatus;
  total_rows: number;
  successful_rows: number;
  failed_rows: number;
  uploaded_at?: IsoDateTime;
  uploaded_by_name?: string;
}

/** The six template sheets (SRS Table 24). */
export const IMPORT_SHEETS = [
  'Students',
  'Teachers',
  'Courses',
  'Enrollments',
  'Classrooms',
  'Availability',
] as const;
export type ImportSheet = (typeof IMPORT_SHEETS)[number];

/** One invalid row reported by the server (FR-20). */
export interface ImportRowError {
  row: number;
  sheet: ImportSheet;
  column: string;
  problem: string;
}

/** Validation summary shown before the import is confirmed (BR-09). */
export interface ImportValidationResult {
  import_id: Id;
  file_name: string;
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  errors: ImportRowError[];
}
