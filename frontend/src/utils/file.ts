/** Maximum Excel upload size: 10 MB (NFR-18). */
export const MAX_EXCEL_FILE_BYTES = 10 * 1024 * 1024;

export const EXCEL_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Value for <input type="file" accept>. */
export const EXCEL_ACCEPT = `.xlsx,${EXCEL_MIME_TYPE}`;

/**
 * Client-side pre-check for Excel uploads (.xlsx only, max 10 MB).
 * Returns a user-facing error message, or null when the file may be sent.
 * This only helps the user: the server validates the file again (NFR-18).
 */
export function validateExcelFile(file: Pick<File, 'name' | 'size' | 'type'>): string | null {
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    return 'Only .xlsx files are accepted.';
  }
  // Browsers may report an empty type; only reject a type that is known and wrong.
  if (file.type && file.type !== EXCEL_MIME_TYPE) {
    return 'Only .xlsx files are accepted.';
  }
  if (file.size === 0) {
    return 'The file is empty.';
  }
  if (file.size > MAX_EXCEL_FILE_BYTES) {
    return 'The file is larger than 10 MB.';
  }
  return null;
}

const MAX_FILE_NAME_LENGTH = 120;

/**
 * Makes a download file name safe: no path separators, reserved characters or control
 * characters, no leading dots, and at most 120 characters (the extension is kept).
 * Names can contain API text, which is not validated at runtime.
 */
export function safeFileName(fileName: string): string {
  const cleaned = fileName
    .normalize('NFKC')
    // eslint-disable-next-line no-control-regex -- control characters are what we strip
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, '_')
    .trim()
    .replace(/^\.+/, '');
  if (cleaned.length <= MAX_FILE_NAME_LENGTH) return cleaned || 'download';
  const dot = cleaned.lastIndexOf('.');
  const ext = dot > 0 && cleaned.length - dot <= 10 ? cleaned.slice(dot) : '';
  return cleaned.slice(0, MAX_FILE_NAME_LENGTH - ext.length) + ext;
}

/** Saves a downloaded Blob (Excel/PDF export, template) using a temporary object URL. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeFileName(fileName);
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoke on the next tick so the download can start.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
