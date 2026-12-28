import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  base64ToUint8Array,
  extractOfficeXmlText,
  formatGeminiError,
  resolveModel,
  validateAssistPayload,
  validateDocumentPayload,
  validateOcrPayload,
} from '../../functions/_shared/geminiProxy';

test('resolveModel honors safe env override and rejects invalid strings', () => {
  assert.equal(resolveModel(undefined, undefined), 'gemini-helium');
  assert.equal(resolveModel('gemini-3.5-flash-lite', undefined), 'gemini-3.5-flash-lite');
  assert.equal(resolveModel('gemini-helium', 'gemini-3.5-flash-lite'), 'gemini-3.5-flash-lite');
  assert.equal(resolveModel(undefined, 'bad/model/../inject'), 'gemini-helium');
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

test('formatGeminiError returns safe, friendly status codes for missing key and rate limits', () => {
  const missing = formatGeminiError(new Error('GEMINI_API_KEY is not configured on the server.'));
  assert.equal(missing.status, 503);
  assert.match(missing.message, /Cloudflare Pages/);

  const quota = formatGeminiError(new Error('429 RESOURCE_EXHAUSTED'));
  assert.equal(quota.status, 429);
  assert.match(quota.message, /Free-tier/i);
});
