import {
  AppState,
  CloudProviderId,
  CloudProviderStatus,
  NutritionEstimateResult,
  ParsedCommandDraft,
} from "@/types";
import { addDays } from "./dateUtils";

export async function fetchCloudProviders(): Promise<CloudProviderStatus[]> {
  const res = await fetch("/api/ai/providers", { cache: "no-store" });
  if (!res.ok) {
    throw new Error("Yapay zeka sağlayıcı listesi alınamadı.");
  }
  const data = (await res.json()) as { providers?: CloudProviderStatus[] };
  return data.providers ?? [];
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
  const res = await fetch("/api/ai/coach", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      provider: params.provider,
      message: params.message,
      history: params.history,
      contextSummary: params.contextSummary,
    }),
  });

  const data = (await res.json()) as {
    reply?: string;
    model?: string;
    suggestedAction?: RawSuggestedAction | null;
    error?: string;
  };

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
  const res = await fetch("/api/nutrition/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as NutritionEstimateResult & { error?: string };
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
  const res = await fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    let errMessage = "Seslendirme isteği başarısız oldu.";
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) errMessage = json.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(errMessage);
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
