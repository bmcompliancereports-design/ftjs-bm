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

export function shouldRetryApiStatus(status: number, attempt: number): boolean {
  if (attempt >= MAX_OCR_ATTEMPTS) return false;
  if (status === 0) return true; // Network or timeout failure
  if (NON_RETRYABLE_STATUSES.has(status)) return false;
  return status === 408 || status === 429 || status >= 500;
}

export function formatModelNotFoundMessage(modelName?: string): string {
  const name = typeof modelName === 'string' ? modelName.trim() : '';
  return `Model '${name}' is not available — check GEMINI_MODEL in Cloudflare Pages environment variables.`;
}

function extractModelNameFromErrorText(text: string): string {
  const quotedModel = text.match(/Model\s+['"`]([^'"`]+)['"`]/i);
  if (quotedModel?.[1]) return quotedModel[1].trim();
  const modelsPath = text.match(/models\/([a-z0-9._-]+)/i);
  if (modelsPath?.[1]) return modelsPath[1].trim();
  return '';
}

export function normalizeModelNotFoundMessage(
  status: number,
  message: string,
  rawBody: string,
  fallbackModelName?: string
): string {
  const combined = `${message} ${rawBody}`.toLowerCase();
  const isModelNotFound =
    status === 404 &&
    (combined.includes('model not found') ||
      (combined.includes('not found') && combined.includes('model')) ||
      (combined.includes('not_found') && combined.includes('model')));

  if (!isModelNotFound) return message;
  if (message.includes('check GEMINI_MODEL in Cloudflare Pages environment variables')) {
    return message;
  }

  const detected =
    extractModelNameFromErrorText(message) ||
    extractModelNameFromErrorText(rawBody) ||
    (typeof fallbackModelName === 'string' ? fallbackModelName.trim() : '');
  return formatModelNotFoundMessage(detected);
}

export function extractErrorMessageFromBody(
  status: number,
  statusText: string,
  rawBody: string,
  parsed: unknown,
  fallbackModelName?: string
): string {
  let extracted = '';

  if (parsed && typeof parsed === 'object') {
    const record = parsed as Record<string, unknown>;
    if (typeof record.error === 'string' && record.error.trim()) {
      extracted = record.error.trim();
    } else if (typeof record.message === 'string' && record.message.trim()) {
      extracted = record.message.trim();
    } else if (record.error && typeof record.error === 'object') {
      const nested = record.error as Record<string, unknown>;
      if (typeof nested.message === 'string' && nested.message.trim()) {
        extracted = nested.message.trim();
      }
    }
  }

  if (!extracted) {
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
        extracted = plain.slice(0, 240);
      }
    }
  }

  if (!extracted) {
    extracted = statusText
      ? `HTTP ${status} ${statusText}`
      : `Server request failed (HTTP ${status}).`;
  }

  return normalizeModelNotFoundMessage(status, extracted, rawBody, fallbackModelName);
}

export async function parseApiResponse<T>(
  res: Pick<Response, 'ok' | 'status' | 'statusText' | 'text'>,
  endpoint: string,
  options?: { fallbackModelName?: string }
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
    const message = extractErrorMessageFromBody(
      status,
      statusText,
      rawBody,
      parsed,
      options?.fallbackModelName
    );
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

export async function getApiJson<T>(
  endpoint: string,
  timeoutMs = 15_000
): Promise<ApiCallResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    return await parseApiResponse<T>(res, endpoint);
  } catch (err) {
    const isAbort =
      err instanceof Error && (err.name === 'AbortError' || /abort/i.test(err.message));
    const message = isAbort
      ? 'Request timed out while contacting the server.'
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

export async function postApiJson<T>(
  endpoint: string,
  payload: unknown,
  timeoutMs = 45_000,
  options?: { fallbackModelName?: string }
): Promise<ApiCallResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    return await parseApiResponse<T>(res, endpoint, options);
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
