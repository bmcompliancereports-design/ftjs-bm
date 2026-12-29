import { OCR_VISION_MODEL, type PagesContext, jsonResponse } from '../_shared/workersAi';

export async function onRequestGet(context: PagesContext): Promise<Response> {
  return jsonResponse({
    ok: true,
    model: OCR_VISION_MODEL,
    aiBindingPresent: Boolean(context.env?.AI),
  });
}
