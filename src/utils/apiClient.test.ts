import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_OCR_ATTEMPTS,
  formatApiErrorDisplay,
  parseApiResponse,
  shouldRetryApiStatus,
} from './apiClient';

test('parseApiResponse captures HTTP status, parses JSON error, and logs full body to console.error', async () => {
  const logged: unknown[][] = [];
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    logged.push(args);
  };

  try {
    const raw = JSON.stringify({ error: 'API key missing on server', detail: 'GEMINI_API_KEY' });
    const res = await parseApiResponse(
      {
        ok: false,
        status: 503,
        statusText: 'Service Unavailable',
        text: async () => raw,
      },
      '/api/ocr/extract'
    );

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.deepEqual(res.error, {
        status: 503,
        message: 'API key missing on server',
      });
      assert.equal(res.rawBody, raw);
    }
    assert.equal(logged.length, 1);
    assert.match(String(logged[0][0]), /\/api\/ocr\/extract/);
    assert.equal((logged[0][1] as { body: string }).body, raw);
  } finally {
    console.error = origError;
  }
});

test('parseApiResponse handles non-JSON HTML error bodies cleanly without throwing', async () => {
  const origError = console.error;
  console.error = () => {};
  try {
    const html = '<html><body><h1>502 Bad Gateway</h1><p>Cloudflare edge error</p></body></html>';
    const res = await parseApiResponse(
      {
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
        text: async () => html,
      },
      '/api/ocr/extract'
    );

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.error.status, 502);
      assert.match(res.error.message, /502 Bad Gateway/);
      assert.equal(formatApiErrorDisplay(res.error).startsWith('HTTP 502:'), true);
    }
  } finally {
    console.error = origError;
  }
});

test('parseApiResponse rejects HTTP 200 non-JSON HTML fallback instead of crashing', async () => {
  const origError = console.error;
  console.error = () => {};
  try {
    const res = await parseApiResponse(
      {
        ok: true,
        status: 200,
        statusText: 'OK',
        text: async () => '<!doctype html><html><body>SPA index</body></html>',
      },
      '/api/documents/analyze'
    );

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.error.status, 200);
      assert.match(res.error.message, /non-JSON/i);
    }
  } finally {
    console.error = origError;
  }
});

test('shouldRetryApiStatus enforces strict 3-attempt cap and skips non-retryable client/config errors', () => {
  assert.equal(MAX_OCR_ATTEMPTS, 3);
  // Transient errors retry only on attempt 1 and 2, never on attempt 3+
  assert.equal(shouldRetryApiStatus(500, 1), true);
  assert.equal(shouldRetryApiStatus(500, 2), true);
  assert.equal(shouldRetryApiStatus(500, 3), false);
  assert.equal(shouldRetryApiStatus(429, 2), true);
  assert.equal(shouldRetryApiStatus(429, 3), false);
  assert.equal(shouldRetryApiStatus(0, 2), true);
  assert.equal(shouldRetryApiStatus(0, 3), false);

  // Client/config errors stop immediately without silent retrying
  assert.equal(shouldRetryApiStatus(400, 1), false);
  assert.equal(shouldRetryApiStatus(403, 1), false);
  assert.equal(shouldRetryApiStatus(404, 1), false);
  assert.equal(shouldRetryApiStatus(405, 1), false);
  assert.equal(shouldRetryApiStatus(503, 1), false);
});

test('parseApiResponse surfaces clear Cloudflare GEMINI_MODEL message on 404 model not found', async () => {
  const origError = console.error;
  console.error = () => {};
  try {
    const raw = JSON.stringify({
      error: 'models/custom-missing-model is not found for API version v1beta',
    });
    const res = await parseApiResponse(
      {
        ok: false,
        status: 404,
        statusText: 'Not Found',
        text: async () => raw,
      },
      '/api/ocr/extract'
    );

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.error.status, 404);
      assert.equal(
        res.error.message,
        "Model 'custom-missing-model' is not available — check GEMINI_MODEL in Cloudflare Pages environment variables."
      );
    }

    const fallbackRes = await parseApiResponse(
      {
        ok: false,
        status: 404,
        statusText: 'Not Found',
        text: async () => JSON.stringify({ error: 'model not found' }),
      },
      '/api/ocr/extract',
      { fallbackModelName: 'env-configured-model' }
    );

    assert.equal(fallbackRes.ok, false);
    if (!fallbackRes.ok) {
      assert.equal(
        fallbackRes.error.message,
        "Model 'env-configured-model' is not available — check GEMINI_MODEL in Cloudflare Pages environment variables."
      );
    }
  } finally {
    console.error = origError;
  }
});
