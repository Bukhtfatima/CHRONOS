import { describe, expect, it } from 'vitest';
import { ApiError } from '@/api/client';
import type { ImportValidationResult } from '@/types';
import {
  TEMPLATE_MISMATCH_MESSAGE,
  confirmErrorMessage,
  importButtonLabel,
  importFlowReducer,
  importStepStates,
  importSteps,
  initialImportFlowState,
  skippedRowsNote,
  uploadErrorMessage,
  uploadProgressText,
  validPercent,
  validShareLabel,
  type ImportFlowAction,
  type ImportFlowState,
} from './importFlow';

const RESULT: ImportValidationResult = {
  import_id: 5,
  file_name: 'semester6_data.xlsx',
  total_rows: 100,
  valid_rows: 95,
  invalid_rows: 5,
  errors: [],
};

const run = (actions: ImportFlowAction[], from: ImportFlowState = initialImportFlowState) =>
  actions.reduce(importFlowReducer, from);

const started = (uploadId = 1): ImportFlowAction => ({
  type: 'uploadStarted',
  fileName: 'semester6_data.xlsx',
  uploadId,
});

describe('importFlowReducer and step states', () => {
  it('starts with step 1 current', () => {
    expect(importStepStates(initialImportFlowState)).toEqual([
      'current',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
  });

  it('moves to step 2 after the template download', () => {
    const state = run([{ type: 'templateDownloaded' }]);
    expect(state.started).toBe(true);
    expect(importStepStates(state)).toEqual(['done', 'current', 'upcoming', 'upcoming']);
  });

  it('moves to step 2 when a file is chosen, even if it is rejected', () => {
    const state = run([
      { type: 'fileRejected', fileName: 'data.csv', message: 'Only .xlsx files are accepted.' },
    ]);
    expect(state.phase).toBe('invalid');
    expect(state.error).toBe('Only .xlsx files are accepted.');
    expect(importStepStates(state)).toEqual(['done', 'current', 'upcoming', 'upcoming']);
  });

  it('tracks upload progress and keeps step 2 current while uploading', () => {
    const state = run([started(), { type: 'uploadProgress', uploadId: 1, percent: 45.4 }]);
    expect(state.phase).toBe('uploading');
    expect(state.progress).toBe(45);
    expect(importStepStates(state)).toEqual(['done', 'current', 'upcoming', 'upcoming']);
    expect(run([{ type: 'uploadProgress', uploadId: 1, percent: 140 }], state).progress).toBe(100);
  });

  it('ignores progress and results of an older upload', () => {
    const state = run([started(2)]);
    expect(run([{ type: 'uploadProgress', uploadId: 1, percent: 80 }], state)).toBe(state);
    expect(run([{ type: 'uploadSucceeded', uploadId: 1, result: RESULT }], state)).toBe(state);
  });

  it('does not start or reject a second file while uploading', () => {
    const state = run([started()]);
    expect(run([started(2)], state)).toBe(state);
    expect(run([{ type: 'fileRejected', fileName: 'x.csv', message: 'No' }], state)).toBe(state);
    expect(run([{ type: 'reset' }], state)).toBe(state);
  });

  it('marks steps 1–3 done after validation and all steps after the import', () => {
    const validated = run([started(), { type: 'uploadSucceeded', uploadId: 1, result: RESULT }]);
    expect(validated.phase).toBe('validated');
    expect(validated.result).toBe(RESULT);
    expect(importStepStates(validated)).toEqual(['done', 'done', 'done', 'current']);

    const imported = run([{ type: 'importConfirmed', importId: 5 }], validated);
    expect(imported.phase).toBe('imported');
    expect(importSteps(imported).map((s) => s.state)).toEqual(['done', 'done', 'done', 'done']);
    // A confirmation for another upload changes nothing.
    expect(run([{ type: 'importConfirmed', importId: 9 }], validated)).toBe(validated);
  });

  it('keeps step 2 current when the server rejects the file', () => {
    const state = run([started(), { type: 'uploadFailed', uploadId: 1, message: 'Nope' }]);
    expect(state.phase).toBe('rejected');
    expect(state.error).toBe('Nope');
    expect(state.fileName).toBe('semester6_data.xlsx');
    expect(importStepStates(state)).toEqual(['done', 'current', 'upcoming', 'upcoming']);
  });

  it('resets the result for a corrected file but keeps step 1 done', () => {
    const state = run([
      started(),
      { type: 'uploadSucceeded', uploadId: 1, result: RESULT },
      { type: 'reset' },
    ]);
    expect(state.phase).toBe('idle');
    expect(state.result).toBeNull();
    expect(state.fileName).toBeNull();
    expect(state.uploadId).toBe(1);
    expect(importStepStates(state)).toEqual(['done', 'current', 'upcoming', 'upcoming']);
  });

  it('builds the four step titles without descriptions', () => {
    expect(importSteps(initialImportFlowState)).toEqual([
      { title: 'Download template', state: 'current' },
      { title: 'Upload file', state: 'upcoming' },
      { title: 'Validate', state: 'upcoming' },
      { title: 'Confirm import', state: 'upcoming' },
    ]);
  });
});

describe('import texts', () => {
  it('maps upload errors to user-safe messages', () => {
    expect(uploadErrorMessage(new ApiError(422, { detail: 'Traceback' }))).toBe(
      TEMPLATE_MISMATCH_MESSAGE,
    );
    expect(uploadErrorMessage(new ApiError(413, undefined))).toBe('The file is larger than 10 MB.');
    expect(uploadErrorMessage(new ApiError(415, undefined))).toBe('Only .xlsx files are accepted.');
    expect(uploadErrorMessage(new ApiError(0, undefined, 'Cannot reach the server.'))).toBe(
      'Cannot reach the server.',
    );
    expect(uploadErrorMessage(new Error('stack trace'))).toBe(
      'Something went wrong. Please try again.',
    );
    expect(confirmErrorMessage(new ApiError(404, undefined))).toBe(
      'This upload is no longer available. Upload the file again.',
    );
  });

  it('formats the button, note, bar and progress texts', () => {
    expect(importButtonLabel(95)).toBe('Import 95 valid rows');
    expect(importButtonLabel(1)).toBe('Import 1 valid row');
    expect(skippedRowsNote(5)).toBe('The 5 invalid rows are skipped and never saved.');
    expect(skippedRowsNote(1)).toBe('The 1 invalid row is skipped and never saved.');
    expect(validShareLabel(95, 100)).toBe('95 of 100 rows are valid');
    expect(validPercent(95, 100)).toBe(95);
    expect(validPercent(0, 0)).toBe(0);
    expect(validPercent(2, 3)).toBe(67);
    expect(uploadProgressText('semester6_data.xlsx', 45)).toBe(
      'Uploading semester6_data.xlsx… 45%',
    );
  });
});
