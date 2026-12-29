import { type PagesContext, jsonResponse, resolveModel } from '../_shared/geminiProxy';

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const configuredModel = context.env.GEMINI_MODEL?.trim() || null;
  return jsonResponse({
    ok: true,
    model: resolveModel(context.env.GEMINI_MODEL),
    configuredModel,
    keyPresent: Boolean(context.env.GEMINI_API_KEY?.trim()),
  });
}
