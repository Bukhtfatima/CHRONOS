/**
 * The single place for HTTP calls (project rule).
 *
 * - Auth is an httpOnly cookie set by FastAPI, so every request uses `credentials: 'include'`.
 *   Tokens are never read or stored by this code.
 * - Unsafe methods send an X-CSRF-Token header read from the non-httpOnly `csrf_token` cookie.
 * - Every request times out after 15 seconds.
 * - A 401 response notifies listeners so the app can log the user out (NFR-13).
 * - Errors are mapped to generic, user-safe messages. Raw server text is never shown.
 */

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
const CSRF_COOKIE_NAME = 'csrf_token';
const CSRF_HEADER_NAME = 'X-CSRF-Token';
const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Requests are aborted after this many milliseconds. */
export const REQUEST_TIMEOUT_MS = 15_000;

export const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.';
export const NETWORK_ERROR_MESSAGE = 'Cannot reach the server. Check your connection.';
export const TIMEOUT_ERROR_MESSAGE = 'The server took too long to respond. Please try again.';

const STATUS_MESSAGES: Record<number, string> = {
  400: 'Please check the information you entered and try again.',
  401: 'Your session has ended. Please sign in again.',
  403: 'You do not have permission to do that.',
  404: 'We could not find what you were looking for.',
  409: 'This change conflicts with existing data.',
  413: 'The file is too large.',
  415: 'This file type is not supported.',
  422: 'Please check the information you entered and try again.',
  429: 'Too many requests. Please wait a moment and try again.',
};

export type ApiErrorCode = 'HTTP' | 'NETWORK' | 'TIMEOUT';

/** Error thrown for any failed request. `message` is always safe to show to users. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  /** Raw response body for programmatic use (e.g. field errors). Never render it directly. */
  readonly body: unknown;

  constructor(status: number, body: unknown, message?: string, code: ApiErrorCode = 'HTTP') {
    super(message ?? STATUS_MESSAGES[status] ?? GENERIC_ERROR_MESSAGE);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

/** True when the error is an ApiError with the given HTTP status. */
export function isApiError(error: unknown, status?: number): error is ApiError {
  return error instanceof ApiError && (status === undefined || error.status === status);
}

type UnauthorizedListener = () => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

/** Subscribe to 401 responses. Returns an unsubscribe function. */
export function onUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

/** Reads a cookie value by name. Exported for tests. */
export function readCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const prefix = `${name}=`;
  const match = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  if (!match) return undefined;
  const raw = match.slice(prefix.length);
  try {
    return decodeURIComponent(raw);
  } catch {
    // A malformed value (e.g. "%E0") must not block every write; the server checks the token.
    return raw;
  }
}

export type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** JSON body. Use `formData` for file uploads instead. */
  body?: unknown;
  /** Multipart body for Excel uploads (SRS 4.3.4). */
  formData?: FormData;
  query?: object;
  signal?: AbortSignal;
  /** Expect a file (Excel/PDF download) instead of JSON. */
  responseType?: 'json' | 'blob';
  /**
   * Do not fire the global "logged out" handler on 401. Used by /auth/login (wrong password)
   * and /auth/me (not signed in yet), where 401 is an expected answer.
   */
  skipUnauthorizedHandler?: boolean;
  /** Override the 15 s timeout (tests). */
  timeoutMs?: number;
}

function buildUrl(path: string, query?: object): string {
  const url = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query) as Array<[string, QueryValue]>) {
    if (value !== undefined && value !== null && value !== '') params.append(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

async function parseBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      return await response.json();
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const headers = new Headers({ Accept: 'application/json' });

  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData; // Browser sets the multipart boundary.
  } else if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(options.body);
  }

  if (UNSAFE_METHODS.has(method)) {
    const csrf = readCookie(CSRF_COOKIE_NAME);
    if (csrf) headers.set(CSRF_HEADER_NAME, csrf);
  }

  // Timeout + caller cancellation (e.g. TanStack Query unmounts) share one controller.
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? REQUEST_TIMEOUT_MS);
  const onCallerAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener('abort', onCallerAbort, { once: true });
  }

  try {
    let response: Response;
    try {
      response = await fetch(buildUrl(path, options.query), {
        method,
        headers,
        body,
        credentials: 'include',
        signal: controller.signal,
      });
    } catch (error) {
      if (timedOut) throw new ApiError(0, undefined, TIMEOUT_ERROR_MESSAGE, 'TIMEOUT');
      if (options.signal?.aborted) throw error; // Cancelled by the caller: let it propagate.
      throw new ApiError(0, undefined, NETWORK_ERROR_MESSAGE, 'NETWORK');
    }

    if (response.status === 401 && !options.skipUnauthorizedHandler) {
      unauthorizedListeners.forEach((listener) => listener());
    }

    if (!response.ok) {
      throw new ApiError(response.status, await parseBody(response));
    }

    if (options.responseType === 'blob') {
      return (await response.blob()) as T;
    }
    return (await parseBody(response)) as T;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onCallerAbort);
  }
}

/**
 * Uploads are allowed longer than normal requests: a 10 MB workbook (NFR-18) on a slow
 * connection can take more than 15 seconds to send.
 */
export const UPLOAD_TIMEOUT_MS = 120_000;

export interface UploadOptions {
  /** Called with 0–100 while the file is being sent. */
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
}

function parseText(text: string, contentType: string | null): unknown {
  if (!text || !contentType?.includes('application/json')) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * Multipart POST with upload progress. `fetch` cannot report upload progress, so this uses
 * XMLHttpRequest with the same rules as apiRequest: cookies (withCredentials), CSRF header,
 * timeout, global 401 handling and user-safe errors.
 */
export function uploadWithProgress<T>(
  path: string,
  formData: FormData,
  options: UploadOptions = {},
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new DOMException('Upload cancelled', 'AbortError'));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open('POST', buildUrl(path));
    xhr.withCredentials = true;
    xhr.timeout = options.timeoutMs ?? UPLOAD_TIMEOUT_MS;
    xhr.setRequestHeader('Accept', 'application/json');
    const csrf = readCookie(CSRF_COOKIE_NAME);
    if (csrf) xhr.setRequestHeader(CSRF_HEADER_NAME, csrf);

    const onAbortSignal = () => xhr.abort();
    options.signal?.addEventListener('abort', onAbortSignal, { once: true });
    const cleanup = () => options.signal?.removeEventListener('abort', onAbortSignal);

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && event.total > 0) {
        options.onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    });

    xhr.addEventListener('load', () => {
      cleanup();
      const body = parseText(xhr.responseText, xhr.getResponseHeader('content-type'));
      if (xhr.status === 401) unauthorizedListeners.forEach((listener) => listener());
      if (xhr.status >= 200 && xhr.status < 300) {
        options.onProgress?.(100);
        resolve(body as T);
      } else {
        reject(new ApiError(xhr.status, body));
      }
    });
    xhr.addEventListener('error', () => {
      cleanup();
      reject(new ApiError(0, undefined, NETWORK_ERROR_MESSAGE, 'NETWORK'));
    });
    xhr.addEventListener('timeout', () => {
      cleanup();
      reject(new ApiError(0, undefined, TIMEOUT_ERROR_MESSAGE, 'TIMEOUT'));
    });
    xhr.addEventListener('abort', () => {
      cleanup();
      reject(new DOMException('Upload cancelled', 'AbortError'));
    });

    options.onProgress?.(0);
    xhr.send(formData);
  });
}

type NoBody = Omit<RequestOptions, 'method' | 'body' | 'formData'>;
type WithBody = Omit<RequestOptions, 'method' | 'body'>;

/** Convenience helpers. */
export const api = {
  get: <T>(path: string, options?: NoBody) => apiRequest<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: WithBody) =>
    apiRequest<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, options?: WithBody) =>
    apiRequest<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, options?: WithBody) =>
    apiRequest<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T>(path: string, options?: NoBody) =>
    apiRequest<T>(path, { ...options, method: 'DELETE' }),
  upload: <T>(path: string, formData: FormData, options?: Omit<RequestOptions, 'method'>) =>
    apiRequest<T>(path, { ...options, method: 'POST', formData }),
};
