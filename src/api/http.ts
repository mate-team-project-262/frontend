/**
 * Thin fetch wrapper for the backend. Requests go to `/api/...` and the dev server proxies them
 * to the backend (see vite.config.js); set VITE_API_BASE_URL to use another address.
 *
 * POST requests are never retried automatically (the backend has no idempotency keys: a retry
 * after a lost response could create a second room or participant).
 */
export const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api';

/** A request that has no answer after this long is given up (the server "hangs"). */
export const REQUEST_TIMEOUT_MS = 10_000;

/**
 * The timeout and, if given, the caller's own signal (TanStack Query cancels a request when the
 * page that wanted it goes away). AbortSignal.any / .timeout are missing only in old browsers:
 * there the request simply has no timeout, as before.
 */
function requestSignal(
  signal: AbortSignal | undefined,
  timeoutMs: number,
): AbortSignal | undefined {
  if (typeof AbortSignal === 'undefined' || typeof AbortSignal.timeout !== 'function')
    return signal;
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeout;
  return typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeout]) : signal;
}

/** A failed backend call: `status` 0 = the server could not be reached. */
export interface FieldError {
  field: string;
  message: string;
}

interface ApiErrorInit {
  status: number;
  code: string | null;
  message: string;
  fieldErrors?: FieldError[];
  retryAfter?: number | null;
}

export class ApiError extends Error {
  status: number;
  /** backend error code, e.g. 'NAME_TAKEN' (null for plain HTTP errors) */
  code: string | null;
  /** filled for VALIDATION_ERROR */
  fieldErrors: FieldError[];
  /** seconds from the Retry-After header of a 429 answer, else null */
  retryAfter: number | null;

  constructor({ status, code, message, fieldErrors = [], retryAfter = null }: ApiErrorInit) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.retryAfter = retryAfter;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** sent in the X-Participant-Token header */
  token?: string;
  /** extra request headers, e.g. the CSRF token of the account API */
  headers?: Record<string, string>;
  /** cancels the request (TanStack Query passes one to every query) */
  signal?: AbortSignal;
  /** for the few calls that are slow by nature (starting a room, a photo upload); default 10 s */
  timeoutMs?: number;
}

/**
 * @param path  e.g. '/rooms'
 * @returns the parsed JSON body (null for empty answers). The caller says what shape it expects.
 */
/** "60" -> 60; a missing or unreadable header -> null. */
function toSeconds(header: string | null): number | null {
  const seconds = Number(header);
  return header && Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null;
}

export async function apiRequest<T = unknown>(
  path: string,
  {
    method = 'GET',
    body,
    token,
    headers: extraHeaders,
    signal,
    timeoutMs = REQUEST_TIMEOUT_MS,
  }: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = { ...extraHeaders };
  // a file upload: the browser sets "multipart/form-data" with its boundary itself
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  if (token) headers['X-Participant-Token'] = token;

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
      signal: requestSignal(signal, timeoutMs),
    });
  } catch (error) {
    // the page that wanted the answer is gone: let TanStack Query see a cancellation
    if (signal?.aborted) throw error;
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new ApiError({ status: 0, code: 'TIMEOUT', message: 'Request timed out' });
    }
    throw new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Network error' });
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError({
      status: response.status,
      code: data?.code ?? null,
      message: data?.message ?? data?.error ?? response.statusText,
      fieldErrors: data?.fieldErrors ?? [],
      retryAfter: toSeconds(response.headers.get('Retry-After')),
    });
  }
  return data as T;
}

/**
 * A picture from the API that needs a header (the participant token): `<img src>` cannot send
 * one, so it is fetched here and shown through an object URL. 404 and other failures -> null.
 */
export async function apiImage(
  path: string,
  token: string,
  signal?: AbortSignal,
): Promise<Blob | null> {
  try {
    const response = await fetch(`${BASE_URL}${path}`, {
      headers: { 'X-Participant-Token': token },
      signal: requestSignal(signal, REQUEST_TIMEOUT_MS),
    });
    return response.ok ? await response.blob() : null;
  } catch {
    return null;
  }
}
