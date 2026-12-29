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
    const raw = JSON.stringify({
      error: 'AI binding missing — add a Workers AI binding named AI in Pages Settings → Functions',
    });
    const res = await parseApiResponse(
      {
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        text: async () => raw,
      },
      '/api/ocr'
    );

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.deepEqual(res.error, {
        status: 500,
        message:
          'AI binding missing — add a Workers AI binding named AI in Pages Settings → Functions',
      });
      assert.equal(res.rawBody, raw);
    }
    assert.equal(logged.length, 1);
    assert.match(String(logged[0][0]), /\/api\/ocr/);
    assert.equal((logged[0][1] as { body: string }).body, raw);
  } finally {
    console.error = origError;
  }
});

test('parseApiResponse surfaces HTTP 422 rawText so the UI displays unparseable OCR output', async () => {
  const origError = console.error;
  console.error = () => {};
  try {
    const raw = JSON.stringify({
      rawText: 'Unstructured model reply: Juan Dela Cruz, born May 2002',
    });
    const res = await parseApiResponse(
      {
        ok: false,
        status: 422,
        statusText: 'Unprocessable Entity',
        text: async () => raw,
      },
      '/api/ocr'
    );

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.error.status, 422);
      assert.equal(
        res.error.message,
        'Unstructured model reply: Juan Dela Cruz, born May 2002'
      );
    }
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
      '/api/ocr'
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

test('shouldRetryApiStatus enforces strict 3-attempt cap and skips 422 / missing AI binding errors', () => {
  assert.equal(MAX_OCR_ATTEMPTS, 3);
  // Transient errors retry only on attempt 1 and 2, never on attempt 3+
  assert.equal(shouldRetryApiStatus(500, 1), true);
  assert.equal(shouldRetryApiStatus(500, 2), true);
  assert.equal(shouldRetryApiStatus(500, 3), false);
  assert.equal(shouldRetryApiStatus(429, 2), true);
  assert.equal(shouldRetryApiStatus(429, 3), false);
  assert.equal(shouldRetryApiStatus(0, 2), true);
  assert.equal(shouldRetryApiStatus(0, 3), false);

  // Missing Workers AI binding stops immediately without silent retrying
  assert.equal(
    shouldRetryApiStatus(
      500,
      1,
      'AI binding missing — add a Workers AI binding named AI in Pages Settings → Functions'
    ),
    false
  );

  // Client/parse errors stop immediately without silent retrying
  assert.equal(shouldRetryApiStatus(400, 1), false);
  assert.equal(shouldRetryApiStatus(403, 1), false);
  assert.equal(shouldRetryApiStatus(404, 1), false);
  assert.equal(shouldRetryApiStatus(422, 1), false);
  assert.equal(shouldRetryApiStatus(503, 1), false);
});
