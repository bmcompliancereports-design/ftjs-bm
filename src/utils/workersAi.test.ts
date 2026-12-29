import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  MISSING_AI_BINDING_MESSAGE,
  OCR_VISION_MODEL,
  base64ToUint8Array,
  buildImageDataUri,
  extractJsonObjectFromAnswer,
  extractOfficeXmlText,
  validateAssistPayload,
  validateDocumentPayload,
  validateOcrPayload,
} from '../../functions/_shared/workersAi';
import { onRequestPost as ocrPost } from '../../functions/api/ocr';
import { onRequestGet as healthGet } from '../../functions/api/health';

test('functions/api/ocr.ts returns HTTP 500 with clear binding message when env.AI is undefined', async () => {
  const res = await ocrPost({
    request: new Request('https://example.com/api/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageDataUri: `data:image/jpeg;base64,${'A'.repeat(64)}`,
        reportingMonth: 'DECEMBER',
        reportingYear: 2026,
      }),
    }),
    env: {},
    params: {},
  });

  assert.equal(res.status, 500);
  const body = (await res.json()) as { error: string };
  assert.equal(body.error, MISSING_AI_BINDING_MESSAGE);
  assert.equal(
    body.error,
    'AI binding missing — add a Workers AI binding named AI in Pages Settings → Functions'
  );
});

test('functions/api/ocr.ts invokes @cf/moondream/moondream3.1-9B-A2B with base64 data URI and parses JSON answer', async () => {
  const calls: Array<{ model: string; inputs: Record<string, unknown> }> = [];
  const fakeB64 = 'A'.repeat(64);
  const dataUri = `data:image/jpeg;base64,${fakeB64}`;

  const res = await ocrPost({
    request: new Request('https://example.com/api/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageDataUri: dataUri,
        reportingMonth: 'DECEMBER',
        reportingYear: 2026,
      }),
    }),
    env: {
      AI: {
        async run(model, inputs) {
          calls.push({ model, inputs });
          return {
            answer:
              '```json\n{"lastName":"VEREÑA","firstName":"JUAN","middleName":"SANTOS","dobMonth":"MAY","dobDate":14,"dobYear":2003,"sex":"M","educationalLevel":"COLLEGE","course":"BSCS","osy":"NO","address":"Purok 2","contactInfo":"09171234567","overallConfidence":96,"lowConfidenceFields":[],"ocrNotes":""}\n```',
            metrics: { tokens: 120 },
          };
        },
      },
    },
    params: {},
  });

  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, OCR_VISION_MODEL);
  assert.equal(calls[0].model, '@cf/moondream/moondream3.1-9B-A2B');
  assert.equal(calls[0].inputs.task, 'query');
  assert.equal(calls[0].inputs.image, dataUri);
  assert.equal(typeof calls[0].inputs.question, 'string');
  assert.equal(calls[0].inputs.reasoning, false);
  assert.equal(calls[0].inputs.temperature, 0.1);
  assert.equal(calls[0].inputs.max_tokens, 2048);

  const body = (await res.json()) as {
    data: { lastName: string; dobMonth: string };
    metrics: { tokens: number };
  };
  assert.equal(body.data.lastName, 'VEREÑA');
  assert.equal(body.data.dobMonth, 'MAY');
  assert.equal(body.metrics.tokens, 120);
});

test('functions/api/ocr.ts returns HTTP 422 with raw answer text when JSON parsing fails', async () => {
  const rawAnswer = 'Sorry, the form image was too blurry to extract structured fields.';

  const res = await ocrPost({
    request: new Request('https://example.com/api/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageDataUri: `data:image/jpeg;base64,${'B'.repeat(64)}`,
        reportingMonth: 'DECEMBER',
        reportingYear: 2026,
      }),
    }),
    env: {
      AI: {
        async run() {
          return { answer: rawAnswer, metrics: { tokens: 18 } };
        },
      },
    },
    params: {},
  });

  assert.equal(res.status, 422);
  const body = (await res.json()) as { error: string; rawText: string };
  assert.equal(body.rawText, rawAnswer);
  assert.match(body.error, /too blurry to extract structured fields/);
});

test('health endpoint reports Workers AI binding presence and vision model', async () => {
  const withoutBinding = await healthGet({
    request: new Request('https://example.com/api/health'),
    env: {},
    params: {},
  });
  const bodyNo = (await withoutBinding.json()) as {
    ok: boolean;
    model: string;
    aiBindingPresent: boolean;
  };
  assert.equal(bodyNo.ok, true);
  assert.equal(bodyNo.model, '@cf/moondream/moondream3.1-9B-A2B');
  assert.equal(bodyNo.aiBindingPresent, false);

  const withBinding = await healthGet({
    request: new Request('https://example.com/api/health'),
    env: { AI: { async run() { return {}; } } },
    params: {},
  });
  const bodyYes = (await withBinding.json()) as {
    ok: boolean;
    model: string;
    aiBindingPresent: boolean;
  };
  assert.equal(bodyYes.ok, true);
  assert.equal(bodyYes.aiBindingPresent, true);
});

test('buildImageDataUri and validateOcrPayload enforce valid base64 image data URIs', () => {
  const bad = buildImageDataUri('not-a-data-uri', undefined, undefined);
  assert.equal(bad.ok, false);

  const fromRaw = buildImageDataUri(undefined, 'C'.repeat(64), 'image/jpeg');
  assert.equal(fromRaw.ok, true);
  if (fromRaw.ok) {
    assert.equal(fromRaw.dataUri, `data:image/jpeg;base64,${'C'.repeat(64)}`);
  }

  const badMime = validateOcrPayload({
    imageBase64: 'A'.repeat(64),
    mimeType: 'text/html',
  });
  assert.equal(badMime.ok, false);
});

test('extractJsonObjectFromAnswer handles prose-wrapped JSON and rejects non-JSON', () => {
  const wrapped = extractJsonObjectFromAnswer(
    'Here is the extracted data:\n{"lastName":"CRUZ","firstName":"ANA"}\nDone.'
  );
  assert.equal(wrapped.ok, true);
  if (wrapped.ok) {
    assert.equal(wrapped.data.lastName, 'CRUZ');
  }

  const broken = extractJsonObjectFromAnswer('No JSON object here at all');
  assert.equal(broken.ok, false);
});

test('validateDocumentPayload, validateAssistPayload, and extractOfficeXmlText work cleanly', async () => {
  const badDoc = validateDocumentPayload({
    fileBase64: 'A'.repeat(64),
    mimeType: 'application/x-msdownload',
  });
  assert.equal(badDoc.ok, false);

  const emptyAssist = validateAssistPayload({ prompt: '   ' });
  assert.equal(emptyAssist.ok, false);

  const zip = new JSZip();
  zip.file(
    'word/document.xml',
    '<w:document><w:body><w:p><w:r><w:t>VEREÑA, JOHN MICHAEL</w:t></w:r></w:p></w:body></w:document>'
  );
  const b64 = await zip.generateAsync({ type: 'base64' });
  assert.ok(base64ToUint8Array(b64).length > 0);
  const text = await extractOfficeXmlText(
    b64,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
  assert.match(text, /VEREÑA, JOHN MICHAEL/);
});
