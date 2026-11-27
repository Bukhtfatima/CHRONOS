import type { Step, StepState } from '@/components/StepIndicator/StepIndicator';
import type { ImportSheet, ImportStatus, ImportValidationResult } from '@/types';
import { actionErrorMessage } from '@/utils/errors';

/** Titles of the four steps in excel() of docs/chronos.html. */
export const IMPORT_STEP_TITLES = [
  'Download template',
  'Upload file',
  'Validate',
  'Confirm import',
] as const;

/** Template sheets and their columns, in the order of the design. */
export const TEMPLATE_SHEETS: ReadonlyArray<{ sheet: ImportSheet; columns: string }> = [
  { sheet: 'Students', columns: 'Student ID, Roll Number, Name, Department, Semester' },
  { sheet: 'Teachers', columns: 'Teacher ID, Name, Department, Designation, Email' },
  {
    sheet: 'Courses',
    columns:
      'Course Code, Course Title, Department, Semester (optional: Teacher ID, Weekly Sessions, Needs Lab)',
  },
  { sheet: 'Enrollments', columns: 'Student ID, Course Code' },
  { sheet: 'Classrooms', columns: 'Room ID, Room Name, Capacity, Room Type' },
  { sheet: 'Availability', columns: 'Teacher ID, Day, Start Time, End Time' },
];

/** "Checked on every upload" list. */
export const UPLOAD_CHECKS = [
  'All required columns are present',
  'Required fields are not empty',
  'IDs are valid and unique',
  'Course codes and teacher IDs already exist',
  'Capacity, dates and times use valid formats',
] as const;

/** Rows per page in the "Rows to fix" table (paginated only above this). */
export const ROWS_TO_FIX_PAGE_SIZE = 10;

/** Rows per page in the Import history table. */
export const HISTORY_PAGE_SIZE = 10;

/** Element id of the history card; the Academic Data banner links to it. */
export const IMPORT_HISTORY_ANCHOR = 'import-history';

export const TEMPLATE_MISMATCH_MESSAGE =
  'The file does not match the template. Check that all sheets and columns are present.';

/** Shown when more than one file is dropped. */
export const ONE_FILE_MESSAGE = 'Choose one file at a time.';

// ---------------------------------------------------------------------------
// State machine
// ---------------------------------------------------------------------------

/**
 * - idle: nothing chosen yet (or reset by "Upload corrected file")
 * - invalid: the chosen file failed the client check, nothing was sent
 * - uploading: the file is being sent and validated
 * - validated: the server returned a validation summary
 * - rejected: the server refused the file (missing columns, too large, network…)
 * - imported: the valid rows were saved
 */
export type ImportPhase = 'idle' | 'invalid' | 'uploading' | 'validated' | 'rejected' | 'imported';

export interface ImportFlowState {
  phase: ImportPhase;
  /** True once the template was downloaded or any file was chosen (step 1 is done). */
  started: boolean;
  fileName: string | null;
  /** Upload progress 0–100 while uploading. */
  progress: number;
  /** User-safe message for the invalid / rejected phases. */
  error: string | null;
  result: ImportValidationResult | null;
  /** Id of the current upload, so late progress events of an old upload are ignored. */
  uploadId: number;
}

export type ImportFlowAction =
  | { type: 'templateDownloaded' }
  | { type: 'fileRejected'; fileName: string | null; message: string }
  | { type: 'uploadStarted'; fileName: string; uploadId: number }
  | { type: 'uploadProgress'; uploadId: number; percent: number }
  | { type: 'uploadSucceeded'; uploadId: number; result: ImportValidationResult }
  | { type: 'uploadFailed'; uploadId: number; message: string }
  | { type: 'importConfirmed'; importId: number }
  | { type: 'reset' };

export const initialImportFlowState: ImportFlowState = {
  phase: 'idle',
  started: false,
  fileName: null,
  progress: 0,
  error: null,
  result: null,
  uploadId: 0,
};

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function importFlowReducer(
  state: ImportFlowState,
  action: ImportFlowAction,
): ImportFlowState {
  switch (action.type) {
    case 'templateDownloaded':
      return state.started ? state : { ...state, started: true };
    case 'fileRejected':
      // Never interrupt a running upload: only one file at a time.
      if (state.phase === 'uploading') return state;
      return {
        ...state,
        phase: 'invalid',
        started: true,
        fileName: action.fileName,
        progress: 0,
        error: action.message,
        result: null,
      };
    case 'uploadStarted':
      if (state.phase === 'uploading') return state;
      return {
        ...state,
        phase: 'uploading',
        started: true,
        fileName: action.fileName,
        progress: 0,
        error: null,
        result: null,
        uploadId: action.uploadId,
      };
    case 'uploadProgress':
      if (state.phase !== 'uploading' || action.uploadId !== state.uploadId) return state;
      return { ...state, progress: clampPercent(action.percent) };
    case 'uploadSucceeded':
      if (state.phase !== 'uploading' || action.uploadId !== state.uploadId) return state;
      return { ...state, phase: 'validated', progress: 100, error: null, result: action.result };
    case 'uploadFailed':
      if (state.phase !== 'uploading' || action.uploadId !== state.uploadId) return state;
      return { ...state, phase: 'rejected', progress: 0, error: action.message, result: null };
    case 'importConfirmed':
      if (state.phase !== 'validated' || state.result?.import_id !== action.importId) return state;
      return { ...state, phase: 'imported' };
    case 'reset':
      if (state.phase === 'uploading') return state;
      return { ...initialImportFlowState, started: state.started, uploadId: state.uploadId };
  }
}

/** States of the four steps for the current phase. */
export function importStepStates(state: Pick<ImportFlowState, 'phase' | 'started'>): StepState[] {
  switch (state.phase) {
    case 'validated':
      return ['done', 'done', 'done', 'current'];
    case 'imported':
      return ['done', 'done', 'done', 'done'];
    case 'invalid':
    case 'uploading':
    case 'rejected':
      return ['done', 'current', 'upcoming', 'upcoming'];
    case 'idle':
      return state.started
        ? ['done', 'current', 'upcoming', 'upcoming']
        : ['current', 'upcoming', 'upcoming', 'upcoming'];
  }
}

/** Steps for the StepIndicator (no descriptions, as in the design). */
export function importSteps(state: Pick<ImportFlowState, 'phase' | 'started'>): Step[] {
  const states = importStepStates(state);
  return IMPORT_STEP_TITLES.map((title, index) => ({
    title,
    state: states[index] ?? 'upcoming',
  }));
}

// ---------------------------------------------------------------------------
// Texts
// ---------------------------------------------------------------------------

/** User-safe message for a failed upload. */
export function uploadErrorMessage(error: unknown): string {
  return actionErrorMessage(error, {
    413: 'The file is larger than 10 MB.',
    415: 'Only .xlsx files are accepted.',
    422: TEMPLATE_MISMATCH_MESSAGE,
  });
}

/** User-safe message for a failed import confirmation. */
export function confirmErrorMessage(error: unknown): string {
  return actionErrorMessage(error, {
    404: 'This upload is no longer available. Upload the file again.',
  });
}

/** "1 row" / "95 rows". */
export function pluralRows(count: number): string {
  return `${count} ${count === 1 ? 'row' : 'rows'}`;
}

/** "Import 95 valid rows" / "Import 1 valid row". */
export function importButtonLabel(validRows: number): string {
  return `Import ${validRows} valid ${validRows === 1 ? 'row' : 'rows'}`;
}

/** "The 5 invalid rows are skipped and never saved." */
export function skippedRowsNote(invalidRows: number): string {
  return invalidRows === 1
    ? 'The 1 invalid row is skipped and never saved.'
    : `The ${invalidRows} invalid rows are skipped and never saved.`;
}

/** "95 of 100 rows are valid" (accessible name of the valid-rows bar). */
export function validShareLabel(validRows: number, totalRows: number): string {
  return `${validRows} of ${totalRows} ${totalRows === 1 ? 'row is' : 'rows are'} valid`;
}

/** Width of the valid-rows bar, 0–100. */
export function validPercent(validRows: number, totalRows: number): number {
  if (totalRows <= 0) return 0;
  return clampPercent((validRows / totalRows) * 100);
}

/** "Uploading semester6_data.xlsx… 45%". */
export function uploadProgressText(fileName: string, percent: number): string {
  return `Uploading ${fileName}… ${clampPercent(percent)}%`;
}

/** Text colour class of a status in the history table (coloured text in the design). */
export const IMPORT_STATUS_CLASS: Record<ImportStatus, string> = {
  COMPLETED: 'xi-status--completed',
  NEEDS_FIXES: 'xi-status--needs-fixes',
  REJECTED: 'xi-status--rejected',
};
