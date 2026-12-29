interface Env {
  AI: Ai;
}

const MODEL = "@cf/moondream/moondream3.1-9B-A2B";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function extractJson(text: string): Record<string, unknown> | null {
  if (!text) return null;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch { return null; }
}

const upper = (v: unknown): string => (typeof v === "string" ? v.trim().toUpperCase() : "");
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

function toInt(v: unknown): number | null {
  const n = typeof v === "number" ? v : parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) ? n : null;
}

function normalize(raw: Record<string, unknown>) {
  const sexRaw = upper(raw.sex ?? raw.Sex);
  const sex = sexRaw.startsWith("M") ? "M" : sexRaw.startsWith("F") ? "F" : "";

  const eduRaw = upper(raw.educationalLevel ?? raw.education ?? "");
  const educationalLevel = /COLLEGE|BACHELOR|VOC|TECH|UNIVERS/.test(eduRaw)
    ? "COLLEGE"
    : /ELEM|ELEMENTARY|HIGH|HS|JUNIOR|SENIOR/.test(eduRaw) ? "ELEM_HS" : "";

  const osyRaw = upper(raw.osy ?? "");
  const osy = osyRaw.startsWith("Y") ? "YES" : "NO";

  const confidence = toInt(raw.overallConfidence ?? raw.confidence);
  const lowRaw = raw.lowConfidenceFields ?? raw.low_confidence_fields;
  const lowConfidenceFields = Array.isArray(lowRaw)
    ? lowRaw.filter((f): f is string => typeof f === "string") : [];

  return {
    lastName: upper(raw.lastName ?? raw.last_name),
    firstName: upper(raw.firstName ?? raw.first_name),
    middleName: upper(raw.middleName ?? raw.middle_name),
    course: upper(raw.course),
    dobMonth: upper(raw.dobMonth ?? raw.dob_month),
    dobDate: toInt(raw.dobDate ?? raw.dob_date),
    dobYear: toInt(raw.dobYear ?? raw.dob_year),
    sex,
    educationalLevel,
    osy,
    homeAddress: str(raw.homeAddress ?? raw.address),
    contactInfo: str(raw.contactInfo ?? raw.contact),
    overallConfidence: confidence === null ? 0 : Math.max(0, Math.min(100, confidence)),
    lowConfidenceFields,
  };
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.AI) {
    return jsonResponse({ error: "AI binding missing — add a Workers AI binding named AI in Pages Settings → Functions (or [ai] binding = \"AI\" in wrangler.toml)." }, 500);
  }

  let body: Record<string, unknown>;
  try { body = (await request.json()) as Record<string, unknown>; }
  catch { return jsonResponse({ error: "Request body must be JSON." }, 400); }

  const imageBase64 = body.imageBase64 ?? body.image ?? body.photo;
  if (typeof imageBase64 !== "string" || !imageBase64) {
    return jsonResponse({ error: "imageBase64 is required." }, 400);
  }

  const mimeType = typeof body.mimeType === "string" && body.mimeType.startsWith("image/")
    ? body.mimeType : "image/jpeg";

  const image = imageBase64.startsWith("data:")
    ? imageBase64 : `data:${mimeType};base64,${imageBase64}`;

  if (image.length > 8_000_000) {
    return jsonResponse({ error: "Image too large. Downscale to max 1600px / JPEG 0.8 before sending." }, 413);
  }

  const reportingMonth = str(body.reportingMonth) || "the reporting month";
  const reportingYear = str(body.reportingYear) || "the reporting year";

  const question = [
    "You are an expert Philippine Barangay Records OCR extractor for Barangay Batong Malake, Los Baños, Laguna (RA 11261 First Time Jobseekers Act).",
    `Reporting Period: ${reportingMonth} ${reportingYear}.`,
    "Extract all applicant details from this Applicant Information Data Sheet photo.",
    "Return ONLY one JSON object. No prose, no markdown fences.",
    "Keys and rules:",
    '- lastName, firstName, middleName, course: UPPERCASE, preserving Filipino/Spanish diacritics such as Ñ (e.g. VEREÑA, FANDIÑO, BAÑOS). Never flatten Ñ to N.',
    '- middleName and course may be "" if absent.',
    "- dobMonth: full uppercase English month name (e.g. MAY, DECEMBER). dobDate: day number 1-31. dobYear: 4 digits.",
    '- sex: "M" or "F".',
    '- educationalLevel: "ELEM_HS" for elementary/junior high/senior high/high school, or "COLLEGE" for college level, college graduate, bachelor, vocational/tech-voc/university.',
    '- osy: "YES" or "NO". Default "NO" unless explicitly marked Out of School Youth.',
    "- homeAddress and contactInfo: copy as written for internal barangay filing.",
    "- overallConfidence: integer 0-100, honest.",
    "- lowConfidenceFields: array of field names that were handwritten, smudged or uncertain.",
    'Use null or "" for anything blank. Do not invent values.',
  ].join("\n");

  try {
    const result = (await env.AI.run(MODEL, {
      task: "query", image, question,
      reasoning: false, temperature: 0.1, max_tokens: 2048,
    })) as { answer?: string };

    const rawText = (result?.answer ?? "").trim();
    if (!rawText) {
      return jsonResponse({ error: "Returned an empty form extraction response." }, 502);
    }

    const parsed = extractJson(rawText);
    if (!parsed) {
      return jsonResponse({ error: "Model did not return valid JSON.", raw: rawText, modelUsed: MODEL }, 422);
    }

    return jsonResponse({ data: normalize(parsed), modelUsed: MODEL });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return jsonResponse({ error: `Workers AI request failed: ${message}`, modelUsed: MODEL }, 502);
  }
};

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  return jsonResponse({ ok: Boolean(env.AI), model: MODEL, binding: env.AI ? "present" : "missing" });
};
