import {
  MISSING_AI_BINDING_MESSAGE,
  OCR_VISION_MODEL,
  type PagesContext,
  extractJsonObjectFromAnswer,
  jsonResponse,
  readJsonBody,
  validateOcrPayload,
} from '../_shared/workersAi';

export function buildOcrExtractionQuestion(reportingMonth: string, reportingYear: number): string {
  return [
    `Extract all applicant fields from this Barangay Batong Malake (Los Baños, Laguna) RA 11261 First Time Jobseekers Applicant Information Data Sheet photo for reporting period ${reportingMonth} ${reportingYear}.`,
    `Return ONLY a single valid JSON object with no markdown fences and no extra prose, using these exact keys:`,
    `{"lastName":"","firstName":"","middleName":"","dobMonth":"","dobDate":0,"dobYear":0,"sex":"M","educationalLevel":"COLLEGE","course":"","osy":"NO","address":"","contactInfo":"","overallConfidence":90,"lowConfidenceFields":[],"ocrNotes":""}`,
    `Rules:`,
    `- Convert lastName, firstName, middleName, and course to UPPERCASE while STRICTLY preserving Filipino/Spanish Ñ (e.g., VEREÑA, FANDIÑO, BAÑOS). Never flatten Ñ to N.`,
    `- middleName and course must be "" if blank or not applicable.`,
    `- Split Date of Birth into dobMonth (full uppercase English month name e.g. MAY, DECEMBER, or "" if unreadable), dobDate (integer 1-31 or 0), and dobYear (4-digit integer or 0).`,
    `- sex must be "M" or "F".`,
    `- educationalLevel must be "ELEM_HS" (Elementary/High School/SHS/JHS) or "COLLEGE" (College/University/Vocational).`,
    `- osy (Out of School Youth) must be "YES" or "NO" (default "NO" unless explicitly marked YES).`,
    `- Include address and contactInfo (mobile/email) if present on the sheet.`,
    `- Set overallConfidence (0-100) and list uncertain field names in lowConfidenceFields.`,
  ].join('\n');
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { env, request } = context;

  if (!env?.AI) {
    return jsonResponse({ error: MISSING_AI_BINDING_MESSAGE }, 500);
  }

  try {
    const body = await readJsonBody(request);
    const validation = validateOcrPayload(body);
    if (!validation.ok) {
      return jsonResponse({ error: validation.error }, validation.status);
    }

    const { dataUri, reportingMonth, reportingYear } = validation.data;
    const question = buildOcrExtractionQuestion(reportingMonth, reportingYear);

    const res = (await env.AI.run(OCR_VISION_MODEL, {
      task: 'query',
      image: dataUri,
      question,
      reasoning: false,
      temperature: 0.1,
      max_tokens: 2048,
    })) as { answer?: unknown; metrics?: unknown };

    const rawAnswer = typeof res?.answer === 'string' ? res.answer : '';
    const extracted = extractJsonObjectFromAnswer(rawAnswer);

    if (!extracted.ok) {
      const rawText = extracted.rawText || '(empty answer)';
      return jsonResponse(
        {
          error: `Could not parse JSON from OCR output. Raw response: ${rawText}`,
          rawText,
        },
        422
      );
    }

    return jsonResponse({
      data: extracted.data,
      metrics: res?.metrics ?? null,
      modelUsed: OCR_VISION_MODEL,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return jsonResponse(
      { error: `Workers AI OCR request failed: ${message.slice(0, 240)}` },
      502
    );
  }
}
