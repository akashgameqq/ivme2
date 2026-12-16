import type {
  CloudProviderStatus,
  NutritionEstimateResult,
  SecretStatus,
} from "@/types";

/**
 * Doğrudan (direct) mod: APK içinde sunucu olmadan, cihaz üzerinde
 * kullanıcıların Ayarlar > Secrets panelinden girdiği Gemini API anahtarı ile
 * çalışır. Anahtar yalnızca localStorage'da tutulur, hiçbir yere gönderilmez
 * (istekler doğrudan Google'a gider).
 *
 * Bu modda yalnızca Gemini kullanılabilir; OpenAI/Anthropic/Groq/ElevenLabs
 * sağlayıcıları sunucu proxy'si gerektirdiğinden desteklenmez.
 */

const STORAGE_KEY = "ivme_direct_gemini_api_key";
const API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const COACH_MODEL = "gemini-4-hydrogen";
const TTS_MODEL = "gemini-3.8-flash-lite-tts";

const MISSING_KEY_COACH =
  "GEMINI_API_KEY tanımlı değil. Lütfen Ayarlar > Secrets panelinden Gemini API anahtarını ekleyin.";
const MISSING_KEY =
  "GEMINI_API_KEY tanımlı değil. Ayarlar > Secrets panelinden Gemini API anahtarını ekleyin.";

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_MEAL_TYPES = new Set(["kahvalti", "ogle", "aksam", "ara"]);

interface CapacitorWindow {
  Capacitor?: { isNativePlatform?: () => boolean };
}

/** Sunucu yerine cihaz üzerinde Gemini çağrısı yapılıp yapılmayacağını belirler. */
export function isDirectAiMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const capacitor = (window as unknown as CapacitorWindow).Capacitor;
    if (capacitor?.isNativePlatform?.() === true) return true;
  } catch {
    // Capacitor yoksa diğer kontrollere bakılır.
  }
  const { protocol, hostname, port } = window.location;
  if (protocol === "capacitor:" || protocol === "ionic:") return true;
  // Yerel statik sunucu (https, port belirtilmemiş) da doğrudan mod sayılır.
  return protocol === "https:" && hostname === "localhost" && !port;
}

function readStoredKey(): string {
  try {
    return (window.localStorage.getItem(STORAGE_KEY) || "").trim();
  } catch {
    return "";
  }
}

function writeStoredKey(value: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    throw new Error("Anahtar kaydedilemedi.");
  }
}

function removeStoredKey(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    throw new Error("Anahtar silinemedi.");
  }
}

export function hasDirectGeminiKey(): boolean {
  return readStoredKey().length > 0;
}

function maskSecret(value: string): string {
  if (value.length <= 8) return "••••••";
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

function buildDirectSecretStatuses(): SecretStatus[] {
  const active = readStoredKey() || null;
  return [
    {
      provider: "gemini",
      configured: Boolean(active),
      source: active ? "panel" : null,
      preview: active ? maskSecret(active) : null,
    },
  ];
}

export async function fetchDirectSecretStatuses(): Promise<SecretStatus[]> {
  return buildDirectSecretStatuses();
}

export function saveDirectGeminiKey(apiKey: string): SecretStatus[] {
  const value = apiKey.trim();
  if (!value || value.length < 16 || /\s/.test(value)) {
    throw new Error("Geçerli bir Gemini API anahtarı girin (en az 16 karakter, boşluk olmadan).");
  }
  writeStoredKey(value);
  return buildDirectSecretStatuses();
}

export function deleteDirectGeminiKey(): SecretStatus[] {
  removeStoredKey();
  return buildDirectSecretStatuses();
}

/**
 * Sağlayıcı listesi sunucudan alınmış gibi döner; gemini'nin `configured`
 * değeri cihazdaki anahtar varlığına göre hesaplanır. Diğer sağlayıcılar
 * doğrudan modda yapılandırılamaz.
 */
export async function fetchDirectCloudProviders(): Promise<CloudProviderStatus[]> {
  const configured = hasDirectGeminiKey();
  return [
    {
      id: "gemini",
      label: "Google Gemini",
      model: COACH_MODEL,
      configured,
      supportsChat: true,
      supportsVision: true,
      supportsTts: true,
    },
    {
      id: "openai",
      label: "OpenAI GPT",
      model: "gpt-4o-mini",
      configured: false,
      supportsChat: true,
      supportsVision: true,
      supportsTts: false,
    },
    {
      id: "anthropic",
      label: "Anthropic Claude",
      model: "claude-3-5-haiku-latest",
      configured: false,
      supportsChat: true,
      supportsVision: true,
      supportsTts: false,
    },
    {
      id: "groq",
      label: "Groq Llama",
      model: "llama-3.3-70b-versatile",
      configured: false,
      supportsChat: true,
      supportsVision: true,
      supportsTts: false,
    },
    {
      id: "elevenlabs",
      label: "ElevenLabs Ses",
      model: "eleven_multilingual_v2",
      configured: false,
      supportsChat: false,
      supportsVision: false,
      supportsTts: true,
    },
  ];
}

function formatUpstreamError(providerLabel: string, status: number, detail: string): string {
  if (status === 401 || status === 403) {
    return `${providerLabel} API anahtarı geçersiz veya yetkisiz. Ayarlar > Secrets panelinden anahtarı kontrol edin.`;
  }
  if (status === 429) {
    return `${providerLabel} istek kotası aşıldı. Kısa süre sonra tekrar deneyin veya Ayarlar > Secrets üzerinden planı kontrol edin.`;
  }
  return `${providerLabel} servisi yanıt veremedi (${status}): ${detail.slice(0, 180)}`;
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

interface GeminiPart {
  text?: string;
  inlineData?: { data?: string };
}

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
  error?: { message?: string };
}

function extractCandidateText(data: GeminiResponse): string {
  const parts = data.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();
}

async function callGemini(
  apiKey: string,
  model: string,
  body: Record<string, unknown>,
): Promise<GeminiResponse> {
  const url = `${API_BASE}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const rawText = await res.text();
  let parsed: GeminiResponse | null = null;
  if (rawText) {
    try {
      const candidate = JSON.parse(rawText) as GeminiResponse;
      if (candidate && typeof candidate === "object") parsed = candidate;
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const detail = parsed?.error?.message || rawText || "Bilinmeyen hata";
    throw new Error(formatUpstreamError("Gemini", res.status, detail));
  }
  if (!parsed) {
    throw new Error("Gemini servisi geçersiz yanıt döndürdü.");
  }
  return parsed;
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

const COACH_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    reply: { type: "STRING" },
    suggestedAction: {
      type: "OBJECT",
      nullable: true,
      properties: {
        kind: { type: "STRING" },
        title: { type: "STRING" },
        time: { type: "STRING" },
        durationMinutes: { type: "NUMBER" },
        ml: { type: "NUMBER" },
        hours: { type: "NUMBER" },
        name: { type: "STRING" },
        mealType: { type: "STRING" },
        grams: { type: "NUMBER" },
        kcal: { type: "NUMBER" },
        protein: { type: "NUMBER" },
        carbs: { type: "NUMBER" },
        fat: { type: "NUMBER" },
      },
    },
  },
  required: ["reply"],
};

export interface DirectSuggestedAction {
  kind?: string;
  title?: string;
  time?: string;
  durationMinutes?: number;
  ml?: number;
  hours?: number;
  name?: string;
  mealType?: string;
  grams?: number;
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

export async function requestDirectCoachReply(params: {
  message: string;
  history: Array<{ role: "user" | "assistant"; text: string }>;
  contextSummary: string;
}): Promise<{
  provider: "gemini";
  model: string;
  reply: string;
  suggestedAction: DirectSuggestedAction | null;
}> {
  const apiKey = readStoredKey();
  if (!apiKey) throw new Error(MISSING_KEY_COACH);

  const message = typeof params.message === "string" ? params.message.trim() : "";
  if (!message || message.length > 2000) {
    throw new Error("Lütfen geçerli uzunlukta bir mesaj girin.");
  }

  const contextSummary = typeof params.contextSummary === "string" ? params.contextSummary.slice(0, 2500) : "";
  const history = Array.isArray(params.history) ? params.history.slice(-8) : [];
  const systemInstruction = buildCoachSystemPrompt(contextSummary);
  const historyText = history
    .filter((h) => h && typeof h.text === "string" && (h.role === "user" || h.role === "assistant"))
    .map((h) => `${h.role === "user" ? "Kullanıcı" : "Koç"}: ${h.text.slice(0, 600)}`)
    .join("\n");
  const prompt = historyText
    ? `Önceki konuşma:\n${historyText}\n\nYeni kullanıcı mesajı: ${message}`
    : message;

  let data: GeminiResponse;
  try {
    data = await withTransientRetry(() =>
      callGemini(apiKey, COACH_MODEL, {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: COACH_RESPONSE_SCHEMA,
        },
      }),
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Bilinmeyen sunucu hatası";
    throw new Error(`Koç isteği başarısız oldu: ${msg}`);
  }

  const rawText = extractCandidateText(data);
  const parsed = extractJsonObject(rawText);
  const reply = typeof parsed?.reply === "string" ? parsed.reply : rawText;
  const suggestedAction =
    parsed?.suggestedAction && typeof parsed.suggestedAction === "object" && !Array.isArray(parsed.suggestedAction)
      ? (parsed.suggestedAction as DirectSuggestedAction)
      : null;

  return {
    provider: "gemini",
    model: COACH_MODEL,
    reply: reply || "Şu an yanıt üretilemedi.",
    suggestedAction,
  };
}

const NUTRITION_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    foodName: { type: "STRING" },
    mealType: { type: "STRING" },
    grams: { type: "NUMBER" },
    kcal: { type: "NUMBER" },
    protein: { type: "NUMBER" },
    carbs: { type: "NUMBER" },
    fat: { type: "NUMBER" },
    confidence: { type: "STRING" },
    notes: { type: "STRING" },
    alternatives: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          grams: { type: "NUMBER" },
          kcal: { type: "NUMBER" },
          protein: { type: "NUMBER" },
          carbs: { type: "NUMBER" },
          fat: { type: "NUMBER" },
        },
        required: ["name", "grams", "kcal", "protein", "carbs", "fat"],
      },
    },
  },
  required: ["foodName", "mealType", "grams", "kcal", "protein", "carbs", "fat", "confidence"],
};

export async function analyzeDirectMealPhoto(params: {
  imageBase64: string;
  mimeType: string;
  note?: string;
}): Promise<NutritionEstimateResult> {
  const apiKey = readStoredKey();
  if (!apiKey) throw new Error(MISSING_KEY);

  const mimeType = typeof params.mimeType === "string" ? params.mimeType : "";
  const imageBase64 =
    typeof params.imageBase64 === "string" ? params.imageBase64.replace(/^data:[^;]+;base64,/, "") : "";
  const userNote = typeof params.note === "string" ? params.note.trim().slice(0, 300) : "";

  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new Error("Yalnızca JPEG, PNG veya WebP görselleri desteklenir.");
  }
  if (!imageBase64 || imageBase64.length > 8_000_000) {
    throw new Error("Görsel verisi geçersiz veya boyutu çok büyük (maks. 6 MB).");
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

  let data: GeminiResponse;
  try {
    data = await withTransientRetry(() =>
      callGemini(apiKey, COACH_MODEL, {
        contents: {
          parts: [
            { inlineData: { mimeType, data: imageBase64 } },
            { text: nutritionPrompt },
          ],
        },
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: NUTRITION_RESPONSE_SCHEMA,
        },
      }),
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Bilinmeyen hata";
    throw new Error(`Besin fotoğrafı analizi başarısız: ${msg}`);
  }

  const parsed = extractJsonObject(extractCandidateText(data));
  if (!parsed) {
    throw new Error("Gemini fotoğraf analizinden yapılandırılmış yanıt alınamadı.");
  }

  const result = { provider: "gemini", model: COACH_MODEL, ...parsed } as unknown as NutritionEstimateResult;
  const mealType =
    typeof result.mealType === "string" && ALLOWED_MEAL_TYPES.has(result.mealType)
      ? result.mealType
      : "ogle";

  return {
    ...result,
    mealType,
    alternatives: Array.isArray(result.alternatives) ? result.alternatives : [],
  };
}

export async function requestDirectTtsAudio(params: { text: string }): Promise<Blob> {
  const apiKey = readStoredKey();
  if (!apiKey) throw new Error(MISSING_KEY);

  const text = typeof params.text === "string" ? params.text.trim() : "";
  if (!text || text.length > 1200) {
    throw new Error("Seslendirme metni 1 ile 1200 karakter arasında olmalıdır.");
  }

  let data: GeminiResponse;
  try {
    data = await withTransientRetry(() =>
      callGemini(apiKey, TTS_MODEL, {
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
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: "Kore" },
            },
          },
        },
      }),
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Bilinmeyen TTS hatası";
    throw new Error(`Seslendirme başarısız oldu: ${msg}`);
  }

  const base64Audio = data.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error("Gemini ses verisi üretemedi.");
  }

  const binary = atob(base64Audio);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: "audio/wav" });
}
