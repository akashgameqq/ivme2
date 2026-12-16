import {
  AppState,
  CloudProviderId,
  CloudProviderStatus,
  NutritionEstimateResult,
  ParsedCommandDraft,
  SecretProviderId,
  SecretStatus,
} from "@/types";
import { addDays } from "./dateUtils";
import {
  analyzeDirectMealPhoto,
  deleteDirectGeminiKey,
  fetchDirectCloudProviders,
  fetchDirectSecretStatuses,
  isDirectAiMode,
  requestDirectCoachReply,
  requestDirectTtsAudio,
  saveDirectGeminiKey,
} from "./directGemini";

const PROVIDERS_TIMEOUT_MS = 6000;
const SERVER_UNREACHABLE_MESSAGE =
  "Sunucu API'sine ulaşılamıyor. Yerel modeller veya kural tabanlı mod kullanılabilir.";

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return null;
  }
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchCloudProviders(): Promise<CloudProviderStatus[]> {
  if (isDirectAiMode()) {
    return fetchDirectCloudProviders();
  }
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), PROVIDERS_TIMEOUT_MS);
  try {
    const res = await fetch("/api/ai/providers", {
      cache: "no-store",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      throw new Error("Yapay zeka sağlayıcı listesi alınamadı.");
    }
    const data = await parseJsonSafe<{ providers?: CloudProviderStatus[] }>(res);
    if (!data || !Array.isArray(data.providers) || data.providers.length === 0) {
      throw new Error(SERVER_UNREACHABLE_MESSAGE);
    }
    return data.providers;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

const SECRETS_TIMEOUT_MS = 6000;

function parseSecretsPayload(data: { secrets?: unknown } | null): SecretStatus[] | null {
  if (!data || !Array.isArray(data.secrets)) return null;
  return data.secrets as SecretStatus[];
}

export async function fetchSecretStatuses(): Promise<SecretStatus[]> {
  if (isDirectAiMode()) {
    return fetchDirectSecretStatuses();
  }
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), SECRETS_TIMEOUT_MS);
  try {
    const res = await fetch("/api/ai/secrets", {
      cache: "no-store",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    const data = await parseJsonSafe<{ secrets?: unknown }>(res);
    const secrets = parseSecretsPayload(data);
    if (!res.ok || !secrets) {
      throw new Error("Sunucu anahtar durumu alınamadı.");
    }
    return secrets;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

export async function saveSecret(
  provider: SecretProviderId,
  apiKey: string,
): Promise<SecretStatus[]> {
  if (isDirectAiMode()) {
    if (provider !== "gemini") {
      throw new Error("Desteklenmeyen sağlayıcı.");
    }
    return saveDirectGeminiKey(apiKey);
  }
  const res = await fetch("/api/ai/secrets", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ provider, apiKey }),
  });
  const data = await parseJsonSafe<{ secrets?: unknown; error?: string }>(res);
  const secrets = parseSecretsPayload(data);
  if (!res.ok || !secrets) {
    throw new Error(data?.error || "Anahtar kaydedilemedi.");
  }
  return secrets;
}

export async function deleteSecret(provider: SecretProviderId): Promise<SecretStatus[]> {
  if (isDirectAiMode()) {
    if (provider !== "gemini") {
      throw new Error("Desteklenmeyen sağlayıcı.");
    }
    return deleteDirectGeminiKey();
  }
  const res = await fetch(`/api/ai/secrets?provider=${encodeURIComponent(provider)}`, {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });
  const data = await parseJsonSafe<{ secrets?: unknown; error?: string }>(res);
  const secrets = parseSecretsPayload(data);
  if (!res.ok || !secrets) {
    throw new Error(data?.error || "Anahtar silinemedi.");
  }
  return secrets;
}

export function buildDailyContextSummary(state: AppState, todayKey: string): string {
  const todayTasks = state.tasks.filter((t) => t.date === todayKey);
  const doneCount = todayTasks.filter((t) => t.completed).length;
  const pendingTitles = todayTasks
    .filter((t) => !t.completed)
    .slice(0, 5)
    .map((t) => `${t.time} ${t.title}`)
    .join(", ");

  const todayMeals = state.meals.filter((m) => m.date === todayKey);
  const kcal = todayMeals.reduce((s, m) => s + m.kcal, 0);
  const protein = todayMeals.reduce((s, m) => s + m.protein, 0);
  const carbs = todayMeals.reduce((s, m) => s + m.carbs, 0);
  const fat = todayMeals.reduce((s, m) => s + m.fat, 0);

  const waterMl = state.waterLogs
    .filter((w) => w.date === todayKey)
    .reduce((s, w) => s + w.ml, 0);

  const yesterday = addDays(todayKey, -1);
  const latestSleep =
    state.sleepLogs.find((s) => s.date === todayKey) ??
    state.sleepLogs.find((s) => s.date === yesterday);

  const latestWeight = [...state.weights].sort((a, b) => b.date.localeCompare(a.date))[0];

  return [
    `Tarih: ${todayKey}`,
    `Görevler: ${doneCount}/${todayTasks.length} tamamlandı. Bekleyenler: ${pendingTitles || "yok"}`,
    `Kalori/Makro: ${kcal}/${state.goals.dailyKcal} kcal, P:${protein}/${state.goals.dailyProtein}g, K:${carbs}/${state.goals.dailyCarbs}g, Y:${fat}/${state.goals.dailyFat}g`,
    `Su: ${waterMl}/${state.goals.dailyWaterMl} ml`,
    `Son uyku: ${latestSleep ? `${latestSleep.hours} saat (${latestSleep.date})` : "kayıt yok"}`,
    `Son kilo: ${latestWeight ? `${latestWeight.kg} kg (${latestWeight.date})` : "kayıt yok"}${
      state.goals.targetWeightKg ? `, hedef ${state.goals.targetWeightKg} kg` : ""
    }`,
  ].join("\n");
}

interface RawSuggestedAction {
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

export function normalizeSuggestedAction(
  raw: RawSuggestedAction | null | undefined,
  todayKey: string,
): ParsedCommandDraft | undefined {
  if (!raw || typeof raw.kind !== "string") return undefined;

  if (raw.kind === "task" && raw.title) {
    return {
      kind: "task",
      title: String(raw.title).slice(0, 120),
      date: todayKey,
      time: typeof raw.time === "string" && /^\d{2}:\d{2}$/.test(raw.time) ? raw.time : "10:00",
      durationMinutes: Math.max(5, Math.min(240, Number(raw.durationMinutes) || 30)),
    };
  }
  if (raw.kind === "water" && Number(raw.ml) > 0) {
    return {
      kind: "water",
      date: todayKey,
      ml: Math.min(3000, Math.round(Number(raw.ml))),
    };
  }
  if (raw.kind === "sleep" && Number(raw.hours) > 0) {
    return {
      kind: "sleep",
      date: todayKey,
      hours: Math.min(24, Math.round(Number(raw.hours) * 10) / 10),
      note: "Koç önerisinden taslak",
    };
  }
  if (raw.kind === "meal" && (raw.name || raw.title)) {
    const mealType =
      raw.mealType === "kahvalti" || raw.mealType === "ogle" || raw.mealType === "aksam" || raw.mealType === "ara"
        ? raw.mealType
        : "ogle";
    return {
      kind: "meal",
      date: todayKey,
      name: String(raw.name || raw.title).slice(0, 100),
      mealType,
      grams: Math.max(20, Number(raw.grams) || 250),
      kcal: Math.max(0, Number(raw.kcal) || 400),
      protein: Math.max(0, Number(raw.protein) || 25),
      carbs: Math.max(0, Number(raw.carbs) || 40),
      fat: Math.max(0, Number(raw.fat) || 12),
      isEstimated: true,
    };
  }
  return undefined;
}

export async function requestCloudCoachReply(params: {
  provider: CloudProviderId;
  message: string;
  history: Array<{ role: "user" | "assistant"; text: string }>;
  contextSummary: string;
  todayKey: string;
}): Promise<{ reply: string; model: string; draft?: ParsedCommandDraft }> {
  if (isDirectAiMode()) {
    if (params.provider !== "gemini") {
      throw new Error(SERVER_UNREACHABLE_MESSAGE);
    }
    const direct = await requestDirectCoachReply({
      message: params.message,
      history: params.history,
      contextSummary: params.contextSummary,
    });
    return {
      reply: direct.reply,
      model: direct.model,
      draft: normalizeSuggestedAction(direct.suggestedAction, params.todayKey),
    };
  }
  const res = await fetch("/api/ai/coach", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      provider: params.provider,
      message: params.message,
      history: params.history,
      contextSummary: params.contextSummary,
    }),
  });

  const data = await parseJsonSafe<{
    reply?: string;
    model?: string;
    suggestedAction?: RawSuggestedAction | null;
    error?: string;
  }>(res);

  if (!data) {
    throw new Error(SERVER_UNREACHABLE_MESSAGE);
  }

  if (!res.ok) {
    throw new Error(data.error || "Yapay zeka koçundan yanıt alınamadı.");
  }

  return {
    reply: data.reply || "Yanıt alınamadı.",
    model: data.model || params.provider,
    draft: normalizeSuggestedAction(data.suggestedAction, params.todayKey),
  };
}

export async function analyzeMealPhoto(params: {
  provider: CloudProviderId;
  imageBase64: string;
  mimeType: string;
  note?: string;
}): Promise<NutritionEstimateResult> {
  if (isDirectAiMode()) {
    if (params.provider !== "gemini") {
      throw new Error(SERVER_UNREACHABLE_MESSAGE);
    }
    return analyzeDirectMealPhoto({
      imageBase64: params.imageBase64,
      mimeType: params.mimeType,
      note: params.note,
    });
  }
  const res = await fetch("/api/nutrition/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(params),
  });
  const data = await parseJsonSafe<NutritionEstimateResult & { error?: string }>(res);
  if (!data) {
    throw new Error(SERVER_UNREACHABLE_MESSAGE);
  }
  if (!res.ok) {
    throw new Error(data.error || "Fotoğraf analizi başarısız oldu.");
  }
  return {
    ...data,
    alternatives: Array.isArray(data.alternatives) ? data.alternatives : [],
  };
}

export async function requestServerTtsAudio(params: {
  provider: "elevenlabs" | "gemini";
  text: string;
}): Promise<Blob> {
  if (isDirectAiMode()) {
    if (params.provider !== "gemini") {
      throw new Error(SERVER_UNREACHABLE_MESSAGE);
    }
    return requestDirectTtsAudio({ text: params.text });
  }
  const res = await fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const json = await parseJsonSafe<{ error?: string }>(res);
    throw new Error(json?.error || "Seslendirme isteği başarısız oldu.");
  }
  const contentType = res.headers.get("content-type") || "";
  if (contentType.toLowerCase().includes("text/html")) {
    throw new Error(SERVER_UNREACHABLE_MESSAGE);
  }
  return res.blob();
}

export async function compressImageBlobToJpegBase64(
  source: Blob,
  maxDimension: number = 1024,
): Promise<{ base64: string; mimeType: "image/jpeg"; previewUrl: string }> {
  const bitmap = await createImageBitmap(source);
  try {
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Görsel tuvali oluşturulamadı.");
    ctx.drawImage(bitmap, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, "");
    return { base64, mimeType: "image/jpeg", previewUrl: dataUrl };
  } finally {
    bitmap.close();
  }
}
