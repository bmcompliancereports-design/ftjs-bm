import {
  OCR_JSON_SCHEMA,
  type PagesContext,
  formatGeminiError,
  getGeminiClient,
  jsonResponse,
  readJsonBody,
  resolveModel,
  validateOcrPayload,
} from '../../_shared/geminiProxy';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  try {
    const body = await readJsonBody(context.request);
    const validation = validateOcrPayload(body);
    if (!validation.ok) {
      return jsonResponse({ error: validation.error }, validation.status);
    }

    const { imageBase64, mimeType, reportingMonth, reportingYear, model } = validation.data;
    const ai = getGeminiClient(context.env.GEMINI_API_KEY);
    const targetModel = resolveModel(model, context.env.GEMINI_MODEL);

    const prompt = [
      `You are an expert Philippine Barangay Records OCR extractor for Barangay Batong Malake, Los Baños, Laguna (RA 11261 First Time Jobseekers Act).`,
      `Reporting Period: ${reportingMonth} ${reportingYear}.`,
      `Extract all applicant details from this Applicant Information Data Sheet photo into strict JSON:`,
      `- Convert lastName, firstName, middleName, and course to UPPERCASE while STRICTLY preserving Filipino/Spanish diacritics like Ñ (e.g., VEREÑA, FANDIÑO, CHRISTIAÑEL, BAÑOS).`,
      `- Never drop or flatten Ñ to N.`,
      `- middleName and course may be empty string "" if absent or blank on the form.`,
      `- Split Date of Birth into dobMonth (full uppercase English month name e.g. MAY, DECEMBER), dobDate (day number 1-31), and dobYear (4 digits).`,
      `- sex must be "M" or "F".`,
      `- educationalLevel must be "ELEM_HS" (Elementary, Junior High, Senior High, High School) or "COLLEGE" (College level, College graduate, Bachelor's degree, Vocational/Tech-Voc/University).`,
      `- osy (Out of School Youth) must be "YES" or "NO". Default to "NO" unless explicitly indicated as Out of School Youth.`,
      `- Also extract home address and contactInfo (mobile/email) for internal barangay filing.`,
      `- Rate overallConfidence (0-100) honestly and list any uncertain/handwritten/smudged fields in lowConfidenceFields.`,
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: targetModel,
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: imageBase64,
        },
        {
          type: 'text',
          text: prompt,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: OCR_JSON_SCHEMA,
      },
      generation_config: {
        thinking_level: targetModel === 'gemini-3.5-flash-lite' ? 'minimal' : 'low',
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return jsonResponse({ error: 'Returned an empty form extraction response.' }, 502);
    }
    const parsed = JSON.parse(rawText);
    return jsonResponse({ data: parsed, modelUsed: targetModel });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    return jsonResponse({ error: message }, status);
  }
}
