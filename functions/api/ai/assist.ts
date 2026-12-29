import {
  MISSING_AI_BINDING_MESSAGE,
  TEXT_ANALYSIS_MODEL,
  type PagesContext,
  extractWorkersAiTextResponse,
  jsonResponse,
  readJsonBody,
  validateAssistPayload,
} from '../../_shared/workersAi';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { env, request } = context;

  if (!env?.AI) {
    return jsonResponse({ error: MISSING_AI_BINDING_MESSAGE }, 500);
  }

  try {
    const body = await readJsonBody(request);
    const validation = validateAssistPayload(body);
    if (!validation.ok) {
      return jsonResponse({ error: validation.error }, validation.status);
    }

    const { prompt, mode, contextSummary } = validation.data;
    const systemInstruction = [
      `You are the RA 11261 (First Time Jobseekers Assistance Act) compliance specialist for Barangay Batong Malake, Los Baños, Laguna.`,
      `Provide concise, accurate, formal Philippine local government compliance guidance for DILG/DICT reporting.`,
      `Never invent beneficiary names or alter official statistics—rely strictly on the provided reporting summary.`,
      `Task focus: ${mode}.`,
    ].join(' ');

    const userMessage = contextSummary
      ? `CURRENT BARANGAY REPORTING DATA:\n${contextSummary}\n\nREQUEST:\n${prompt}`
      : prompt;

    const res = await env.AI.run(TEXT_ANALYSIS_MODEL, {
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userMessage },
      ],
      temperature: 0.2,
      max_tokens: 1536,
    });

    const reply = extractWorkersAiTextResponse(res);
    return jsonResponse({
      reply: reply || 'No response generated.',
      modelUsed: TEXT_ANALYSIS_MODEL,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return jsonResponse(
      { error: `Compliance guide request failed: ${message.slice(0, 240)}` },
      502
    );
  }
}
