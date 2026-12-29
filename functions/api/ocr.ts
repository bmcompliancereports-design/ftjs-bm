interface Env {
  AI: Ai;
}

const MODEL = "@cf/moondream/moondream3.1-9B-A2B";

const DEFAULT_FIELDS = [
  "full_name", "address", "date_of_birth", "age", "sex",
  "civil_status", "contact_number", "purpose", "date_issued",
];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function normalizeImage(input: unknown): string | null {
  if (typeof input !== "string" || !input) return null;
  const value = input.trim();
  if (value.startsWith("data:image/")) return value;
  if (/^[A-Za-z0-9+/=\s]+$/.test(value) && value.length > 100) {
    return `data:image/jpeg;base64,${value.replace(/\s/g, "")}`;
  }
  return null;
}

function extractJson(text: string): unknown | null {
  if (!text) return null;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.AI) {
    return json({ error: "AI binding missing — add a Workers AI binding named AI in Pages Settings → Functions (or [ai] binding = \"AI\" in wrangler.toml)." }, 500);
  }

  const contentType = request.headers.get("content-type") || "";
  let image: string | null = null;
  let fields: string[] = DEFAULT_FIELDS;

  try {
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as Record<string, unknown>;
      image = normalizeImage(body.image ?? body.photo ?? body.file ?? body.data);
      if (Array.isArray(body.fields) && body.fields.length) {
        fields = (body.fields as unknown[]).filter((f): f is string => typeof f === "string");
      }
    } else {
      const form = await request.formData();
      const file = form.get("image") ?? form.get("file") ?? form.get("photo");
      if (file instanceof File) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        image = `data:${file.type || "image/jpeg"};base64,${toBase64(bytes)}`;
      } else if (typeof file === "string") {
        image = normalizeImage(file);
      }
    }
  } catch {
    return json({ error: "Could not read the request body." }, 400);
  }

  if (!image) {
    return json({ error: "No image found. Send JSON { image: \"data:image/jpeg;base64,...\" } or a multipart file field named image." }, 400);
  }

  if (image.length > 8_000_000) {
    return json({ error: "Image too large. Downscale to max 1600px / JPEG 0.8 first." }, 413);
  }

  const question = [
    "This is a scanned Philippine barangay form.",
    "Read it carefully and return ONLY a single JSON object, no prose, no markdown fences.",
    `Use exactly these keys: ${fields.join(", ")}.`,
    "Use null for any field that is blank or unreadable. Do not guess values.",
  ].join(" ");

  try {
    const result = (await env.AI.run(MODEL, {
      task: "query", image, question,
      reasoning: false, temperature: 0.1, max_tokens: 2048,
    })) as { answer?: string };

    const answer = result?.answer ?? "";
    const parsed = extractJson(answer);

    if (!parsed) {
      return json({ error: "Model did not return valid JSON.", raw: answer, model: MODEL }, 422);
    }

    return json({ ok: true, data: parsed, record: parsed, result: parsed, raw: answer, model: MODEL });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: `Workers AI request failed: ${message}`, model: MODEL }, 502);
  }
};

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  return json({ ok: Boolean(env.AI), model: MODEL, binding: env.AI ? "present" : "missing" });
};
