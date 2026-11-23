import { HttpResponse, http } from 'msw';
import type { ImportHistory, ImportValidationResult } from '@/types';
import { MAX_EXCEL_FILE_BYTES } from '@/utils/file';
import { mockValidationResult } from '../data';
import {
  apiUrl,
  errorResponse,
  getDb,
  isResponse,
  latency,
  nextId,
  paginate,
  requireRole,
} from '../mockServer';

/**
 * Reads the "file" part of a multipart request. Falls back to the raw body when the platform
 * parser fails (jsdom's File objects are rejected by Node's formData() parser in tests).
 */
async function readUploadedFile(request: Request): Promise<{ name: string; size: number } | null> {
  try {
    const form = await request.clone().formData();
    const file = form.get('file');
    return file instanceof File ? { name: file.name, size: file.size } : null;
  } catch {
    const raw = await request.text();
    const name = /name="file"; filename="([^"]+)"/.exec(raw)?.[1];
    return name ? { name, size: raw.length } : null;
  }
}

/** Validated uploads waiting for confirmation. */
const pending = new Map<number, ImportValidationResult>();

export const importHandlers = [
  http.post(apiUrl('/import/excel'), async ({ request, cookies }) => {
    const user = requireRole(cookies, ['ADMINISTRATOR']);
    if (isResponse(user)) return user;
    await latency(900);
    const file = await readUploadedFile(request);
    if (!file) return errorResponse(422, 'File is required');
    if (!file.name.toLowerCase().endsWith('.xlsx')) return errorResponse(415, 'Unsupported type');
    if (file.size > MAX_EXCEL_FILE_BYTES) return errorResponse(413, 'File too large');
    // Any file with "missing" in its name simulates a workbook with missing columns (TC-05).
    if (file.name.toLowerCase().includes('missing')) {
      return errorResponse(422, 'Missing required columns');
    }
    const importId = nextId(getDb().importHistory, 'import_id') + pending.size;
    const result = mockValidationResult(importId, file.name);
    pending.set(importId, result);
    return HttpResponse.json(result);
  }),

  http.post(apiUrl('/import/excel/:id/confirm'), ({ params, cookies }) => {
    const user = requireRole(cookies, ['ADMINISTRATOR']);
    if (isResponse(user)) return user;
    const id = Number(params.id);
    const result = pending.get(id);
    if (!result) return errorResponse(404, 'Import not found');
    pending.delete(id);
    const row: ImportHistory = {
      import_id: id,
      uploaded_by: user.user_id,
      uploaded_by_name: user.name,
      file_name: result.file_name,
      status: result.invalid_rows > 0 ? 'NEEDS_FIXES' : 'COMPLETED',
      total_rows: result.total_rows,
      successful_rows: result.valid_rows,
      failed_rows: result.invalid_rows,
      uploaded_at: new Date().toISOString(),
    };
    getDb().importHistory.unshift(row);
    return HttpResponse.json(row);
  }),

  http.get(apiUrl('/import/template'), ({ cookies }) => {
    const user = requireRole(cookies, ['ADMINISTRATOR']);
    if (isResponse(user)) return user;
    return new HttpResponse(new Blob(['CHRONOS mock template']), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="chronos_template.xlsx"',
      },
    });
  }),

  http.get(apiUrl('/import/history'), async ({ request, cookies }) => {
    const user = requireRole(cookies, ['ADMINISTRATOR']);
    if (isResponse(user)) return user;
    await latency();
    return HttpResponse.json(paginate(getDb().importHistory, new URL(request.url), ['file_name']));
  }),
];

/** Clears pending uploads between tests. */
export function resetPendingImports(): void {
  pending.clear();
}
