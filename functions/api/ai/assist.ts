import {
  type PagesContext,
  formatGeminiError,
  getGeminiClient,
  jsonResponse,
  readJsonBody,
  resolveModel,
  validateAssistPayload,
} from '../../_shared/geminiProxy';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const targetModel = resolveModel(context.env.GEMINI_MODEL);
  try {
    const body = await readJsonBody(context.request);
    const validation = validateAssistPayload(body);
    if (!validation.ok) {
      return jsonResponse({ error: validation.error }, validation.status);
    }

    const { prompt, mode, contextSummary } = validation.data;
    const ai = getGeminiClient(context.env.GEMINI_API_KEY);

    const systemInstruction = [
      `You are the RA 11261 (First Time Jobseekers Assistance Act) compliance specialist for Barangay Batong Malake, Los Baños, Laguna.`,
      `Provide concise, accurate, formal Philippine local government compliance guidance for DILG/DICT reporting.`,
      `Never invent beneficiary names or alter official statistics—rely strictly on the provided reporting summary.`,
      `Task focus: ${mode}.`,
    ].join(' ');

    const fullInput = contextSummary
      ? `CURRENT BARANGAY REPORTING DATA:\n${contextSummary}\n\nREQUEST:\n${prompt}`
      : prompt;

    const interaction = await ai.interactions.create({
      model: targetModel,
      system_instruction: systemInstruction,
      input: fullInput,
      store: false,
    });

    return jsonResponse({
      reply: interaction.output_text?.trim() || 'No response generated.',
      modelUsed: targetModel,
    });
  } catch (err) {
    const { status, message } = formatGeminiError(err, targetModel);
    return jsonResponse({ error: message }, status);
  }
}
