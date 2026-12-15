import { MealType, ParsedCommandDraft } from "@/types";
import { addDays, toLocalDateKey } from "./dateUtils";

function parseDecimal(raw: string): number {
  return Number(raw.replace(",", "."));
}

function resolveDateHint(lower: string, todayKey: string): string {
  if (lower.includes("dün")) return addDays(todayKey, -1);
  if (lower.includes("yarın")) return addDays(todayKey, 1);
  return todayKey;
}

/**
 * Narrow rule-based Turkish health & task command parser.
 * Only clear, explicit commands produce a draft; ambiguous text returns null
 * so nothing is ever recorded automatically without user confirmation.
 */
export function parseTurkishCommand(
  input: string,
  todayKey: string = toLocalDateKey(),
): ParsedCommandDraft | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLocaleLowerCase("tr-TR");
  const date = resolveDateHint(lower, todayKey);

  // 1. Sleep: "Bugün 8 saat uyudum", "Dün 7,5 saat uyku"
  const sleepMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*saat\s*(?:uyudum|uyku|uyumusum|uyumuşum)/);
  if (sleepMatch) {
    const hours = parseDecimal(sleepMatch[1]);
    if (hours > 0 && hours <= 24) {
      return {
        kind: "sleep",
        date,
        hours: Math.round(hours * 10) / 10,
        note: "Sesli/metin komuttan taslak",
      };
    }
  }

  // 2. Weight: "Bugün 74.5 kg tartıldım", "73,2 kilo"
  const weightMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilo)\b/);
  if (weightMatch && (lower.includes("tartıl") || lower.includes("kilo") || lower.includes("kg"))) {
    const kg = parseDecimal(weightMatch[1]);
    if (kg >= 25 && kg <= 350) {
      return {
        kind: "weight",
        date,
        kg: Math.round(kg * 10) / 10,
        note: "",
      };
    }
  }

  // 3. Water: "500 ml su içtim", "1,5 litre su"
  const waterMlMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*ml\s*su/);
  if (waterMlMatch) {
    const ml = Math.round(parseDecimal(waterMlMatch[1]));
    if (ml > 0 && ml <= 5000) {
      return { kind: "water", date, ml };
    }
  }
  const waterLiterMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:l|lt|litre)\s*su/);
  if (waterLiterMatch) {
    const ml = Math.round(parseDecimal(waterLiterMatch[1]) * 1000);
    if (ml > 0 && ml <= 5000) {
      return { kind: "water", date, ml };
    }
  }

  // 4. Meal: "Öğle yemeği 520 kcal 35g protein", "Kahvaltı yulaf 380 kalori"
  const kcalMatch = lower.match(/(\d+)\s*(?:kcal|kalori)/);
  if (kcalMatch) {
    const kcal = Number(kcalMatch[1]);
    if (kcal > 0 && kcal <= 5000) {
      const proteinMatch = lower.match(/(\d+)\s*g?\s*protein/);
      const carbMatch = lower.match(/(\d+)\s*g?\s*(?:karb|karbonhidrat)/);
      const fatMatch = lower.match(/(\d+)\s*g?\s*(?:yağ|yag)/);

      let mealType: MealType = "ara";
      if (lower.includes("kahvalt")) mealType = "kahvalti";
      else if (lower.includes("öğle") || lower.includes("ogle")) mealType = "ogle";
      else if (lower.includes("akşam") || lower.includes("aksam")) mealType = "aksam";

      const cleanedName = trimmed
        .replace(/bugün|dün|yarın/gi, "")
        .replace(/\d+\s*(?:kcal|kalori|g?\s*protein|g?\s*karb\w*|g?\s*ya[gğ])/gi, "")
        .replace(/[,.;:]+/g, " ")
        .trim();

      return {
        kind: "meal",
        date,
        name: cleanedName || "Öğün kaydı",
        mealType,
        grams: 250,
        kcal,
        protein: proteinMatch ? Number(proteinMatch[1]) : 0,
        carbs: carbMatch ? Number(carbMatch[1]) : 0,
        fat: fatMatch ? Number(fatMatch[1]) : 0,
        isEstimated: true,
      };
    }
  }

  // 5. Task: "Yarın 09:00 30 dk kitap oku", "Bugün 18:30 koşu görevi ekle"
  const timeMatch = lower.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (timeMatch && (lower.includes("görev") || lower.includes("ekle") || lower.includes("planla") || lower.includes("dk") || lower.includes("yarın") || lower.includes("bugün"))) {
    const time = `${timeMatch[1].padStart(2, "0")}:${timeMatch[2]}`;
    const durationMatch = lower.match(/(\d+)\s*(?:dk|dakika)/);
    const durationMinutes = durationMatch ? Math.min(240, Math.max(5, Number(durationMatch[1]))) : 30;
    const title = trimmed
      .replace(/bugün|yarın|dün/gi, "")
      .replace(/\b([01]?\d|2[0-3]):[0-5]\d\b/g, "")
      .replace(/\d+\s*(?:dk|dakika)/gi, "")
      .replace(/(?:görev(?:i)?\s*ekle|planla|ekle)/gi, "")
      .trim();

    if (title.length >= 2) {
      return {
        kind: "task",
        title: title.charAt(0).toLocaleUpperCase("tr-TR") + title.slice(1),
        date,
        time,
        durationMinutes,
      };
    }
  }

  return null;
}
