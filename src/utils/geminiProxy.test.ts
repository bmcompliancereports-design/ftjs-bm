import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  DEFAULT_GEMINI_MODEL,
  base64ToUint8Array,
  extractOfficeXmlText,
  formatGeminiError,
  resolveModel,
  validateAssistPayload,
  validateDocumentPayload,
  validateOcrPayload,
} from '../../functions/_shared/geminiProxy';
import { onRequestGet as healthGet } from '../../functions/api/health';

test('resolveModel reads env.GEMINI_MODEL with fallback to gemini-2.5-flash-lite and rejects unsafe strings', () => {
  assert.equal(DEFAULT_GEMINI_MODEL, 'gemini-2.5-flash-lite');
  assert.equal(resolveModel(undefined), 'gemini-2.5-flash-lite');
  assert.equal(resolveModel('   '), 'gemini-2.5-flash-lite');
  assert.equal(resolveModel('gemini-2.5-flash'), 'gemini-2.5-flash');
  assert.equal(resolveModel('bad/model/../inject'), 'gemini-2.5-flash-lite');
});

test('health endpoint returns ok, resolved model, and keyPresent boolean', async () => {
  const resWithEnv = await healthGet({
    request: new Request('https://example.com/api/health'),
    env: { GEMINI_MODEL: 'gemini-2.5-flash', GEMINI_API_KEY: 'secret-test-key' },
    params: {},
  });
  assert.equal(resWithEnv.status, 200);
  const bodyWithEnv = (await resWithEnv.json()) as {
    ok: boolean;
    model: string;
    configuredModel: string | null;
    keyPresent: boolean;
  };
  assert.equal(bodyWithEnv.ok, true);
  assert.equal(bodyWithEnv.model, 'gemini-2.5-flash');
  assert.equal(bodyWithEnv.configuredModel, 'gemini-2.5-flash');
  assert.equal(bodyWithEnv.keyPresent, true);

  const resDefault = await healthGet({
    request: new Request('https://example.com/api/health'),
    env: {},
    params: {},
  });
  const bodyDefault = (await resDefault.json()) as {
    ok: boolean;
    model: string;
    configuredModel: string | null;
    keyPresent: boolean;
  };
  assert.equal(bodyDefault.ok, true);
  assert.equal(bodyDefault.model, 'gemini-2.5-flash-lite');
  assert.equal(bodyDefault.configuredModel, null);
  assert.equal(bodyDefault.keyPresent, false);
});

test('validateOcrPayload enforces MIME allowlist, base64 presence, and size cap', () => {
  const missing = validateOcrPayload(null);
  assert.equal(missing.ok, false);

  const badMime = validateOcrPayload({
    imageBase64: 'A'.repeat(64),
    mimeType: 'text/html',
  });
  assert.equal(badMime.ok, false);
  if (!badMime.ok) assert.equal(badMime.status, 400);

  const valid = validateOcrPayload({
    imageBase64: 'A'.repeat(64),
    mimeType: 'image/jpeg',
    reportingMonth: 'DECEMBER',
    reportingYear: 2026,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.reportingMonth, 'DECEMBER');
    assert.equal(valid.data.reportingYear, 2026);
  }
});

test('validateDocumentPayload and validateAssistPayload reject unsafe or empty payloads', () => {
  const badDoc = validateDocumentPayload({
    fileBase64: 'A'.repeat(64),
    mimeType: 'application/x-msdownload',
  });
  assert.equal(badDoc.ok, false);

  const goodDoc = validateDocumentPayload({
    fileBase64: 'A'.repeat(64),
    mimeType: 'application/pdf',
    fileName: 'FTJS_Roster.pdf',
    taskMode: 'extract_records',
  });
  assert.equal(goodDoc.ok, true);

  const emptyAssist = validateAssistPayload({ prompt: '   ' });
  assert.equal(emptyAssist.ok, false);

  const goodAssist = validateAssistPayload({
    prompt: 'Check RA 11261 eligibility rules',
    mode: 'qa',
  });
  assert.equal(goodAssist.ok, true);
});

test('base64ToUint8Array and extractOfficeXmlText work without Node Buffer', async () => {
  const zip = new JSZip();
  zip.file(
    'word/document.xml',
    '<w:document><w:body><w:p><w:r><w:t>VEREÑA, JOHN MICHAEL</w:t></w:r></w:p></w:body></w:document>'
  );
  const b64 = await zip.generateAsync({ type: 'base64' });
  const decoded = base64ToUint8Array(b64);
  assert.ok(decoded.length > 0);

  const text = await extractOfficeXmlText(
    b64,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
  assert.match(text, /VEREÑA, JOHN MICHAEL/);
});

test('formatGeminiError returns clear 404 model-not-found, 503 missing key, and 429 rate limit messages', () => {
  const missing = formatGeminiError(new Error('GEMINI_API_KEY is not configured on the server.'));
  assert.equal(missing.status, 503);
  assert.match(missing.message, /Cloudflare Pages/);

  const notFound = formatGeminiError(
    new Error('404 NOT_FOUND: models/gemini-unknown-x is not found for API version v1beta'),
    'gemini-unknown-x'
  );
  assert.equal(notFound.status, 404);
  assert.equal(
    notFound.message,
    "Model 'gemini-unknown-x' is not available — check GEMINI_MODEL in Cloudflare Pages environment variables."
  );

  const quota = formatGeminiError(new Error('429 RESOURCE_EXHAUSTED'));
  assert.equal(quota.status, 429);
  assert.match(quota.message, /Free-tier/i);
});
