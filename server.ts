import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash-lite';
const SAFE_MODEL_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/i;

function resolveModel(): string {
  const envModel = process.env.GEMINI_MODEL?.trim() ?? '';
  if (envModel && SAFE_MODEL_RE.test(envModel)) return envModel;
  return DEFAULT_GEMINI_MODEL;
}

function formatGeminiError(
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
      message: 'Server Gemini API key is not configured. Please check Settings > Secrets.',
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
      message: 'Gemini API authentication failed. Verify your API key in Settings > Secrets.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Gemini API rate limit reached. Please wait a moment and retry.',
    };
  }
  return {
    status: 502,
    message: `Gemini API request failed: ${raw.slice(0, 240)}`,
  };
}

async function extractOfficeXmlText(base64Data: string, mimeType: string): Promise<string> {
  const buffer = Buffer.from(base64Data, 'base64');
  const zip = await JSZip.loadAsync(buffer);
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

const OCR_JSON_SCHEMA = {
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

const DOC_EXTRACT_SCHEMA = {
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

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '45mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    const configuredModel = process.env.GEMINI_MODEL?.trim() || null;
    res.json({
      ok: true,
      model: resolveModel(),
      configuredModel,
      keyPresent: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  // 1. Gemini Vision OCR endpoint for Applicant Info Data Sheet photos
  app.post('/api/ocr/extract', async (req, res) => {
    const targetModel = resolveModel();
    try {
      const { imageBase64, mimeType, reportingMonth, reportingYear } = req.body ?? {};
      if (typeof imageBase64 !== 'string' || imageBase64.length < 32) {
        return res.status(400).json({ error: 'Valid base64 image payload is required.' });
      }
      if (typeof mimeType !== 'string' || !ALLOWED_IMAGE_MIMES.has(mimeType)) {
        return res.status(400).json({ error: 'Unsupported image MIME type. Use JPEG, PNG, or WebP.' });
      }
      if (imageBase64.length > 20_000_000) {
        return res.status(413).json({ error: 'Image exceeds maximum allowed size.' });
      }

      const safeMonth = typeof reportingMonth === 'string' ? reportingMonth.slice(0, 20) : 'DECEMBER';
      const safeYear = typeof reportingYear === 'number' ? reportingYear : new Date().getFullYear();

      const ai = getGeminiClient();

      const prompt = [
        `You are an expert Philippine Barangay Records OCR extractor for Barangay Batong Malake, Los Baños, Laguna (RA 11261 First Time Jobseekers Act).`,
        `Reporting Period: ${safeMonth} ${safeYear}.`,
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
            mime_type: mimeType as 'image/jpeg' | 'image/png' | 'image/webp',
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
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return res.status(502).json({ error: 'Gemini returned an empty OCR response.' });
      }
      const parsed = JSON.parse(rawText);
      return res.json({ data: parsed, modelUsed: targetModel });
    } catch (err) {
      const { status, message } = formatGeminiError(err, targetModel);
      return res.status(status).json({ error: message });
    }
  });

  // 2. Document & File Analysis endpoint (.pdf, .docx, .xlsx, .pptx)
  app.post('/api/documents/analyze', async (req, res) => {
    const targetModel = resolveModel();
    try {
      const { fileBase64, mimeType, fileName, question, taskMode } = req.body ?? {};
      if (typeof fileBase64 !== 'string' || fileBase64.length < 32) {
        return res.status(400).json({ error: 'Valid base64 document payload is required.' });
      }
      if (typeof mimeType !== 'string' || !ALLOWED_DOC_MIMES.has(mimeType)) {
        return res.status(400).json({
          error: 'Unsupported document type. Upload a .pdf, .docx, .xlsx, or .pptx file.',
        });
      }
      if (fileBase64.length > 35_000_000) {
        return res.status(413).json({ error: 'File exceeds the 25MB upload limit.' });
      }

      const safeFileName = typeof fileName === 'string' ? fileName.slice(0, 140) : 'document';
      const safeQuestion = typeof question === 'string' ? question.trim().slice(0, 800) : '';
      const mode = taskMode === 'extract_records' || taskMode === 'qa' ? taskMode : 'summarize';

      const ai = getGeminiClient();
      const instructions = [
        `You are a compliance document analyst for Barangay Batong Malake, Los Baños, Laguna (RA 11261 First Time Jobseekers Act).`,
        `Uploaded file: "${safeFileName}" (${mimeType}).`,
        `Mode: ${mode}.`,
        safeQuestion
          ? `User Question: ${safeQuestion}`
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
        // Fallback for OpenXML Office formats (.docx/.xlsx/.pptx) if upstream document block rejects MIME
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
        return res.status(502).json({ error: 'Gemini returned an empty analysis response.' });
      }
      const parsed = JSON.parse(rawText);
      return res.json({ data: parsed, modelUsed: targetModel });
    } catch (err) {
      const { status, message } = formatGeminiError(err, targetModel);
      return res.status(status).json({ error: message });
    }
  });

  // 3. Gemini Compliance Intelligence endpoint (audit logbook, draft DILG transmittal, Q&A)
  app.post('/api/ai/assist', async (req, res) => {
    const targetModel = resolveModel();
    try {
      const { prompt, mode, contextSummary } = req.body ?? {};
      if (typeof prompt !== 'string' || !prompt.trim()) {
        return res.status(400).json({ error: 'Prompt is required.' });
      }
      const ai = getGeminiClient();

      const systemInstruction = [
        `You are the RA 11261 (First Time Jobseekers Assistance Act) compliance specialist for Barangay Batong Malake, Los Baños, Laguna.`,
        `Provide concise, accurate, formal Philippine local government compliance guidance for DILG/DICT reporting.`,
        `Never invent beneficiary names or alter official statistics—rely strictly on the provided reporting summary.`,
        `Task focus: ${typeof mode === 'string' ? mode : 'general'}.`,
      ].join(' ');

      const fullInput = contextSummary
        ? `CURRENT BARANGAY REPORTING DATA:\n${String(contextSummary).slice(0, 20000)}\n\nREQUEST:\n${prompt.trim().slice(0, 2000)}`
        : prompt.trim().slice(0, 2000);

      const interaction = await ai.interactions.create({
        model: targetModel,
        system_instruction: systemInstruction,
        input: fullInput,
        store: false,
      });

      return res.json({
        reply: interaction.output_text?.trim() || 'No response generated.',
        modelUsed: targetModel,
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err, targetModel);
      return res.status(status).json({ error: message });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Barangay Batong Malake FTJS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
