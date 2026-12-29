import {
  MISSING_AI_BINDING_MESSAGE,
  TEXT_ANALYSIS_MODEL,
  type PagesContext,
  extractBasicPdfText,
  extractJsonObjectFromAnswer,
  extractOfficeXmlText,
  extractWorkersAiTextResponse,
  jsonResponse,
  readJsonBody,
  validateDocumentPayload,
} from '../../_shared/workersAi';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { env, request } = context;

  if (!env?.AI) {
    return jsonResponse({ error: MISSING_AI_BINDING_MESSAGE }, 500);
  }

  try {
    const body = await readJsonBody(request);
    const validation = validateDocumentPayload(body);
    if (!validation.ok) {
      return jsonResponse({ error: validation.error }, validation.status);
    }

    const { fileBase64, mimeType, fileName, question, taskMode } = validation.data;
    const extractedText =
      mimeType === 'application/pdf'
        ? extractBasicPdfText(fileBase64)
        : await extractOfficeXmlText(fileBase64, mimeType);

    if (!extractedText) {
      return jsonResponse(
        {
          error:
            'No readable text could be extracted from this file. For scanned images or image-only PDFs, upload photos via Upload Photos instead.',
        },
        422
      );
    }

    const prompt = [
      `You are a compliance document analyst for Barangay Batong Malake, Los Baños, Laguna (RA 11261 First Time Jobseekers Act).`,
      `Uploaded file: "${fileName}" (${mimeType}). Mode: ${taskMode}.`,
      question
        ? `User Question: ${question}`
        : `Summarize key points, verify any beneficiary totals or compliance details, and extract structured FTJS beneficiary rows if present.`,
      `Return ONLY a valid JSON object matching this shape (no markdown fences):`,
      `{"summary":"","keyPoints":[],"answer":"","extractedRecords":[{"lastName":"","firstName":"","middleName":"","dobMonth":"","dobDate":0,"dobYear":0,"sex":"M","educationalLevel":"COLLEGE","course":"","osy":"NO","address":"","contactInfo":""}]}`,
      `Rules:`,
      `- UPPERCASE lastName, firstName, middleName, and course while STRICTLY preserving Ñ/ñ.`,
      `- dobMonth must be full uppercase month name (JANUARY..DECEMBER), dobDate 1-31, dobYear 4-digit year.`,
      `- sex must be "M" or "F", educationalLevel must be "ELEM_HS" or "COLLEGE" (use "" for either when the document does not state it; never infer sex from a name), osy must be "YES" or "NO".`,
      `- If no beneficiary rows exist, return "extractedRecords": [].`,
      ``,
      `--- DOCUMENT CONTENT ---`,
      extractedText.slice(0, 24000),
    ].join('\n');

    const res = await env.AI.run(TEXT_ANALYSIS_MODEL, {
      messages: [
        {
          role: 'system',
          content:
            'You are a Philippine barangay RA 11261 compliance analyst. Output strictly valid JSON only.',
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.1,
      max_tokens: 2048,
    });

    const rawText = extractWorkersAiTextResponse(res);
    const extracted = extractJsonObjectFromAnswer(rawText);

    if (!extracted.ok) {
      const raw = extracted.rawText || '(empty response)';
      return jsonResponse(
        {
          error: `Could not parse JSON from document analysis. Raw response: ${raw}`,
          rawText: raw,
        },
        422
      );
    }

    return jsonResponse({ data: extracted.data, modelUsed: TEXT_ANALYSIS_MODEL });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return jsonResponse(
      { error: `Document analysis failed: ${message.slice(0, 240)}` },
      502
    );
  }
}
