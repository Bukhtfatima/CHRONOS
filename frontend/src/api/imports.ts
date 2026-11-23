import type { Id, ImportHistory, ImportValidationResult, PageParams, Paginated } from '@/types';
import { validateExcelFile } from '@/utils/file';
import { ApiError, api, uploadWithProgress, type UploadOptions } from './client';

/** /import endpoints (FR-14 – FR-22). */
export const importsApi = {
  /**
   * POST /import/excel (multipart). The server validates every row and returns a summary;
   * nothing is saved until the import is confirmed (BR-09).
   * The file is pre-checked here (.xlsx, max 10 MB) but the server decides (NFR-18).
   * Sent as multipart/form-data with upload progress (0–100) reported to `onProgress`.
   */
  uploadExcel(file: File, options: UploadOptions = {}): Promise<ImportValidationResult> {
    const problem = validateExcelFile(file);
    if (problem) return Promise.reject(new ApiError(400, undefined, problem));
    const formData = new FormData();
    formData.append('file', file, file.name);
    return uploadWithProgress<ImportValidationResult>('/import/excel', formData, options);
  },

  /** POST /import/excel/{id}/confirm – saves only the valid rows. */
  confirm: (importId: Id) =>
    api.post<ImportHistory>(`/import/excel/${encodeURIComponent(String(importId))}/confirm`),

  /** GET /import/template – chronos_template.xlsx. */
  downloadTemplate: () => api.get<Blob>('/import/template', { responseType: 'blob' }),

  /** GET /import/history */
  history: (params?: Partial<PageParams>, signal?: AbortSignal) =>
    api.get<Paginated<ImportHistory>>('/import/history', { query: params, signal }),
};
