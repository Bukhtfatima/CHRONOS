import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { apiUrl } from '@/mocks/handlers';
import { setMockSession } from '@/mocks/mockServer';
import { server } from '@/mocks/server';
import { EXCEL_MIME_TYPE } from '@/utils/file';
import { ApiError, onUnauthorized, uploadWithProgress } from './client';
import { importsApi } from './imports';

const xlsx = (name = 'semester6_data.xlsx', size = 2048) =>
  new File([new Uint8Array(size)], name, { type: EXCEL_MIME_TYPE });

describe('uploadWithProgress', () => {
  it('sends multipart/form-data with the file, credentials and CSRF header', async () => {
    document.cookie = 'csrf_token=tok123; path=/';
    let contentType = '';
    let csrf: string | null = null;
    let fileName = '';
    server.use(
      http.post(apiUrl('/upload-test'), async ({ request }) => {
        contentType = request.headers.get('content-type') ?? '';
        csrf = request.headers.get('X-CSRF-Token');
        // Read the raw multipart body: under jsdom, Node's formData() parser rejects jsdom Files.
        const raw = await request.text();
        fileName = /name="file"; filename="([^"]+)"/.exec(raw)?.[1] ?? '';
        return HttpResponse.json({ ok: true });
      }),
    );
    const form = new FormData();
    form.append('file', xlsx(), 'semester6_data.xlsx');
    const progress: number[] = [];
    const result = await uploadWithProgress<{ ok: boolean }>('/upload-test', form, {
      onProgress: (p) => progress.push(p),
    });
    document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';

    expect(result).toEqual({ ok: true });
    expect(contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(csrf).toBe('tok123');
    expect(fileName).toBe('semester6_data.xlsx');
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(100);
  });

  it('maps server errors to generic messages and fires the 401 handler', async () => {
    server.use(
      http.post(apiUrl('/upload-test'), () =>
        HttpResponse.json({ detail: 'Traceback openpyxl' }, { status: 401 }),
      ),
    );
    const listener = vi.fn();
    const off = onUnauthorized(listener);
    const error = await uploadWithProgress('/upload-test', new FormData()).catch((e: unknown) => e);
    off();
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).not.toContain('Traceback');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('can be cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      uploadWithProgress('/upload-test', new FormData(), { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('importsApi.uploadExcel', () => {
  it('checks type and size before sending anything', async () => {
    let called = false;
    server.use(
      http.post(apiUrl('/import/excel'), () => {
        called = true;
        return HttpResponse.json({});
      }),
    );
    await expect(importsApi.uploadExcel(new File(['x'], 'data.csv'))).rejects.toThrow(
      'Only .xlsx files are accepted.',
    );
    const huge = { name: 'big.xlsx', size: 11 * 1024 * 1024, type: EXCEL_MIME_TYPE } as File;
    await expect(importsApi.uploadExcel(huge)).rejects.toThrow('The file is larger than 10 MB.');
    expect(called).toBe(false);
  });

  it('returns the validation summary from the mock API', async () => {
    setMockSession(2);
    const result = await importsApi.uploadExcel(xlsx());
    expect(result).toEqual(
      expect.objectContaining({ total_rows: 100, valid_rows: 95, invalid_rows: 5 }),
    );
    expect(result.errors).toHaveLength(5);
  });
});
