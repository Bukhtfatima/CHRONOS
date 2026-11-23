import { describe, expect, it, vi } from 'vitest';
import {
  EXCEL_MIME_TYPE,
  MAX_EXCEL_FILE_BYTES,
  safeFileName,
  saveBlob,
  validateExcelFile,
} from './file';

const file = (name: string, size: number, type = EXCEL_MIME_TYPE) => ({ name, size, type });

describe('validateExcelFile (NFR-18: .xlsx only, max 10 MB)', () => {
  it('accepts an .xlsx file up to exactly 10 MB', () => {
    expect(validateExcelFile(file('semester6_data.xlsx', 2048))).toBeNull();
    expect(validateExcelFile(file('BIG.XLSX', MAX_EXCEL_FILE_BYTES))).toBeNull();
  });

  it('accepts an .xlsx file when the browser reports no MIME type', () => {
    expect(validateExcelFile(file('data.xlsx', 100, ''))).toBeNull();
  });

  it.each([
    ['data.xls', 'application/vnd.ms-excel'],
    ['data.csv', 'text/csv'],
    ['data.pdf', 'application/pdf'],
    ['data.xlsx.exe', 'application/octet-stream'],
    ['xlsx', ''],
  ])('rejects %s', (name, type) => {
    expect(validateExcelFile(file(name, 100, type))).toBe('Only .xlsx files are accepted.');
  });

  it('rejects a renamed file whose type is not Excel', () => {
    expect(validateExcelFile(file('photo.xlsx', 100, 'image/png'))).toBe(
      'Only .xlsx files are accepted.',
    );
  });

  it('rejects files over 10 MB and empty files', () => {
    expect(validateExcelFile(file('data.xlsx', MAX_EXCEL_FILE_BYTES + 1))).toBe(
      'The file is larger than 10 MB.',
    );
    expect(validateExcelFile(file('data.xlsx', 0))).toBe('The file is empty.');
  });
});

describe('safeFileName / saveBlob (sanitized download names)', () => {
  it('keeps normal names unchanged', () => {
    expect(safeFileName('chronos_class_timetable_v3.xlsx')).toBe('chronos_class_timetable_v3.xlsx');
  });

  it('replaces path separators, reserved and control characters', () => {
    expect(safeFileName('../..\\etc/passwd:x?.pdf')).toBe('_.._etc_passwd_x_.pdf');
    expect(safeFileName('a\u0000b\u001fc\nd.xlsx')).toBe('a_b_c_d.xlsx');
    expect(safeFileName('...hidden.pdf')).toBe('hidden.pdf');
  });

  it('falls back to "download" and limits the length but keeps the extension', () => {
    expect(safeFileName('')).toBe('download');
    expect(safeFileName('...')).toBe('download');
    const long = safeFileName(`${'x'.repeat(300)}.xlsx`);
    expect(long).toHaveLength(120);
    expect(long.endsWith('.xlsx')).toBe(true);
  });

  it('saveBlob uses the sanitized name', () => {
    const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
    const revoke = vi.fn();
    URL.createObjectURL = vi.fn(() => 'blob:mock');
    URL.revokeObjectURL = revoke;
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    vi.useFakeTimers();
    try {
      saveBlob(new Blob(['x']), 'timetable/v\\1.pdf');
      vi.runAllTimers();
      expect(names).toEqual(['timetable_v_1.pdf']);
      expect(revoke).toHaveBeenCalledWith('blob:mock');
    } finally {
      vi.useRealTimers();
      URL.createObjectURL = original.create;
      URL.revokeObjectURL = original.revoke;
    }
  });
});
