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
  extractWorkersAiTextResponse,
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

const OCR_ANSWER = {
  lastName: 'VEREÑA', firstName: 'JUAN', middleName: 'SANTOS', course: 'BSCS',
  dobMonth: 'MAY', dobDate: 14, dobYear: 2003, sex: 'M', educationalLevel: 'COLLEGE',
  osy: 'NO', homeAddress: 'Purok 2', contactInfo: '09171234567',
  overallConfidence: 96, lowConfidenceFields: [],
};

async function callOcr(init: RequestInit, response: unknown = JSON.stringify(OCR_ANSWER)) {
  const calls: Array<{ model: string; inputs: any }> = [];
  const res = await ocrPost({
    request: new Request('https://example.com/api/ocr', { method: 'POST', ...init }),
    env: {
      AI: {
        async run(model: string, inputs: Record<string, unknown>) {
          calls.push({ model, inputs });
          return { response };
        },
      },
    },
    params: {},
  });
  return { res, calls, body: (await res.json()) as any };
}

const jsonInit = (payload: unknown): RequestInit => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload),
});
const sentImage = (calls: Array<{ inputs: any }>) =>
  calls[0].inputs.messages[0].content[0].image_url.url;

test('ocr accepts multipart files under image, file, photo, and images', async () => {
  const bytes = new Uint8Array(100_000).map((_, i) => i % 256);
  for (const field of ['image', 'file', 'photo', 'images']) {
    const form = new FormData();
    form.append(field, new Blob([bytes], { type: 'image/jpeg' }), 'form.jpg');
    form.append('reportingMonth', 'MAY');
    form.append('reportingYear', '2025');
    const { res, calls, body } = await callOcr({ body: form });
    assert.equal(res.status, 200, field);
    assert.equal(calls[0].model, OCR_VISION_MODEL);
    assert.equal(
      sentImage(calls),
      `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`
    );
    assert.match(calls[0].inputs.messages[0].content[1].text, /MAY 2025/);
    assert.equal(body.data.lastName, 'VEREÑA');
    assert.equal(body.data.address, 'Purok 2');
  }
});

test('ocr accepts JSON data URLs and raw base64 under every supported key', async () => {
  const raw = 'A'.repeat(64);
  const dataUri = `data:image/jpeg;base64,${raw}`;
  for (const key of ['image', 'imageBase64', 'photo', 'imageDataUri']) {
    for (const value of [raw, dataUri]) {
      const { res, calls } = await callOcr(jsonInit({ [key]: value }));
      assert.equal(res.status, 200, key);
      assert.equal(sentImage(calls), dataUri);
    }
  }
});

test('ocr accepts a model response that is already a parsed object', async () => {
  const { res, body } = await callOcr(jsonInit({ image: 'A'.repeat(64) }), OCR_ANSWER);
  assert.equal(res.status, 200);
  assert.equal(body.data.firstName, 'JUAN');
});

test('ocr leaves sex and educational level blank when the model is uncertain of them', async () => {
  const { body } = await callOcr(jsonInit({ image: 'A'.repeat(64) }), {
    ...OCR_ANSWER,
    sex: 'F',
    lowConfidenceFields: ['sex', 'course'],
  });
  assert.equal(body.data.sex, '');
  assert.equal(body.data.educationalLevel, 'COLLEGE');
  assert.equal(body.data.course, 'BSCS');
});

test('ocr rejects missing, empty, unsupported, oversized, and unreadable input', async () => {
  const fileForm = (blob: Blob) => {
    const form = new FormData();
    form.append('image', blob, 'x');
    return { body: form };
  };
  const cases: Array<[RequestInit, number, RegExp]> = [
    [jsonInit({}), 400, /No image found/],
    [fileForm(new Blob([], { type: 'image/jpeg' })), 400, /No image found/],
    [fileForm(new Blob(['x'.repeat(64)], { type: 'image/heic' })), 400, /Unsupported image/],
    [jsonInit({ image: 'A'.repeat(8_000_001) }), 413, /too large/],
    [{ headers: { 'Content-Type': 'application/json' }, body: '{' }, 400, /Could not read/],
  ];
  for (const [init, status, message] of cases) {
    const { res, calls, body } = await callOcr(init);
    assert.equal(res.status, status);
    assert.match(body.error, message);
    assert.equal(calls.length, 0);
  }
});

test('ocr returns HTTP 422 with the raw answer when the model does not return JSON', async () => {
  const { res, body } = await callOcr(jsonInit({ image: 'A'.repeat(64) }), 'Too blurry to read.');
  assert.equal(res.status, 422);
  assert.equal(body.rawText, 'Too blurry to read.');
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
  assert.equal(bodyNo.model, OCR_VISION_MODEL);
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

test('extractWorkersAiTextResponse handles text and already-parsed JSON responses', () => {
  assert.equal(extractWorkersAiTextResponse({ response: ' OK ' }), 'OK');
  assert.equal(extractWorkersAiTextResponse({ response: { summary: 'x' } }), '{"summary":"x"}');
  assert.equal(extractWorkersAiTextResponse({ response: null }), '');
});
