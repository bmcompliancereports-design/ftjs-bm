import { GoogleGenAI } from '@google/genai';
import JSZip from 'jszip';

export interface PagesEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

export interface PagesContext<Env = PagesEnv> {
  request: Request;
  env: Env;
  params: Record<string, string | string[]>;
}

export const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash-lite';

const SAFE_MODEL_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/i;

export function resolveModel(envModel?: string): string {
  const configuredEnv = typeof envModel === 'string' ? envModel.trim() : '';
  if (configuredEnv && SAFE_MODEL_RE.test(configuredEnv)) {
    return configuredEnv;
  }
  return DEFAULT_GEMINI_MODEL;
}

export function getGeminiClient(apiKey?: string): GoogleGenAI {
  const trimmed = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!trimmed) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({ apiKey: trimmed });
}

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

export function formatGeminiError(
  err: unknown,
  modelName?: string
): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  const errStatus =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : undefined;

  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 503,
      message:
        'Server Gemini API key is not configured. Add GEMINI_API_KEY in Cloudflare Pages Environment Variables.',
    };
  }
  if (
    (errStatus === 404 || raw.includes('404') || lower.includes('not_found') || lower.includes('not found')) &&
    (lower.includes('model') || lower.includes('not found') || errStatus === 404)
  ) {
    const resolvedName = typeof modelName === 'string' ? modelName.trim() : '';
    return {
      status: 404,
      message: `Model '${resolvedName}' is not available — check GEMINI_MODEL in Cloudflare Pages environment variables.`,
    };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message:
        'Gemini API authentication failed. Verify your GEMINI_API_KEY in Cloudflare Pages Environment Variables.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Free-tier request limit reached for now. Please wait a moment and try again.',
    };
  }
  return {
    status: 502,
    message: `Service request failed. Please try again (${raw.slice(0, 180)}).`,
  };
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
      (mimeType.includes('wordprocessingml') && /^word\/(document|header\d+|footer\d+)\.xml$/.test(name)) ||
      (mimeType.includes('spreadsheetml') && /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(name)) ||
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

export interface ValidatedOcrPayload {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  reportingMonth: string;
  reportingYear: number;
  model?: unknown;
}

export function validateOcrPayload(
  body: Record<string, unknown> | null
): { ok: true; data: ValidatedOcrPayload } | { ok: false; status: number; error: string } {
  if (!body) {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }
  const { imageBase64, mimeType, reportingMonth, reportingYear, model } = body;
  if (typeof imageBase64 !== 'string' || imageBase64.length < 32) {
    return { ok: false, status: 400, error: 'Valid base64 image payload is required.' };
  }
  if (typeof mimeType !== 'string' || !ALLOWED_IMAGE_MIMES.has(mimeType)) {
    return { ok: false, status: 400, error: 'Unsupported image MIME type. Use JPEG, PNG, or WebP.' };
  }
  if (imageBase64.length > 20_000_000) {
    return { ok: false, status: 413, error: 'Image exceeds maximum allowed size.' };
  }
  const safeMonth = typeof reportingMonth === 'string' ? reportingMonth.slice(0, 20) : 'DECEMBER';
  const safeYear =
    typeof reportingYear === 'number' && Number.isInteger(reportingYear) && reportingYear >= 2000 && reportingYear <= 2100
      ? reportingYear
      : new Date().getFullYear();

  return {
    ok: true,
    data: {
      imageBase64,
      mimeType: mimeType as 'image/jpeg' | 'image/png' | 'image/webp',
      reportingMonth: safeMonth,
      reportingYear: safeYear,
      model,
    },
  };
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
  model?: unknown;
}

export function validateAssistPayload(
  body: Record<string, unknown> | null
): { ok: true; data: ValidatedAssistPayload } | { ok: false; status: number; error: string } {
  if (!body) {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }
  const { prompt, mode, contextSummary, model } = body;
  if (typeof prompt !== 'string' || !prompt.trim()) {
    return { ok: false, status: 400, error: 'Prompt is required.' };
  }
  return {
    ok: true,
    data: {
      prompt: prompt.trim().slice(0, 2000),
      mode: typeof mode === 'string' ? mode.slice(0, 40) : 'general',
      contextSummary: contextSummary ? String(contextSummary).slice(0, 20000) : '',
      model,
    },
  };
}

export const OCR_JSON_SCHEMA = {
  type: 'object',
  properties: {
    lastName: { type: 'string', description: 'Surname in UPPERCASE, strictly preserving Ñ/ñ (e.g., VEREÑA).' },
    firstName: { type: 'string', description: 'Given name(s) in UPPERCASE, strictly preserving Ñ/ñ.' },
    middleName: { type: 'string', description: 'Middle name in UPPERCASE, strictly preserving Ñ/ñ, or empty string if none.' },
    dobMonth: {
      type: 'string',
      description: 'Full uppercase English month name (JANUARY..DECEMBER) or empty string if unreadable.',
    },
    dobDate: { type: 'integer', description: 'Day of month (1-31) or 0 if unreadable.' },
    dobYear: { type: 'integer', description: '4-digit birth year (e.g., 2004) or 0 if unreadable.' },
    sex: { type: 'string', description: 'Strictly "M" for Male or "F" for Female.' },
    educationalLevel: {
      type: 'string',
      description: 'Strictly "ELEM_HS" for Elementary/High School/SHS or "COLLEGE" for College/Vocational/University.',
    },
    course: {
      type: 'string',
      description: 'Degree/Course in UPPERCASE (e.g., BS MECHANICAL ENGINEERING) or empty string if blank/not applicable.',
    },
    osy: { type: 'string', description: 'Out of School Youth status: strictly "YES" or "NO". Default to "NO" unless explicitly marked YES.' },
    address: { type: 'string', description: 'Applicant home address in Barangay Batong Malake or empty string if absent.' },
    contactInfo: { type: 'string', description: 'Mobile number or email address for internal barangay records, or empty string.' },
    overallConfidence: { type: 'integer', description: 'Overall OCR confidence percentage from 0 to 100.' },
    lowConfidenceFields: {
      type: 'array',
      items: { type: 'string' },
      description:
        'List of field names with uncertain handwriting or smudging from: lastName, firstName, middleName, dobMonth, dobDate, dobYear, sex, educationalLevel, course, osy.',
    },
    ocrNotes: {
      type: 'string',
      description: 'Brief clerk-facing note about handwriting legibility, ambiguity, or missing fields.',
    },
  },
  required: [
    'lastName',
    'firstName',
    'middleName',
    'dobMonth',
    'dobDate',
    'dobYear',
    'sex',
    'educationalLevel',
    'course',
    'osy',
    'address',
    'contactInfo',
    'overallConfidence',
    'lowConfidenceFields',
    'ocrNotes',
  ],
};

export const DOC_EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: 'Concise executive summary of the uploaded document.' },
    keyPoints: {
      type: 'array',
      items: { type: 'string' },
      description: 'Key points, totals, or compliance highlights found in the document.',
    },
    answer: { type: 'string', description: 'Direct answer to the user question if provided, otherwise key takeaways.' },
    extractedRecords: {
      type: 'array',
      description: 'Structured beneficiary rows extracted from the document if it contains a roster or applicant data.',
      items: {
        type: 'object',
        properties: {
          lastName: { type: 'string' },
          firstName: { type: 'string' },
          middleName: { type: 'string' },
          dobMonth: { type: 'string' },
          dobDate: { type: 'integer' },
          dobYear: { type: 'integer' },
          sex: { type: 'string' },
          educationalLevel: { type: 'string' },
          course: { type: 'string' },
          osy: { type: 'string' },
          address: { type: 'string' },
          contactInfo: { type: 'string' },
        },
        required: [
          'lastName',
          'firstName',
          'middleName',
          'dobMonth',
          'dobDate',
          'dobYear',
          'sex',
          'educationalLevel',
          'course',
          'osy',
          'address',
          'contactInfo',
        ],
      },
    },
  },
  required: ['summary', 'keyPoints', 'answer', 'extractedRecords'],
};
