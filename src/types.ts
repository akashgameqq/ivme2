export type AppTab = "bugun" | "takvim" | "saglik" | "koc" | "ayarlar";

export type TaskRepeat = "none" | "daily" | "weekdays" | "weekly";

export interface Program {
  id: string;
  name: string;
  description: string;
  accent: "amber" | "emerald" | "sky" | "stone";
}

export interface TaskItem {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  durationMinutes: number;
  repeat: TaskRepeat;
  programId: string;
  notes: string;
  completed: boolean;
  completedAt?: string;
}

export interface DayReflection {
  date: string; // YYYY-MM-DD
  rating: number; // 1-5
  note: string;
  updatedAt: string;
}

export interface FocusSession {
  id: string;
  taskTitle: string;
  durationMinutes: number;
  completedAt: string;
}

export interface WeightEntry {
  id: string;
  date: string; // YYYY-MM-DD
  kg: number;
  note?: string;
}

export type MealType = "kahvalti" | "ogle" | "aksam" | "ara";

export interface MealEntry {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  mealType: MealType;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  isEstimated: boolean;
}

export interface WaterEntry {
  id: string;
  date: string; // YYYY-MM-DD
  ml: number;
  time: string;
}

export interface SleepEntry {
  id: string;
  date: string; // YYYY-MM-DD
  hours: number;
  note?: string;
}

export interface WellnessGoals {
  targetWeightKg: number | null;
  dailyKcal: number;
  dailyProtein: number;
  dailyCarbs: number;
  dailyFat: number;
  dailyWaterMl: number;
  dailySleepHours: number;
}

export interface ReminderSettings {
  inAppRemindersEnabled: boolean;
  leadMinutes: number;
  endOfDayPromptHour: string;
}

export type ParsedCommandDraft =
  | {
      kind: "sleep";
      date: string;
      hours: number;
      note: string;
    }
  | {
      kind: "weight";
      date: string;
      kg: number;
      note: string;
    }
  | {
      kind: "water";
      date: string;
      ml: number;
    }
  | {
      kind: "meal";
      date: string;
      name: string;
      mealType: MealType;
      grams: number;
      kcal: number;
      protein: number;
      carbs: number;
      fat: number;
      isEstimated: boolean;
    }
  | {
      kind: "task";
      title: string;
      date: string;
      time: string;
      durationMinutes: number;
    };

export interface CoachMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  draft?: ParsedCommandDraft;
  draftStatus?: "pending" | "saved" | "cancelled";
}

export interface AppState {
  programs: Program[];
  tasks: TaskItem[];
  reflections: DayReflection[];
  focusSessions: FocusSession[];
  weights: WeightEntry[];
  meals: MealEntry[];
  waterLogs: WaterEntry[];
  sleepLogs: SleepEntry[];
  goals: WellnessGoals;
  reminders: ReminderSettings;
  coachMessages: CoachMessage[];
}
