import { jsonResponse } from '../_shared/geminiProxy';

export async function onRequestGet(): Promise<Response> {
  return jsonResponse({ ok: true, runtime: 'cloudflare-pages' });
}
