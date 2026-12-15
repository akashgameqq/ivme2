import { AppState, TaskItem } from "@/types";
import { addDays, toLocalDateKey } from "./dateUtils";

const STORAGE_KEY = "ivme_app_state_v1";

export function createInitialState(today: string = toLocalDateKey()): AppState {
  const yesterday = addDays(today, -1);
  const twoDaysAgo = addDays(today, -2);
  const fourDaysAgo = addDays(today, -4);
  const sixDaysAgo = addDays(today, -6);
  const tomorrow = addDays(today, 1);

  return {
    programs: [
      {
        id: "prog_sabah",
        name: "Sabah Rutini",
        description: "Güne netlik ve enerjiyle başlamak için temel adımlar",
        accent: "amber",
      },
      {
        id: "prog_derin",
        name: "Derin Çalışma",
        description: "Dikkat dağıtmadan yüksek odak gerektiren bloklar",
        accent: "sky",
      },
      {
        id: "prog_hareket",
        name: "Hareket ve Sağlık",
        description: "Günlük hareket, esneme ve iyileşme alışkanlıkları",
        accent: "emerald",
      },
    ],
    tasks: [
      {
        id: "task_1",
        title: "15 dakika gün planı ve öncelik seçimi",
        date: today,
        time: "08:30",
        durationMinutes: 15,
        repeat: "daily",
        programId: "prog_sabah",
        notes: "En önemli 2 işi netleştir.",
        completed: true,
        completedAt: `${today}T08:45:00`,
      },
      {
        id: "task_2",
        title: "Derin odak bloğu: proje geliştirme",
        date: today,
        time: "10:00",
        durationMinutes: 50,
        repeat: "weekdays",
        programId: "prog_derin",
        notes: "Bildirimleri kapat, tek işe odaklan.",
        completed: false,
      },
      {
        id: "task_3",
        title: "30 dakika tempolu yürüyüş",
        date: today,
        time: "17:30",
        durationMinutes: 30,
        repeat: "daily",
        programId: "prog_hareket",
        notes: "Açık havada telefon olmadan yürüyüş.",
        completed: false,
      },
      {
        id: "task_4",
        title: "20 sayfa okuma ve kısa notlar",
        date: today,
        time: "21:15",
        durationMinutes: 25,
        repeat: "daily",
        programId: "prog_sabah",
        notes: "",
        completed: false,
      },
      {
        id: "task_prev_1",
        title: "15 dakika gün planı ve öncelik seçimi",
        date: yesterday,
        time: "08:30",
        durationMinutes: 15,
        repeat: "daily",
        programId: "prog_sabah",
        notes: "",
        completed: true,
        completedAt: `${yesterday}T08:50:00`,
      },
      {
        id: "task_prev_2",
        title: "Haftalık değerlendirme notu",
        date: yesterday,
        time: "19:00",
        durationMinutes: 20,
        repeat: "none",
        programId: "prog_derin",
        notes: "Tamamlanmayan maddeyi bugüne veya yarına taşı.",
        completed: false,
      },
      {
        id: "task_prev_3",
        title: "30 dakika tempolu yürüyüş",
        date: twoDaysAgo,
        time: "17:30",
        durationMinutes: 30,
        repeat: "daily",
        programId: "prog_hareket",
        notes: "",
        completed: true,
        completedAt: `${twoDaysAgo}T18:05:00`,
      },
      {
        id: "task_next_1",
        title: "15 dakika gün planı ve öncelik seçimi",
        date: tomorrow,
        time: "08:30",
        durationMinutes: 15,
        repeat: "daily",
        programId: "prog_sabah",
        notes: "",
        completed: false,
      },
    ],
    reflections: [],
    focusSessions: [
      {
        id: "focus_1",
        taskTitle: "Sabah odak oturumu",
        durationMinutes: 25,
        completedAt: `${yesterday}T11:00:00`,
      },
    ],
    weights: [
      { id: "w_1", date: sixDaysAgo, kg: 76.4, note: "Sabah aç karnına" },
      { id: "w_2", date: fourDaysAgo, kg: 75.9 },
      { id: "w_3", date: twoDaysAgo, kg: 75.6 },
      { id: "w_4", date: today, kg: 75.2, note: "Sabah ölçümü" },
    ],
    meals: [
      {
        id: "m_1",
        date: today,
        name: "Yulaf, yoğurt ve yaban mersini",
        mealType: "kahvalti",
        grams: 280,
        kcal: 410,
        protein: 22,
        carbs: 54,
        fat: 11,
        isEstimated: true,
      },
      {
        id: "m_2",
        date: today,
        name: "Izgara tavuklu kinoa kasesi",
        mealType: "ogle",
        grams: 360,
        kcal: 560,
        protein: 42,
        carbs: 48,
        fat: 18,
        isEstimated: true,
      },
    ],
    waterLogs: [
      { id: "water_1", date: today, ml: 400, time: "08:15" },
      { id: "water_2", date: today, ml: 500, time: "12:30" },
      { id: "water_3", date: today, ml: 300, time: "15:10" },
    ],
    sleepLogs: [
      { id: "sleep_1", date: twoDaysAgo, hours: 7.0, note: "Rahat uyku" },
      { id: "sleep_2", date: yesterday, hours: 7.5, note: "Sabah dinç uyanıldı" },
    ],
    goals: {
      targetWeightKg: 72.5,
      dailyKcal: 2100,
      dailyProtein: 130,
      dailyCarbs: 220,
      dailyFat: 65,
      dailyWaterMl: 2500,
      dailySleepHours: 7.5,
    },
    reminders: {
      inAppRemindersEnabled: true,
      leadMinutes: 15,
      endOfDayPromptHour: "21:00",
    },
    aiPreferences: {
      chatEngine: "gemini",
      visionProvider: "gemini",
      ttsEngine: "browser",
      sttEngine: "local-whisper",
      localVoiceDefaulted: true,
    },
    coachMessages: [
      {
        id: "coach_welcome",
        role: "assistant",
        text: "Merhaba. Bugünkü programını, uyku veya su kaydını buradan düzenleyebiliriz. Örneğin “Bugün 8 saat uyudum” ya da “500 ml su içtim” yazabilirsin; onaylamadan hiçbir kayıt eklenmez.",
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

export function loadAppState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const fallback = createInitialState();
    const mergedAiPrefs = { ...fallback.aiPreferences, ...(parsed.aiPreferences ?? {}) };
    if (!parsed.aiPreferences?.localVoiceDefaulted) {
      mergedAiPrefs.sttEngine = "local-whisper";
      mergedAiPrefs.ttsEngine = "browser";
      mergedAiPrefs.localVoiceDefaulted = true;
    }
    return {
      programs: parsed.programs ?? fallback.programs,
      tasks: parsed.tasks ?? fallback.tasks,
      reflections: parsed.reflections ?? fallback.reflections,
      focusSessions: parsed.focusSessions ?? fallback.focusSessions,
      weights: parsed.weights ?? fallback.weights,
      meals: parsed.meals ?? fallback.meals,
      waterLogs: parsed.waterLogs ?? fallback.waterLogs,
      sleepLogs: parsed.sleepLogs ?? fallback.sleepLogs,
      goals: { ...fallback.goals, ...(parsed.goals ?? {}) },
      reminders: { ...fallback.reminders, ...(parsed.reminders ?? {}) },
      aiPreferences: mergedAiPrefs,
      coachMessages: parsed.coachMessages ?? fallback.coachMessages,
    };
  } catch {
    return createInitialState();
  }
}

export function saveAppState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetAppState(): AppState {
  const initial = createInitialState();
  saveAppState(initial);
  return initial;
}

/**
 * Reschedule a missed task to a target date while preventing duplicate copies
 * if a recurring task with the same title & repeat is already planned on that date.
 */
export function rescheduleTaskToDate(
  tasks: TaskItem[],
  taskId: string,
  targetDate: string,
): { tasks: TaskItem[]; skippedDuplicate: boolean } {
  const source = tasks.find((t) => t.id === taskId);
  if (!source) return { tasks, skippedDuplicate: false };

  if (source.repeat !== "none") {
    const alreadyPlanned = tasks.some(
      (t) =>
        t.id !== source.id &&
        t.date === targetDate &&
        t.title.trim().toLocaleLowerCase("tr-TR") === source.title.trim().toLocaleLowerCase("tr-TR"),
    );
    if (alreadyPlanned) {
      return { tasks, skippedDuplicate: true };
    }
  }

  return {
    tasks: tasks.map((t) =>
      t.id === taskId ? { ...t, date: targetDate, completed: false, completedAt: undefined } : t,
    ),
    skippedDuplicate: false,
  };
}

export function getNextRepeatDate(dateKey: string, repeat: TaskItem["repeat"]): string | null {
  if (repeat === "none") return null;
  if (repeat === "daily") return addDays(dateKey, 1);
  if (repeat === "weekly") return addDays(dateKey, 7);
  // weekdays: skip Saturday (6) and Sunday (0)
  for (let offset = 1; offset <= 4; offset += 1) {
    const candidate = addDays(dateKey, offset);
    const [y, m, d] = candidate.split("-").map(Number);
    const weekday = new Date(y, m - 1, d).getDay();
    if (weekday !== 0 && weekday !== 6) {
      return candidate;
    }
  }
  return addDays(dateKey, 1);
}

export function ensureNextRecurringOccurrence(tasks: TaskItem[], completedTask: TaskItem): TaskItem[] {
  const nextDate = getNextRepeatDate(completedTask.date, completedTask.repeat);
  if (!nextDate) return tasks;

  const alreadyExists = tasks.some(
    (t) =>
      t.date === nextDate &&
      t.title.trim().toLocaleLowerCase("tr-TR") === completedTask.title.trim().toLocaleLowerCase("tr-TR"),
  );
  if (alreadyExists) return tasks;

  const nextTask: TaskItem = {
    ...completedTask,
    id: `task_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    date: nextDate,
    completed: false,
    completedAt: undefined,
  };
  return [nextTask, ...tasks];
}

export function computeCompletionStreak(tasks: TaskItem[], todayKey: string): number {
  let streak = 0;
  for (let offset = 0; offset < 60; offset += 1) {
    const dayKey = addDays(todayKey, -offset);
    const dayTasks = tasks.filter((t) => t.date === dayKey);
    if (dayTasks.length === 0) {
      if (offset === 0) continue;
      break;
    }
    const anyCompleted = dayTasks.some((t) => t.completed);
    const allCompleted = dayTasks.every((t) => t.completed);
    if (offset === 0 && !anyCompleted) {
      continue;
    }
    if (allCompleted || (offset === 0 && anyCompleted)) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}
