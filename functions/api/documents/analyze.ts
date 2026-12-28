import {
  DOC_EXTRACT_SCHEMA,
  type PagesContext,
  extractOfficeXmlText,
  formatGeminiError,
  getGeminiClient,
  jsonResponse,
  readJsonBody,
  resolveModel,
  validateDocumentPayload,
} from '../../_shared/geminiProxy';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  try {
    const body = await readJsonBody(context.request);
    const validation = validateDocumentPayload(body);
    if (!validation.ok) {
      return jsonResponse({ error: validation.error }, validation.status);
    }

    const { fileBase64, mimeType, fileName, question, taskMode } = validation.data;
    const ai = getGeminiClient(context.env.GEMINI_API_KEY);
    const targetModel = resolveModel(undefined, context.env.GEMINI_MODEL);

    const instructions = [
      `You are a compliance document analyst for Barangay Batong Malake, Los Baños, Laguna (RA 11261 First Time Jobseekers Act).`,
      `Uploaded file: "${fileName}" (${mimeType}).`,
      `Mode: ${taskMode}.`,
      question
        ? `User Question: ${question}`
        : `Summarize key points, verify any beneficiary totals or compliance details, and extract structured FTJS beneficiary rows if present.`,
      `Rules for extractedRecords:`,
      `- If the document contains a beneficiary roster, table, or list of applicants, extract EVERY row into extractedRecords.`,
      `- Auto-UPPERCASE lastName, firstName, middleName, and course while STRICTLY preserving Ñ/ñ.`,
      `- dobMonth must be full uppercase month name (JANUARY..DECEMBER), dobDate 1-31, dobYear 4-digit year.`,
      `- sex must be "M" or "F", educationalLevel must be "ELEM_HS" or "COLLEGE", osy must be "YES" or "NO".`,
      `- If the document has no applicant roster rows, return an empty extractedRecords array [].`,
      `- Ground your summary, keyPoints, and answer strictly in the uploaded file.`,
    ].join('\n');

    let interaction;
    try {
      interaction = await ai.interactions.create({
        model: targetModel,
        input: [
          {
            type: 'document',
            mime_type: mimeType as 'application/pdf',
            data: fileBase64,
          },
          {
            type: 'text',
            text: instructions,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: DOC_EXTRACT_SCHEMA,
        },
        store: false,
      });
    } catch (docErr) {
      if (mimeType !== 'application/pdf') {
        const extractedText = await extractOfficeXmlText(fileBase64, mimeType);
        if (!extractedText) {
          throw docErr;
        }
        interaction = await ai.interactions.create({
          model: targetModel,
          input: `${instructions}\n\n--- EXTRACTED DOCUMENT CONTENT ---\n${extractedText}`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: DOC_EXTRACT_SCHEMA,
          },
          store: false,
        });
      } else {
        throw docErr;
      }
    }

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return jsonResponse({ error: 'Returned an empty document analysis response.' }, 502);
    }
    const parsed = JSON.parse(rawText);
    return jsonResponse({ data: parsed, modelUsed: targetModel });
  } catch (err) {
    const { status, message } = formatGeminiError(err);
    return jsonResponse({ error: message }, status);
  }
}
