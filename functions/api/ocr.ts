import {
  MISSING_AI_BINDING_MESSAGE,
  OCR_VISION_MODEL,
  type PagesContext,
  extractJsonObjectFromAnswer,
  jsonResponse,
  readJsonBody,
  validateOcrPayload,
} from '../_shared/workersAi';

const MAX_IMAGE_CHARS = 8_000_000;

const NO_IMAGE_MESSAGE =
  'No image found. Send a multipart file field named image, or JSON { image: "data:image/jpeg;base64,..." }.';

const OCR_SCHEMA = {
  type: 'object',
  properties: {
    lastName: { type: 'string' },
    firstName: { type: 'string' },
    middleName: { type: 'string' },
    course: { type: 'string' },
    dobMonth: { type: 'string' },
    dobDate: { type: 'integer' },
    dobYear: { type: 'integer' },
    sex: { type: 'string', enum: ['M', 'F', ''] },
    educationalLevel: { type: 'string', enum: ['ELEM_HS', 'COLLEGE', ''] },
    osy: { type: 'string', enum: ['YES', 'NO'] },
    homeAddress: { type: 'string' },
    contactInfo: { type: 'string' },
    overallConfidence: { type: 'integer' },
    lowConfidenceFields: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'lastName', 'firstName', 'middleName', 'course',
    'dobMonth', 'dobDate', 'dobYear', 'sex',
    'educationalLevel', 'osy', 'homeAddress', 'contactInfo',
    'overallConfidence', 'lowConfidenceFields',
  ],
};

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

interface OcrRequest {
  image: string; // data: URL or raw base64; '' when the request carried no image
  mimeType: unknown;
  reportingMonth: unknown;
  reportingYear: number;
}

/** Reads the body exactly once, as multipart/form-data or as JSON. Returns null if unreadable. */
async function readOcrRequest(request: Request): Promise<OcrRequest | null> {
  const contentType = (request.headers.get('content-type') ?? '').toLowerCase();

  if (contentType.includes('multipart/form-data')) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return null;
    }
    const entry = ['image', 'file', 'photo', 'images']
      .map((name) => form.get(name))
      .find((value) => (typeof value === 'string' ? value.trim() : value && value.size > 0));

    let image = '';
    let mimeType: unknown = form.get('mimeType');
    if (typeof entry === 'string') {
      image = entry.trim();
    } else if (entry) {
      image = toBase64(new Uint8Array(await entry.arrayBuffer()));
      mimeType = entry.type;
    }
    return {
      image,
      mimeType,
      reportingMonth: form.get('reportingMonth'),
      reportingYear: Number(form.get('reportingYear')),
    };
  }

  const body = await readJsonBody(request);
  if (!body) return null;
  const image = [body.image, body.imageBase64, body.photo, body.imageDataUri].find(
    (value): value is string => typeof value === 'string' && value.trim() !== ''
  );
  return {
    image: image?.trim() ?? '',
    mimeType: body.mimeType,
    reportingMonth: body.reportingMonth,
    reportingYear: Number(body.reportingYear),
  };
}

function buildPrompt(reportingMonth: string, reportingYear: number): string {
  return [
    'You are an expert Philippine Barangay Records OCR extractor for Barangay Batong Malake, Los Baños, Laguna (RA 11261 First Time Jobseekers Act).',
    `Reporting Period: ${reportingMonth} ${reportingYear}.`,
    'Read this Applicant Information Data Sheet photo and extract the applicant details.',
    'Return ONLY one JSON object with these keys: ' + OCR_SCHEMA.required.join(', ') + '.',
    'Rules:',
    '- lastName, firstName, middleName, course: UPPERCASE, preserving Filipino/Spanish diacritics such as Ñ (VEREÑA, FANDIÑO, BAÑOS). Never flatten Ñ to N.',
    '- middleName and course may be "" if absent.',
    '- dobMonth: full uppercase English month name (MAY, DECEMBER). dobDate: day number. dobYear: 4 digits.',
    '- sex: "M" or "F" only if it is marked or written on the form. If blank or unclear, use "". Never infer it from the name.',
    '- educationalLevel: "ELEM_HS" for elementary/junior high/senior high/high school; "COLLEGE" for college level, college graduate, bachelor, vocational/tech-voc/university. If blank or unclear, use "".',
    '- osy: "YES" or "NO". Default "NO" unless explicitly marked Out of School Youth.',
    '- homeAddress and contactInfo: copy as written.',
    '- overallConfidence: integer 0-100, honest.',
    '- lowConfidenceFields: names of fields you are not certain of because they are blank, unmarked, smudged or hard to read. Always list sex if neither Male nor Female is marked, and educationalLevel if no level is marked.',
    'Use "" or 0 for anything blank. Do not invent values.',
  ].join('\n');
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { env, request } = context;

  if (!env?.AI) {
    return jsonResponse({ error: MISSING_AI_BINDING_MESSAGE }, 500);
  }

  try {
    const input = await readOcrRequest(request);
    if (!input) {
      return jsonResponse({ error: 'Could not read the request body.' }, 400);
    }
    if (!input.image) {
      return jsonResponse({ error: NO_IMAGE_MESSAGE }, 400);
    }
    if (input.image.length > MAX_IMAGE_CHARS) {
      return jsonResponse(
        { error: 'Image too large. Downscale to max 1600px / JPEG 0.8 first.' },
        413
      );
    }

    const isDataUrl = /^data:/i.test(input.image);
    const validation = validateOcrPayload({
      imageDataUri: isDataUrl ? input.image : undefined,
      imageBase64: isDataUrl ? undefined : input.image,
      mimeType: input.mimeType || 'image/jpeg',
      reportingMonth: input.reportingMonth,
      reportingYear: input.reportingYear,
    });
    if (!validation.ok) {
      return jsonResponse({ error: validation.error }, validation.status);
    }

    const { dataUri, reportingMonth, reportingYear } = validation.data;
    const result = (await env.AI.run(OCR_VISION_MODEL, {
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: dataUri } },
            { type: 'text', text: buildPrompt(reportingMonth, reportingYear) },
          ],
        },
      ],
      guided_json: OCR_SCHEMA,
      max_tokens: 1024,
      temperature: 0.1,
    })) as { response?: unknown } | null;

    // Workers AI may return structured output as text or as an already-parsed object.
    const response = result?.response;
    const rawText = typeof response === 'string' ? response : JSON.stringify(response ?? '');
    const extracted = extractJsonObjectFromAnswer(rawText);
    if (!extracted.ok) {
      return jsonResponse(
        {
          error: `Could not read the form details. Model response: ${rawText.slice(0, 300)}`,
          rawText,
          modelUsed: OCR_VISION_MODEL,
        },
        422
      );
    }

    // The app's records store the address as `address`; the form schema calls it `homeAddress`.
    const data: Record<string, unknown> = {
      ...extracted.data,
      address: extracted.data.homeAddress ?? extracted.data.address,
    };
    // The model sometimes guesses these from the name. They are counted in official reports, so
    // an answer it marks as uncertain is left blank for a person to fill in.
    const uncertain = Array.isArray(data.lowConfidenceFields) ? data.lowConfidenceFields : [];
    for (const field of ['sex', 'educationalLevel']) {
      if (uncertain.includes(field)) data[field] = '';
    }
    return jsonResponse({ data, modelUsed: OCR_VISION_MODEL });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return jsonResponse(
      { error: `Workers AI OCR request failed: ${message.slice(0, 240)}`, modelUsed: OCR_VISION_MODEL },
      502
    );
  }
}
