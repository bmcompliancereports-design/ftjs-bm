import JSZip from 'jszip';

export interface WorkersAiBinding {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>;
}

export interface PagesEnv {
  AI?: WorkersAiBinding;
}

export interface PagesContext<Env = PagesEnv> {
  request: Request;
  env: Env;
  params: Record<string, string | string[]>;
}

export const OCR_VISION_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';
export const TEXT_ANALYSIS_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';

export const MISSING_AI_BINDING_MESSAGE =
  'AI binding missing — add a Workers AI binding named AI in Pages Settings → Functions';

export const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

const DATA_URI_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i;

/**
 * Ensures image payload is formatted strictly as a base64 data URI (e.g. data:image/jpeg;base64,...),
 * never raw base64 and never a Blob.
 */
export function buildImageDataUri(
  imageDataUri: unknown,
  imageBase64: unknown,
  mimeType: unknown
): { ok: true; dataUri: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' } | { ok: false; status: number; error: string } {
  if (typeof imageDataUri === 'string' && imageDataUri.trim().length > 0) {
    const trimmed = imageDataUri.trim();
    const match = trimmed.match(DATA_URI_RE);
    if (!match) {
      return {
        ok: false,
        status: 400,
        error: 'Image must be a valid base64 data URI (data:image/jpeg;base64,...).',
      };
    }
    const normalizedMime = match[1].toLowerCase() as 'image/jpeg' | 'image/png' | 'image/webp';
    const cleanedB64 = match[2].replace(/\s+/g, '');
    if (cleanedB64.length < 32) {
      return { ok: false, status: 400, error: 'Valid base64 image data URI is required.' };
    }
    if (cleanedB64.length > 20_000_000) {
      return { ok: false, status: 413, error: 'Image exceeds maximum allowed size.' };
    }
    return {
      ok: true,
      mimeType: normalizedMime,
      dataUri: `data:${normalizedMime};base64,${cleanedB64}`,
    };
  }

  if (typeof imageBase64 !== 'string' || imageBase64.trim().length < 32) {
    return {
      ok: false,
      status: 400,
      error: 'Valid base64 image data URI is required.',
    };
  }
  const normalizedMime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : '';
  if (!ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
    return {
      ok: false,
      status: 400,
      error: 'Unsupported image MIME type. Use JPEG, PNG, or WebP.',
    };
  }
  const cleanedB64 = imageBase64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (cleanedB64.length < 32) {
    return { ok: false, status: 400, error: 'Valid base64 image payload is required.' };
  }
  if (cleanedB64.length > 20_000_000) {
    return { ok: false, status: 413, error: 'Image exceeds maximum allowed size.' };
  }

  return {
    ok: true,
    mimeType: normalizedMime as 'image/jpeg' | 'image/png' | 'image/webp',
    dataUri: `data:${normalizedMime};base64,${cleanedB64}`,
  };
}

export interface ValidatedOcrPayload {
  dataUri: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  reportingMonth: string;
  reportingYear: number;
}

export function validateOcrPayload(
  body: Record<string, unknown> | null
): { ok: true; data: ValidatedOcrPayload } | { ok: false; status: number; error: string } {
  if (!body) {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }

  const imageCheck = buildImageDataUri(
    body.imageDataUri ?? body.image,
    body.imageBase64,
    body.mimeType
  );
  if (!imageCheck.ok) {
    return imageCheck;
  }

  const safeMonth =
    typeof body.reportingMonth === 'string' && body.reportingMonth.trim()
      ? body.reportingMonth.trim().slice(0, 20)
      : 'DECEMBER';
  const safeYear =
    typeof body.reportingYear === 'number' &&
    Number.isInteger(body.reportingYear) &&
    body.reportingYear >= 2000 &&
    body.reportingYear <= 2100
      ? body.reportingYear
      : new Date().getFullYear();

  return {
    ok: true,
    data: {
      dataUri: imageCheck.dataUri,
      mimeType: imageCheck.mimeType,
      reportingMonth: safeMonth,
      reportingYear: safeYear,
    },
  };
}

/**
 * Extracts a JSON object from an LLM/VLM text answer (handling markdown fences and leading/trailing prose).
 */
export function extractJsonObjectFromAnswer(
  rawText: string
): { ok: true; data: Record<string, unknown> } | { ok: false; rawText: string } {
  const trimmed = typeof rawText === 'string' ? rawText.trim() : '';
  if (!trimmed) {
    return { ok: false, rawText: '' };
  }

  const tryParseObject = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  };

  // 1. Direct parse
  const direct = tryParseObject(trimmed);
  if (direct) return { ok: true, data: direct };

  // 2. Fenced JSON blocks (```json ... ``` or ``` ... ```)
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let fenceMatch: RegExpExecArray | null;
  while ((fenceMatch = fenceRegex.exec(trimmed)) !== null) {
    const parsed = tryParseObject(fenceMatch[1].trim());
    if (parsed) return { ok: true, data: parsed };
  }

  // 3. Scan balanced top-level `{ ... }` spans respecting JSON strings and escapes
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}' && depth > 0) {
      depth -= 1;
      if (depth === 0 && start !== -1) {
        const parsed = tryParseObject(trimmed.slice(start, i + 1));
        if (parsed) return { ok: true, data: parsed };
        start = -1;
      }
    }
  }

  return { ok: false, rawText: trimmed };
}

/**
 * Pure Web-API base64 decoder (works identically in Cloudflare Workers/Pages and Node.js without Buffer).
 */
export function base64ToUint8Array(base64Data: string): Uint8Array {
  const cleaned = base64Data.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function extractOfficeXmlText(base64Data: string, mimeType: string): Promise<string> {
  const bytes = base64ToUint8Array(base64Data);
  const zip = await JSZip.loadAsync(bytes);
  const parts: string[] = [];

  const fileNames = Object.keys(zip.files).sort();
  for (const name of fileNames) {
    const isTarget =
      (mimeType.includes('wordprocessingml') &&
        /^word\/(document|header\d+|footer\d+)\.xml$/.test(name)) ||
      (mimeType.includes('spreadsheetml') &&
        /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(name)) ||
      (mimeType.includes('presentationml') && /^ppt\/slides\/slide\d+\.xml$/.test(name));

    if (isTarget) {
      const xml = await zip.files[name].async('string');
      const stripped = xml
        .replace(/<\/(w:p|a:p|row|tr)>/g, '\n')
        .replace(/<\/(w:tc|c)>/g, ' | ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (stripped) {
        parts.push(`[${name}]\n${stripped}`);
      }
    }
  }
  return parts.join('\n\n').slice(0, 80000);
}

/**
 * Best-effort printable text extractor for text-based PDFs inside Cloudflare Workers without native binaries.
 */
export function extractBasicPdfText(base64Data: string): string {
  const bytes = base64ToUint8Array(base64Data);
  const decoder = new TextDecoder('latin1');
  const raw = decoder.decode(bytes);
  const matches = raw.match(/\(([^()\\]{2,240})\)/g) ?? [];
  const cleaned = matches
    .map((m) => m.slice(1, -1).replace(/\s+/g, ' ').trim())
    .filter((s) => /[A-Za-z0-9]/.test(s))
    .join(' ');
  return cleaned.slice(0, 50000);
}

export interface ValidatedDocumentPayload {
  fileBase64: string;
  mimeType: string;
  fileName: string;
  question: string;
  taskMode: 'summarize' | 'extract_records' | 'qa';
}

export function validateDocumentPayload(
  body: Record<string, unknown> | null
): { ok: true; data: ValidatedDocumentPayload } | { ok: false; status: number; error: string } {
  if (!body) {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }
  const { fileBase64, mimeType, fileName, question, taskMode } = body;
  if (typeof fileBase64 !== 'string' || fileBase64.length < 32) {
    return { ok: false, status: 400, error: 'Valid base64 document payload is required.' };
  }
  if (typeof mimeType !== 'string' || !ALLOWED_DOC_MIMES.has(mimeType)) {
    return {
      ok: false,
      status: 400,
      error: 'Unsupported document type. Upload a .pdf, .docx, .xlsx, or .pptx file.',
    };
  }
  if (fileBase64.length > 35_000_000) {
    return { ok: false, status: 413, error: 'File exceeds the 25MB upload limit.' };
  }
  const safeFileName = typeof fileName === 'string' ? fileName.slice(0, 140) : 'document';
  const safeQuestion = typeof question === 'string' ? question.trim().slice(0, 800) : '';
  const mode: 'summarize' | 'extract_records' | 'qa' =
    taskMode === 'extract_records' || taskMode === 'qa' ? taskMode : 'summarize';

  return {
    ok: true,
    data: {
      fileBase64,
      mimeType,
      fileName: safeFileName,
      question: safeQuestion,
      taskMode: mode,
    },
  };
}

export interface ValidatedAssistPayload {
  prompt: string;
  mode: string;
  contextSummary: string;
}

export function validateAssistPayload(
  body: Record<string, unknown> | null
): { ok: true; data: ValidatedAssistPayload } | { ok: false; status: number; error: string } {
  if (!body) {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }
  const { prompt, mode, contextSummary } = body;
  if (typeof prompt !== 'string' || !prompt.trim()) {
    return { ok: false, status: 400, error: 'Prompt is required.' };
  }
  return {
    ok: true,
    data: {
      prompt: prompt.trim().slice(0, 2000),
      mode: typeof mode === 'string' ? mode.slice(0, 40) : 'general',
      contextSummary: contextSummary ? String(contextSummary).slice(0, 20000) : '',
    },
  };
}

export function extractWorkersAiTextResponse(res: unknown): string {
  if (typeof res === 'string') return res.trim();
  if (res && typeof res === 'object') {
    const obj = res as Record<string, unknown>;
    if (typeof obj.response === 'string') return obj.response.trim();
    // Workers AI can return JSON answers as an already-parsed object.
    if (obj.response && typeof obj.response === 'object') return JSON.stringify(obj.response);
    if (typeof obj.answer === 'string') return obj.answer.trim();
    if (typeof obj.result === 'string') return obj.result.trim();
  }
  return '';
}
