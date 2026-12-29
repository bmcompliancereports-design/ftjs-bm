import type { OcrQueueError } from '../types';

export const MAX_OCR_ATTEMPTS = 3;

const NON_RETRYABLE_STATUSES = new Set([400, 401, 403, 404, 405, 413, 415, 422, 503]);

export type ApiCallResult<T> =
  | {
      ok: true;
      status: number;
      data: T;
      rawBody: string;
    }
  | {
      ok: false;
      status: number;
      error: OcrQueueError;
      rawBody: string;
    };

export function shouldRetryApiStatus(
  status: number,
  attempt: number,
  message?: string
): boolean {
  if (attempt >= MAX_OCR_ATTEMPTS) return false;
  if (message && /AI binding missing/i.test(message)) return false;
  if (status === 0) return true; // Network or timeout failure
  if (NON_RETRYABLE_STATUSES.has(status)) return false;
  return status === 408 || status === 429 || status >= 500;
}

export function extractErrorMessageFromBody(
  status: number,
  statusText: string,
  rawBody: string,
  parsed: unknown
): string {
  if (parsed && typeof parsed === 'object') {
    const record = parsed as Record<string, unknown>;
    if (typeof record.error === 'string' && record.error.trim()) {
      return record.error.trim();
    }
    if (typeof record.rawText === 'string' && record.rawText.trim()) {
      return record.rawText.trim();
    }
    if (typeof record.message === 'string' && record.message.trim()) {
      return record.message.trim();
    }
    if (record.error && typeof record.error === 'object') {
      const nested = record.error as Record<string, unknown>;
      if (typeof nested.message === 'string' && nested.message.trim()) {
        return nested.message.trim();
      }
    }
  }

  const trimmed = rawBody.trim();
  if (trimmed) {
    // Strip HTML tags cleanly if a proxy or edge gateway returned an HTML error page
    const plain = trimmed
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (plain) {
      return plain.slice(0, 600);
    }
  }

  return statusText ? `HTTP ${status} ${statusText}` : `Server request failed (HTTP ${status}).`;
}

export async function parseApiResponse<T>(
  res: Pick<Response, 'ok' | 'status' | 'statusText' | 'text'>,
  endpoint: string
): Promise<ApiCallResult<T>> {
  const status = res.status;
  const statusText = res.statusText || '';
  const rawBody = await res.text();

  let parsed: unknown = null;
  let jsonValid = false;
  if (rawBody.trim().length > 0) {
    try {
      parsed = JSON.parse(rawBody);
      jsonValid = true;
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const message = extractErrorMessageFromBody(status, statusText, rawBody, parsed);
    console.error(`[API ${endpoint}] Request failed (HTTP ${status})`, {
      endpoint,
      status,
      statusText,
      body: rawBody,
      parsed,
    });
    return {
      ok: false,
      status,
      error: { status, message },
      rawBody,
    };
  }

  if (!jsonValid || parsed === null) {
    const message = `Unexpected non-JSON response from ${endpoint} (HTTP ${status}).`;
    console.error(`[API ${endpoint}] Invalid JSON response (HTTP ${status})`, {
      endpoint,
      status,
      body: rawBody,
    });
    return {
      ok: false,
      status,
      error: { status, message },
      rawBody,
    };
  }

  return {
    ok: true,
    status,
    data: parsed as T,
    rawBody,
  };
}

export function postApiJson<T>(
  endpoint: string,
  payload: unknown,
  timeoutMs?: number
): Promise<ApiCallResult<T>> {
  return postApi<T>(
    endpoint,
    { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
    timeoutMs
  );
}

/** Content-Type is deliberately not set: the browser must add the multipart boundary itself. */
export function postApiForm<T>(
  endpoint: string,
  form: FormData,
  timeoutMs?: number
): Promise<ApiCallResult<T>> {
  return postApi<T>(endpoint, { body: form }, timeoutMs);
}

async function postApi<T>(
  endpoint: string,
  init: Pick<RequestInit, 'headers' | 'body'>,
  timeoutMs = 45_000
): Promise<ApiCallResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(endpoint, {
      ...init,
      method: 'POST',
      signal: controller.signal,
    });
    return await parseApiResponse<T>(res, endpoint);
  } catch (err) {
    const isAbort =
      err instanceof Error && (err.name === 'AbortError' || /abort/i.test(err.message));
    const message = isAbort
      ? 'Request timed out while waiting for the server. Please retry.'
      : err instanceof Error && err.message
        ? err.message
        : 'Network error while contacting the server.';
    console.error(`[API ${endpoint}] Network/request failure`, {
      endpoint,
      status: 0,
      message,
      error: err,
    });
    return {
      ok: false,
      status: 0,
      error: { status: 0, message },
      rawBody: '',
    };
  } finally {
    clearTimeout(timer);
  }
}

export function formatApiErrorDisplay(error: OcrQueueError): string {
  return error.status > 0 ? `HTTP ${error.status}: ${error.message}` : error.message;
}
