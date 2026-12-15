import path from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import { GoogleGenAI, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

type CloudProviderId = "gemini" | "openai" | "anthropic" | "groq";
type TtsProviderId = "elevenlabs" | "gemini";

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const SAFE_VOICE_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

let cachedAi: GoogleGenAI | null = null;
let cachedAiKey: string | null = null;
let cachedTtsAi: GoogleGenAI | null = null;
let cachedTtsAiKey: string | null = null;

// --- Secrets deposu ---------------------------------------------------------
// Ayarlar > Secrets panelinden girilen anahtarlar sunucuda .secrets.json
// dosyasında saklanır. Anahtar asla tarayıcıya gönderilmez; yalnızca burada
// okunup doğrudan sağlayıcıya giden isteklerde kullanılır.
const SECRETS_FILE = path.join(__dirname, ".secrets.json");

type StoredSecrets = { gemini?: string };

let cachedSecrets: StoredSecrets | null = null;

function loadSecrets(): StoredSecrets {
  if (cachedSecrets) return cachedSecrets;
  try {
    const raw = readFileSync(SECRETS_FILE, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    cachedSecrets =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as StoredSecrets)
        : {};
  } catch {
    // Dosya yok ya da bozuksa: boş secrets.
    cachedSecrets = {};
  }
  return cachedSecrets ?? {};
}

function persistSecrets(secrets: StoredSecrets): boolean {
  cachedSecrets = secrets;
  try {
    writeFileSync(SECRETS_FILE, `${JSON.stringify(secrets, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
    return true;
  } catch (err) {
    console.error("[secrets] Anahtar dosyasına yazılamadı:", err);
    return false;
  }
}

function invalidateGeminiClients(): void {
  cachedAi = null;
  cachedAiKey = null;
  cachedTtsAi = null;
  cachedTtsAiKey = null;
}

function getEnvGeminiApiKey(): string | null {
  return (
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    process.env.API_KEY?.trim() ||
    null
  );
}

function getGeminiApiKey(): string | null {
  // Secrets panelinde kayıtlı anahtar, ortam değişkenlerini geçer.
  return loadSecrets().gemini?.trim() || getEnvGeminiApiKey();
}

function getGeminiKeySource(): "panel" | "env" | null {
  if (loadSecrets().gemini?.trim()) return "panel";
  if (getEnvGeminiApiKey()) return "env";
  return null;
}

function maskSecret(value: string): string {
  if (value.length <= 8) return "••••••";
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

function buildSecretsStatus() {
  const stored = loadSecrets().gemini?.trim() || null;
  const envKey = getEnvGeminiApiKey();
  const active = stored || envKey;
  return [
    {
      provider: "gemini",
      configured: Boolean(active),
      source: getGeminiKeySource(),
      preview: active ? maskSecret(active) : null,
    },
  ];
}

function getGeminiClient(): GoogleGenAI | null {
  const key = getGeminiApiKey();
  if (!key) return null;
  if (!cachedAi || cachedAiKey !== key) {
    cachedAiKey = key;
    cachedAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedAi;
}

function getGeminiTtsClient(): GoogleGenAI | null {
  const key = getGeminiApiKey();
  if (!key) return null;
  if (!cachedTtsAi || cachedTtsAiKey !== key) {
    cachedTtsAiKey = key;
    cachedTtsAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedTtsAi;
}

function getProviderList() {
  return [
    {
      id: "gemini",
      label: "Google Gemini",
      model: "gemini-4-hydrogen",
      configured: Boolean(getGeminiApiKey()),
      supportsChat: true,
      supportsVision: true,
      supportsTts: true,
    },
    {
      id: "openai",
      label: "OpenAI GPT",
      model: "gpt-4o-mini",
      configured: Boolean(process.env.OPENAI_API_KEY?.trim()),
      supportsChat: true,
      supportsVision: true,
      supportsTts: false,
    },
    {
      id: "anthropic",
      label: "Anthropic Claude",
      model: "claude-3-5-haiku-latest",
      configured: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
      supportsChat: true,
      supportsVision: true,
      supportsTts: false,
    },
    {
      id: "groq",
      label: "Groq Llama",
      model: "llama-3.3-70b-versatile",
      configured: Boolean(process.env.GROQ_API_KEY?.trim()),
      supportsChat: true,
      supportsVision: true,
      supportsTts: false,
    },
    {
      id: "elevenlabs",
      label: "ElevenLabs Ses",
      model: "eleven_multilingual_v2",
      configured: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
      supportsChat: false,
      supportsVision: false,
      supportsTts: true,
    },
  ];
}

function buildCoachSystemPrompt(contextSummary: string): string {
  return [
    "Sen İvme uygulamasının Türkçe kişisel gelişim, alışkanlık, odak ve sağlıklı yaşam koçusun.",
    "Sakin, yargılamayan, net ve uygulanabilir yanıtlar ver. Tıbbi tanı veya tedavi iddiasında bulunma.",
    "Yanıtlarını kısa ve pratik tut (en fazla 3-5 cümle veya net maddeler).",
    "Kullanıcının günlük bağlam özeti aşağıdadır; mümkün olduğunda bu verilere dayanarak konuş:",
    contextSummary || "Günlük özet paylaşılmadı.",
    "Yanıtını mutlaka geçerli bir JSON nesnesi olarak döndür:",
    '{"reply": "Türkçe koç yanıtı", "suggestedAction": null veya {"kind": "task"|"water"|"sleep"|"meal", "title": "...", "time": "09:00", "durationMinutes": 30, "ml": 300, "hours": 7.5, "name": "...", "mealType": "ogle", "grams": 250, "kcal": 450, "protein": 30, "carbs": 40, "fat": 15}}',
  ].join("\n");
}

function extractJsonObject(rawText: string): Record<string, unknown> | null {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        const sliced = JSON.parse(cleaned.slice(start, end + 1)) as unknown;
        if (sliced && typeof sliced === "object" && !Array.isArray(sliced)) {
          return sliced as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function formatUpstreamError(providerLabel: string, status: number, detail: string): { status: number; message: string } {
  if (status === 401 || status === 403) {
    return {
      status,
      message: `${providerLabel} API anahtarı geçersiz veya yetkisiz. Ayarlar > Secrets panelinden anahtarı kontrol edin.`,
    };
  }
  if (status === 429) {
    return {
      status: 429,
      message: `${providerLabel} istek kotası aşıldı. Kısa süre sonra tekrar deneyin veya Ayarlar > Secrets üzerinden planı kontrol edin.`,
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 502,
    message: `${providerLabel} servisi yanıt veremedi (${status}): ${detail.slice(0, 180)}`,
  };
}

async function withTransientRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isTransient = msg.includes("503") || msg.includes("UNAVAILABLE") || msg.includes("500");
    if (!isTransient) throw err;
    await new Promise((resolve) => setTimeout(resolve, 900));
    return fn();
  }
}

async function runAppServer() {
  const app = express();
  app.use(express.json({ limit: "10mb" }));

  app.get("/api/ai/providers", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ providers: getProviderList() });
  });

  app.get("/api/ai/secrets", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ secrets: buildSecretsStatus() });
  });

  app.post("/api/ai/secrets", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const body = (req.body ?? {}) as { provider?: unknown; apiKey?: unknown };
    const provider = typeof body.provider === "string" ? body.provider : "";
    const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";

    if (provider !== "gemini") {
      res.status(400).json({ ok: false, error: "Desteklenmeyen sağlayıcı." });
      return;
    }
    if (apiKey.length < 16 || /\s/.test(apiKey)) {
      res.status(400).json({
        ok: false,
        error: "Geçerli bir Gemini API anahtarı girin (en az 16 karakter, boşluk olmadan).",
      });
      return;
    }

    const next: StoredSecrets = { ...loadSecrets(), gemini: apiKey };
    if (!persistSecrets(next)) {
      res.status(500).json({ ok: false, error: "Anahtar sunucuya kaydedilemedi." });
      return;
    }
    invalidateGeminiClients();
    console.log("[secrets] Gemini anahtarı Ayarlar > Secrets panelinden kaydedildi.");
    res.json({ ok: true, secrets: buildSecretsStatus() });
  });

  app.delete("/api/ai/secrets", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const provider = typeof req.query.provider === "string" ? req.query.provider : "";
    if (provider !== "gemini") {
      res.status(400).json({ ok: false, error: "Desteklenmeyen sağlayıcı." });
      return;
    }
    const next: StoredSecrets = { ...loadSecrets() };
    delete next.gemini;
    if (!persistSecrets(next)) {
      res.status(500).json({ ok: false, error: "Anahtar silinemedi." });
      return;
    }
    invalidateGeminiClients();
    console.log("[secrets] Gemini anahtarı panelden silindi.");
    res.json({ ok: true, secrets: buildSecretsStatus() });
  });

  app.post("/api/ai/coach", async (req, res) => {
    const body = (req.body ?? {}) as {
      provider?: string;
      message?: string;
      history?: Array<{ role: string; text: string }>;
      contextSummary?: string;
    };

    const provider = (body.provider || "gemini") as CloudProviderId;
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const contextSummary = typeof body.contextSummary === "string" ? body.contextSummary.slice(0, 2500) : "";
    const history = Array.isArray(body.history) ? body.history.slice(-8) : [];

    if (!message || message.length > 2000) {
      return res.status(400).json({ error: "Lütfen geçerli uzunlukta bir mesaj girin." });
    }

    const systemInstruction = buildCoachSystemPrompt(contextSummary);
    const historyText = history
      .filter((h) => h && typeof h.text === "string" && (h.role === "user" || h.role === "assistant"))
      .map((h) => `${h.role === "user" ? "Kullanıcı" : "Koç"}: ${h.text.slice(0, 600)}`)
      .join("\n");

    const prompt = historyText
      ? `Önceki konuşma:\n${historyText}\n\nYeni kullanıcı mesajı: ${message}`
      : message;

    try {
      if (provider === "gemini") {
        const ai = getGeminiClient();
        if (!ai) {
          return res.status(400).json({
            error: "GEMINI_API_KEY tanımlı değil. Lütfen Ayarlar > Secrets panelinden Gemini API anahtarını ekleyin.",
          });
        }

        const response = await withTransientRetry(() =>
          ai.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: prompt,
            config: {
              systemInstruction,
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  reply: { type: Type.STRING },
                  suggestedAction: {
                    type: Type.OBJECT,
                    nullable: true,
                    properties: {
                      kind: { type: Type.STRING },
                      title: { type: Type.STRING },
                      time: { type: Type.STRING },
                      durationMinutes: { type: Type.NUMBER },
                      ml: { type: Type.NUMBER },
                      hours: { type: Type.NUMBER },
                      name: { type: Type.STRING },
                      mealType: { type: Type.STRING },
                      grams: { type: Type.NUMBER },
                      kcal: { type: Type.NUMBER },
                      protein: { type: Type.NUMBER },
                      carbs: { type: Type.NUMBER },
                      fat: { type: Type.NUMBER },
                    },
                  },
                },
                required: ["reply"],
              },
            },
          }),
        );

        const parsed = extractJsonObject(response.text ?? "");
        const reply = typeof parsed?.reply === "string" ? parsed.reply : (response.text ?? "").trim();
        return res.json({
          provider: "gemini",
          model: "gemini-4-hydrogen",
          reply: reply || "Şu an yanıt üretilemedi.",
          suggestedAction: parsed?.suggestedAction ?? null,
        });
      }

      if (provider === "openai" || provider === "groq") {
        const isGroq = provider === "groq";
        const apiKey = (isGroq ? process.env.GROQ_API_KEY : process.env.OPENAI_API_KEY)?.trim();
        const label = isGroq ? "Groq" : "OpenAI";
        const envName = isGroq ? "GROQ_API_KEY" : "OPENAI_API_KEY";
        if (!apiKey) {
          return res.status(400).json({
            error: `${envName} tanımlı değil. Ayarlar > Secrets panelinden ${label} anahtarını ekleyebilir veya Gemini kullanabilirsiniz.`,
          });
        }
        const endpoint = isGroq
          ? "https://api.groq.com/openai/v1/chat/completions"
          : "https://api.openai.com/v1/chat/completions";
        const model = isGroq ? "llama-3.3-70b-versatile" : "gpt-4o-mini";

        const upstream = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: systemInstruction },
              { role: "user", content: prompt },
            ],
          }),
        });

        if (!upstream.ok) {
          const errText = await upstream.text();
          const formatted = formatUpstreamError(label, upstream.status, errText);
          return res.status(formatted.status).json({ error: formatted.message });
        }

        const json = (await upstream.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const raw = json.choices?.[0]?.message?.content ?? "";
        const parsed = extractJsonObject(raw);
        return res.json({
          provider,
          model,
          reply: typeof parsed?.reply === "string" ? parsed.reply : raw.trim() || "Yanıt alınamadı.",
          suggestedAction: parsed?.suggestedAction ?? null,
        });
      }

      if (provider === "anthropic") {
        const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
        if (!apiKey) {
          return res.status(400).json({
            error: "ANTHROPIC_API_KEY tanımlı değil. Ayarlar > Secrets panelinden ekleyin veya Gemini kullanın.",
          });
        }
        const model = "claude-3-5-haiku-latest";
        const upstream = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model,
            max_tokens: 700,
            system: systemInstruction,
            messages: [{ role: "user", content: prompt }],
          }),
        });

        if (!upstream.ok) {
          const errText = await upstream.text();
          const formatted = formatUpstreamError("Anthropic Claude", upstream.status, errText);
          return res.status(formatted.status).json({ error: formatted.message });
        }

        const json = (await upstream.json()) as {
          content?: Array<{ type?: string; text?: string }>;
        };
        const raw = json.content?.find((c) => c.type === "text")?.text ?? "";
        const parsed = extractJsonObject(raw);
        return res.json({
          provider: "anthropic",
          model,
          reply: typeof parsed?.reply === "string" ? parsed.reply : raw.trim() || "Yanıt alınamadı.",
          suggestedAction: parsed?.suggestedAction ?? null,
        });
      }

      return res.status(400).json({ error: "Desteklenmeyen yapay zeka sağlayıcısı." });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Bilinmeyen sunucu hatası";
      return res.status(502).json({ error: `Koç isteği başarısız oldu: ${msg}` });
    }
  });

  app.post("/api/nutrition/analyze", async (req, res) => {
    const body = (req.body ?? {}) as {
      provider?: string;
      imageBase64?: string;
      mimeType?: string;
      note?: string;
    };

    const provider = (body.provider || "gemini") as CloudProviderId;
    const mimeType = typeof body.mimeType === "string" ? body.mimeType : "";
    const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64.replace(/^data:[^;]+;base64,/, "") : "";
    const userNote = typeof body.note === "string" ? body.note.trim().slice(0, 300) : "";

    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return res.status(400).json({ error: "Yalnızca JPEG, PNG veya WebP görselleri desteklenir." });
    }
    if (!imageBase64 || imageBase64.length > 8_000_000) {
      return res.status(400).json({ error: "Görsel verisi geçersiz veya boyutu çok büyük (maks. 6 MB)." });
    }

    const nutritionPrompt = [
      "Bu yemek fotoğrafını incele ve Türkçe olarak yaklaşık besin değeri tahmini çıkar.",
      "Tıbbi tanı koyma. Değerler yaklaşık tahmindir; porsiyonu tabak/kase boyutuna göre tahmin et.",
      userNote ? `Kullanıcının ek notu: ${userNote}` : "",
      "Yanıtı yalnızca şu JSON yapısında döndür:",
      '{"foodName":"Türkçe yemek adı","mealType":"kahvalti"|"ogle"|"aksam"|"ara","grams":300,"kcal":480,"protein":28,"carbs":45,"fat":18,"confidence":"yuksek"|"orta"|"dusuk","notes":"Kısa porsiyon notu","alternatives":[{"name":"Alternatif eşleşme","grams":280,"kcal":430,"protein":24,"carbs":42,"fat":16}]}',
    ]
      .filter(Boolean)
      .join("\n");

    try {
      if (provider === "gemini") {
        const ai = getGeminiClient();
        if (!ai) {
          return res.status(400).json({
            error: "GEMINI_API_KEY tanımlı değil. Ayarlar > Secrets panelinden Gemini API anahtarını ekleyin.",
          });
        }

        const response = await withTransientRetry(() =>
          ai.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: {
              parts: [
                { inlineData: { mimeType, data: imageBase64 } },
                { text: nutritionPrompt },
              ],
            },
            config: {
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  foodName: { type: Type.STRING },
                  mealType: { type: Type.STRING },
                  grams: { type: Type.NUMBER },
                  kcal: { type: Type.NUMBER },
                  protein: { type: Type.NUMBER },
                  carbs: { type: Type.NUMBER },
                  fat: { type: Type.NUMBER },
                  confidence: { type: Type.STRING },
                  notes: { type: Type.STRING },
                  alternatives: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        name: { type: Type.STRING },
                        grams: { type: Type.NUMBER },
                        kcal: { type: Type.NUMBER },
                        protein: { type: Type.NUMBER },
                        carbs: { type: Type.NUMBER },
                        fat: { type: Type.NUMBER },
                      },
                      required: ["name", "grams", "kcal", "protein", "carbs", "fat"],
                    },
                  },
                },
                required: ["foodName", "mealType", "grams", "kcal", "protein", "carbs", "fat", "confidence"],
              },
            },
          }),
        );

        const parsed = extractJsonObject(response.text ?? "");
        if (!parsed) {
          return res.status(502).json({ error: "Gemini fotoğraf analizinden yapılandırılmış yanıt alınamadı." });
        }
        return res.json({ provider: "gemini", model: "gemini-4-hydrogen", ...parsed });
      }

      if (provider === "openai" || provider === "groq") {
        const isGroq = provider === "groq";
        const apiKey = (isGroq ? process.env.GROQ_API_KEY : process.env.OPENAI_API_KEY)?.trim();
        const label = isGroq ? "Groq" : "OpenAI";
        if (!apiKey) {
          return res.status(400).json({
            error: `${isGroq ? "GROQ_API_KEY" : "OPENAI_API_KEY"} tanımlı değil. Ayarlar > Secrets üzerinden ekleyin veya Gemini seçin.`,
          });
        }
        const endpoint = isGroq
          ? "https://api.groq.com/openai/v1/chat/completions"
          : "https://api.openai.com/v1/chat/completions";
        const model = isGroq ? "meta-llama/llama-4-scout-17b-16e-instruct" : "gpt-4o-mini";

        const upstream = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            response_format: { type: "json_object" },
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: nutritionPrompt },
                  {
                    type: "image_url",
                    image_url: { url: `data:${mimeType};base64,${imageBase64}` },
                  },
                ],
              },
            ],
          }),
        });

        if (!upstream.ok) {
          const errText = await upstream.text();
          const formatted = formatUpstreamError(label, upstream.status, errText);
          return res.status(formatted.status).json({ error: formatted.message });
        }

        const json = (await upstream.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const raw = json.choices?.[0]?.message?.content ?? "";
        const parsed = extractJsonObject(raw);
        if (!parsed) {
          return res.status(502).json({ error: `${label} yanıtı çözümlenemedi.` });
        }
        return res.json({ provider, model, ...parsed });
      }

      if (provider === "anthropic") {
        const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
        if (!apiKey) {
          return res.status(400).json({
            error: "ANTHROPIC_API_KEY tanımlı değil. Ayarlar > Secrets üzerinden ekleyin veya Gemini seçin.",
          });
        }
        const model = "claude-3-5-haiku-latest";
        const upstream = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model,
            max_tokens: 900,
            messages: [
              {
                role: "user",
                content: [
                  {
                    type: "image",
                    source: { type: "base64", media_type: mimeType, data: imageBase64 },
                  },
                  { type: "text", text: nutritionPrompt },
                ],
              },
            ],
          }),
        });

        if (!upstream.ok) {
          const errText = await upstream.text();
          const formatted = formatUpstreamError("Anthropic Claude", upstream.status, errText);
          return res.status(formatted.status).json({ error: formatted.message });
        }

        const json = (await upstream.json()) as {
          content?: Array<{ type?: string; text?: string }>;
        };
        const raw = json.content?.find((c) => c.type === "text")?.text ?? "";
        const parsed = extractJsonObject(raw);
        if (!parsed) {
          return res.status(502).json({ error: "Claude yanıtı çözümlenemedi." });
        }
        return res.json({ provider: "anthropic", model, ...parsed });
      }

      return res.status(400).json({ error: "Desteklenmeyen görüntü analiz sağlayıcısı." });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Bilinmeyen hata";
      return res.status(502).json({ error: `Besin fotoğrafı analizi başarısız: ${msg}` });
    }
  });

  app.post("/api/tts", async (req, res) => {
    const body = (req.body ?? {}) as {
      provider?: string;
      text?: string;
      voiceId?: string;
    };

    const provider = (body.provider || "gemini") as TtsProviderId;
    const text = typeof body.text === "string" ? body.text.trim() : "";

    if (!text || text.length > 1200) {
      return res.status(400).json({ error: "Seslendirme metni 1 ile 1200 karakter arasında olmalıdır." });
    }

    try {
      if (provider === "elevenlabs") {
        const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
        if (!apiKey) {
          return res.status(400).json({
            error: "ELEVENLABS_API_KEY tanımlı değil. Ayarlar > Secrets panelinden ekleyin veya Gemini/Tarayıcı TTS seçin.",
          });
        }
        const requestedVoice = typeof body.voiceId === "string" && body.voiceId.trim()
          ? body.voiceId.trim()
          : (process.env.ELEVENLABS_VOICE_ID?.trim() || "JBFqnCBsd6RMkjVDRZzb");

        if (!SAFE_VOICE_ID_RE.test(requestedVoice)) {
          return res.status(400).json({ error: "Geçersiz ElevenLabs ses kimliği." });
        }

        const upstream = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${requestedVoice}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "xi-api-key": apiKey,
          },
          body: JSON.stringify({
            text,
            model_id: "eleven_multilingual_v2",
          }),
        });

        if (!upstream.ok) {
          const errText = await upstream.text();
          const formatted = formatUpstreamError("ElevenLabs", upstream.status, errText);
          return res.status(formatted.status).json({ error: formatted.message });
        }

        const audioBuffer = Buffer.from(await upstream.arrayBuffer());
        res.setHeader("Content-Type", "audio/mpeg");
        return res.send(audioBuffer);
      }

      if (provider === "gemini") {
        const ttsAi = getGeminiTtsClient();
        if (!ttsAi) {
          return res.status(400).json({
            error: "GEMINI_API_KEY tanımlı değil. Ayarlar > Secrets panelinden Gemini API anahtarını ekleyin.",
          });
        }

        const response = await ttsAi.models.generateContent({
          model: "gemini-3.8-flash-lite-tts",
          contents: [
            {
              role: "user",
              parts: [
                {
                  text,
                  speechMetadata: {
                    style: "Doğal, sakin ve anlaşılır Türkçe kişisel koç sesi",
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: "Kore" },
              },
            },
          },
        });

        const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (!base64Audio) {
          return res.status(502).json({ error: "Gemini ses verisi üretemedi." });
        }

        const wavBuffer = Buffer.from(base64Audio, "base64");
        res.setHeader("Content-Type", "audio/wav");
        return res.send(wavBuffer);
      }

      return res.status(400).json({ error: "Desteklenmeyen TTS sağlayıcısı." });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Bilinmeyen TTS hatası";
      return res.status(502).json({ error: `Seslendirme başarısız oldu: ${msg}` });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[ivme] Server running on http://0.0.0.0:${PORT}`);
  });
}

runAppServer();
