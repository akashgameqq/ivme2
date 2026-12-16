import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Camera,
  CheckSquare,
  HeartPulse,
  Menu,
  MessageSquare,
  Plus,
  Settings,
  Timer,
  X,
} from "lucide-react";
import {
  AiPreferences,
  AppState,
  AppTab,
  CloudProviderStatus,
  CoachMessage,
  MealEntry,
  ParsedCommandDraft,
  ProvidersLoadState,
  SecretProviderId,
  SecretStatus,
  SleepEntry,
  TaskItem,
  WeightEntry,
} from "@/types";
import { generateId, getCurrentTimeHHMM, toLocalDateKey } from "@/lib/dateUtils";
import { deleteSecret, fetchCloudProviders, fetchSecretStatuses, saveSecret } from "@/lib/aiApiClient";
import {
  computeCompletionStreak,
  ensureNextRecurringOccurrence,
  loadAppState,
  rescheduleTaskToDate,
  resetAppState,
  saveAppState,
} from "@/lib/storage";
import { TodayView } from "@/components/TodayView";
import { ToastHost } from "@/components/ToastHost";
import { ViewSkeleton } from "@/components/ViewSkeleton";
import { showToast } from "@/lib/toast";
import { TaskModal } from "@/components/TaskModal";
import { FocusModeModal } from "@/components/FocusModeModal";

// Bugün sekmesi ilk boyama için senkron kalır; diğer sekmeler ilk açılışı
// hızlandırmak için ayrı chunk'lara bölünür ve boşta zamanda önceden yüklenir.
const CalendarView = React.lazy(() =>
  import("@/components/CalendarView").then((m) => ({ default: m.CalendarView })),
);
const HealthView = React.lazy(() =>
  import("@/components/HealthView").then((m) => ({ default: m.HealthView })),
);
const CoachView = React.lazy(() =>
  import("@/components/CoachView").then((m) => ({ default: m.CoachView })),
);
const SettingsView = React.lazy(() =>
  import("@/components/SettingsView").then((m) => ({ default: m.SettingsView })),
);

const SAVE_DEBOUNCE_MS = 300;

const NAV_ITEMS: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "bugun", label: "Bugün", icon: CheckSquare },
  { id: "takvim", label: "Takvim", icon: CalendarDays },
  { id: "saglik", label: "Sağlık", icon: HeartPulse },
  { id: "koc", label: "Koç", icon: MessageSquare },
  { id: "ayarlar", label: "Ayarlar", icon: Settings },
];

const ENGINE_LABELS: Record<AiPreferences["chatEngine"], string> = {
  gemini: "Gemini",
  openai: "OpenAI GPT",
  anthropic: "Claude",
  groq: "Groq Llama",
  "local-smollm": "Yerel SmolLM2-135M",
  "rule-based": "Kural tabanlı Türkçe",
};

export function App() {
  const [state, setState] = useState<AppState>(() => loadAppState());
  const [activeTab, setActiveTab] = useState<AppTab>("bugun");
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mealScannerSignal, setMealScannerSignal] = useState(0);
  const [cloudProviders, setCloudProviders] = useState<CloudProviderStatus[]>([]);
  const [secrets, setSecrets] = useState<SecretStatus[]>([]);
  const [providersLoadState, setProvidersLoadState] = useState<ProvidersLoadState>("loading");
  const providersReqIdRef = useRef(0);

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskModalDate, setTaskModalDate] = useState(() => toLocalDateKey());
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [focusModalOpen, setFocusModalOpen] = useState(false);
  const [focusTaskTitle, setFocusTaskTitle] = useState<string | undefined>(undefined);

  const todayKey = toLocalDateKey();

  // --- Kalıcı depolama: her tuş vuruşunda değil, kısa bir sessizlikten sonra ---
  const stateRef = useRef(state);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      saveAppState(stateRef.current);
    }, SAVE_DEBOUNCE_MS);
  }, [state]);

  const flushSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    saveAppState(stateRef.current);
  }, []);

  // Sekme arka plana alındığında veya sayfa kapanışında bekleyen yazımı kaçırmamak için.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") flushSave();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", flushSave);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", flushSave);
      flushSave();
    };
  }, [flushSave]);

  // İlk boyamadan sonra diğer sekmelerin chunk'larını boşta önceden yükle.
  useEffect(() => {
    const preload = () => {
      void Promise.all([
        import("@/components/CalendarView"),
        import("@/components/HealthView"),
        import("@/components/CoachView"),
        import("@/components/SettingsView"),
      ]);
    };
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: () => void) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    if (idleWindow.requestIdleCallback) {
      const handle = idleWindow.requestIdleCallback(preload);
      return () => idleWindow.cancelIdleCallback?.(handle);
    }
    const handle = window.setTimeout(preload, 1500);
    return () => window.clearTimeout(handle);
  }, []);

  const mainRef = useRef<HTMLElement | null>(null);
  const hasSwitchedTabRef = useRef(false);

  // Sekme değişince içeriği başa al ve yumuşak bir giriş animasyonu tetikle.
  useEffect(() => {
    if (!hasSwitchedTabRef.current) {
      hasSwitchedTabRef.current = true;
      return;
    }
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    mainRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }, [activeTab]);

  const refreshCloudProviders = useCallback((showLoadingState = false) => {
    const reqId = ++providersReqIdRef.current;
    if (showLoadingState) {
      setProvidersLoadState("loading");
    }
    fetchCloudProviders()
      .then((providers) => {
        if (reqId !== providersReqIdRef.current) return;
        setCloudProviders(providers);
        setProvidersLoadState("loaded");
      })
      .catch(() => {
        if (reqId !== providersReqIdRef.current) return;
        setProvidersLoadState((prev) =>
          !showLoadingState && prev === "loaded" ? "loaded" : "unavailable",
        );
      });
  }, []);

  useEffect(() => {
    refreshCloudProviders();
  }, [refreshCloudProviders, activeTab, mealScannerSignal]);

  const refreshSecrets = useCallback(() => {
    fetchSecretStatuses()
      .then(setSecrets)
      .catch(() => {
        // Secrets durumu alınamazsa panel "Anahtar yok" gösterir; koç istekleri
        // yine de sunucu ortamı anahtarıyla denenebilir.
      });
  }, []);

  useEffect(() => {
    refreshSecrets();
  }, [refreshSecrets, activeTab]);

  const handleSaveSecret = useCallback(
    async (provider: SecretProviderId, apiKey: string) => {
      const next = await saveSecret(provider, apiKey);
      setSecrets(next);
      refreshCloudProviders();
    },
    [refreshCloudProviders],
  );

  const handleDeleteSecret = useCallback(
    async (provider: SecretProviderId) => {
      const next = await deleteSecret(provider);
      setSecrets(next);
      refreshCloudProviders();
    },
    [refreshCloudProviders],
  );

  useEffect(() => {
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        refreshCloudProviders(false);
      }
    };
    const onWindowFocus = () => refreshCloudProviders(false);
    window.addEventListener("focus", onWindowFocus);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    return () => {
      window.removeEventListener("focus", onWindowFocus);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [refreshCloudProviders]);

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileDrawerOpen]);

  const streak = useMemo(
    () => computeCompletionStreak(state.tasks, todayKey),
    [state.tasks, todayKey],
  );

  const handleToggleTask = (id: string) => {
    setState((prev) => {
      const target = prev.tasks.find((t) => t.id === id);
      const nextCompleted = target ? !target.completed : false;
      let updatedTasks = prev.tasks.map((t) =>
        t.id === id
          ? {
              ...t,
              completed: !t.completed,
              completedAt: !t.completed ? new Date().toISOString() : undefined,
            }
          : t,
      );
      if (target && nextCompleted && target.repeat !== "none") {
        updatedTasks = ensureNextRecurringOccurrence(updatedTasks, {
          ...target,
          completed: true,
        });
      }
      return {
        ...prev,
        tasks: updatedTasks,
      };
    });
  };

  const handleSaveTask = (
    payload: Omit<TaskItem, "id" | "completed" | "completedAt">,
    existingId?: string,
  ) => {
    setState((prev) => {
      if (existingId) {
        return {
          ...prev,
          tasks: prev.tasks.map((t) => (t.id === existingId ? { ...t, ...payload } : t)),
        };
      }
      const created: TaskItem = {
        ...payload,
        id: generateId("task"),
        completed: false,
      };
      return { ...prev, tasks: [created, ...prev.tasks] };
    });
  };

  const handleDeleteTask = (id: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== id),
    }));
  };

  const handleRescheduleMissed = (taskId: string, targetDate: string) => {
    const res = rescheduleTaskToDate(state.tasks, taskId, targetDate);
    if (!res.skippedDuplicate) {
      setState((prev) => ({
        ...prev,
        tasks: rescheduleTaskToDate(prev.tasks, taskId, targetDate).tasks,
      }));
    }
    return { skippedDuplicate: res.skippedDuplicate };
  };

  const handleCompleteFocus = (taskTitle: string, durationMinutes: number) => {
    setState((prev) => ({
      ...prev,
      focusSessions: [
        {
          id: generateId("focus"),
          taskTitle,
          durationMinutes,
          completedAt: new Date().toISOString(),
        },
        ...prev.focusSessions,
      ],
    }));
  };

  const handleSaveReflection = (date: string, rating: number, note: string) => {
    setState((prev) => {
      const exists = prev.reflections.some((r) => r.date === date);
      const updated = { date, rating, note, updatedAt: new Date().toISOString() };
      return {
        ...prev,
        reflections: exists
          ? prev.reflections.map((r) => (r.date === date ? updated : r))
          : [updated, ...prev.reflections],
      };
    });
  };

  const handleAddProgram = (name: string, description: string) => {
    setState((prev) => ({
      ...prev,
      programs: [
        ...prev.programs,
        { id: generateId("prog"), name, description, accent: "amber" },
      ],
    }));
    showToast(`“${name}” programı eklendi`, "success");
  };

  const handleDeleteProgram = (id: string) => {
    setState((prev) => {
      const fallbackId = prev.programs.find((p) => p.id !== id)?.id ?? "";
      return {
        ...prev,
        programs: prev.programs.filter((p) => p.id !== id),
        tasks: prev.tasks.map((t) => (t.programId === id ? { ...t, programId: fallbackId } : t)),
      };
    });
    showToast("Program silindi", "info");
  };

  const handleSaveWeight = (entry: Omit<WeightEntry, "id">, existingId?: string) => {
    setState((prev) => ({
      ...prev,
      weights: existingId
        ? prev.weights.map((w) => (w.id === existingId ? { ...w, ...entry } : w))
        : [{ ...entry, id: generateId("w") }, ...prev.weights],
    }));
  };

  const handleDeleteWeight = (id: string) => {
    setState((prev) => ({
      ...prev,
      weights: prev.weights.filter((w) => w.id !== id),
    }));
  };

  const handleSaveMeal = (entry: Omit<MealEntry, "id">, existingId?: string) => {
    setState((prev) => ({
      ...prev,
      meals: existingId
        ? prev.meals.map((m) => (m.id === existingId ? { ...m, ...entry } : m))
        : [{ ...entry, id: generateId("meal") }, ...prev.meals],
    }));
  };

  const handleDeleteMeal = (id: string) => {
    setState((prev) => ({
      ...prev,
      meals: prev.meals.filter((m) => m.id !== id),
    }));
  };

  const handleAddWater = (date: string, ml: number, time: string) => {
    setState((prev) => ({
      ...prev,
      waterLogs: [{ id: generateId("water"), date, ml, time }, ...prev.waterLogs],
    }));
  };

  const handleDeleteWater = (id: string) => {
    setState((prev) => ({
      ...prev,
      waterLogs: prev.waterLogs.filter((w) => w.id !== id),
    }));
  };

  const handleSaveSleep = (entry: Omit<SleepEntry, "id">, existingId?: string) => {
    setState((prev) => ({
      ...prev,
      sleepLogs: existingId
        ? prev.sleepLogs.map((s) => (s.id === existingId ? { ...s, ...entry } : s))
        : [{ ...entry, id: generateId("sleep") }, ...prev.sleepLogs],
    }));
  };

  const handleDeleteSleep = (id: string) => {
    setState((prev) => ({
      ...prev,
      sleepLogs: prev.sleepLogs.filter((s) => s.id !== id),
    }));
  };

  const handleAddCoachMessage = (msg: CoachMessage) => {
    setState((prev) => ({
      ...prev,
      coachMessages: [...prev.coachMessages, msg],
    }));
  };

  const handleUpdateDraftStatus = (msgId: string, status: "saved" | "cancelled") => {
    setState((prev) => ({
      ...prev,
      coachMessages: prev.coachMessages.map((m) =>
        m.id === msgId ? { ...m, draftStatus: status } : m,
      ),
    }));
  };

  const handleConfirmDraft = (draft: ParsedCommandDraft) => {
    if (draft.kind === "sleep") {
      handleSaveSleep({ date: draft.date, hours: draft.hours, note: draft.note });
    } else if (draft.kind === "weight") {
      handleSaveWeight({ date: draft.date, kg: draft.kg, note: draft.note || undefined });
    } else if (draft.kind === "water") {
      handleAddWater(draft.date, draft.ml, getCurrentTimeHHMM());
    } else if (draft.kind === "meal") {
      handleSaveMeal({
        date: draft.date,
        name: draft.name,
        mealType: draft.mealType,
        grams: draft.grams,
        kcal: draft.kcal,
        protein: draft.protein,
        carbs: draft.carbs,
        fat: draft.fat,
        isEstimated: draft.isEstimated,
      });
    } else if (draft.kind === "task") {
      handleSaveTask({
        title: draft.title,
        date: draft.date,
        time: draft.time,
        durationMinutes: draft.durationMinutes,
        repeat: "none",
        programId: state.programs[0]?.id ?? "",
        notes: "Koç taslağından eklendi",
      });
    }
  };

  const handleUpdateAiPreferences = (patch: Partial<AiPreferences>) => {
    setState((prev) => ({
      ...prev,
      aiPreferences: { ...prev.aiPreferences, ...patch },
    }));
  };

  const selectTab = (tab: AppTab) => {
    setActiveTab(tab);
    setMobileDrawerOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#0f0e0f] text-[#ECEDEE] pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-10">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-[#0f0e0f]/95 backdrop-blur-md border-b border-white/10 pt-[env(safe-area-inset-top)]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Menüyü aç"
              aria-expanded={mobileDrawerOpen}
              className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#ECEDEE] hover:bg-white/5 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => selectTab("bugun")}
              className="min-h-[44px] px-1 text-lg font-bold tracking-tight text-[#ECEDEE] whitespace-nowrap shrink-0"
            >
              İvme
            </button>
          </div>

          <nav className="hidden md:flex items-center gap-6" aria-label="Ana gezinme">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  className={`py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? "text-[#ff9f0a] border-[#ff9f0a]"
                      : "text-[#9BA1A6] border-transparent hover:text-[#ECEDEE]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditingTask(null);
                setTaskModalDate(todayKey);
                setTaskModalOpen(true);
              }}
              className="min-h-[44px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#ff9f0a] text-[#0f0e0f] text-xs font-semibold hover:bg-[#ffb340] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Yeni görev</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileDrawerOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Mobil menü"
        >
          <button
            type="button"
            aria-label="Menüyü kapat"
            onClick={() => setMobileDrawerOpen(false)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />

          <aside className="relative z-10 w-[82%] max-w-[320px] h-full bg-[#17181a] border-r border-white/10 p-5 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(1.25rem+env(safe-area-inset-bottom))] flex flex-col justify-between overflow-y-auto">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-white/10">
                <div>
                  <p className="text-lg font-bold text-[#ECEDEE]">İvme</p>
                  <p className="text-xs text-[#9BA1A6]">
                    Motor: {ENGINE_LABELS[state.aiPreferences.chatEngine]}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Menüyü kapat"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#9BA1A6] hover:text-[#ECEDEE] hover:bg-white/5"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="mt-4 space-y-1.5" aria-label="Çekmece gezinme">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      className={`w-full min-h-[46px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                        active
                          ? "bg-[#ff9f0a]/15 text-[#ff9f0a] border border-[#ff9f0a]/35"
                          : "text-[#ECEDEE] hover:bg-white/5 border border-transparent"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="mt-6 pt-5 border-t border-white/10 space-y-2">
                <p className="text-xs font-medium text-[#9BA1A6] px-1">Hızlı işlemler</p>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    setActiveTab("saglik");
                    setMealScannerSignal((n) => n + 1);
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0f0e0f] border border-white/10 text-left text-xs font-medium text-[#ECEDEE] hover:border-[#ff9f0a] flex items-center gap-2.5"
                >
                  <Camera className="w-4 h-4 text-[#ff9f0a] shrink-0" />
                  <span>Kamera ile öğün tara</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    setFocusTaskTitle(undefined);
                    setFocusModalOpen(true);
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0f0e0f] border border-white/10 text-left text-xs font-medium text-[#ECEDEE] hover:border-[#ff9f0a] flex items-center gap-2.5"
                >
                  <Timer className="w-4 h-4 text-[#ff9f0a] shrink-0" />
                  <span>Odak modu başlat</span>
                </button>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-white/10 text-xs text-[#9BA1A6]">
              Seri: <span className="font-mono-tabular text-[#ECEDEE]">{streak} gün</span>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main ref={mainRef} className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-8 scroll-mt-16">
        <div key={activeTab} className={hasSwitchedTabRef.current ? "tab-enter" : undefined}>
          <Suspense fallback={<ViewSkeleton />}>
            {activeTab === "bugun" && (
              <TodayView
                todayKey={todayKey}
                tasks={state.tasks}
                programs={state.programs}
                reflections={state.reflections}
                focusSessions={state.focusSessions}
                streak={streak}
                inAppRemindersEnabled={state.reminders.inAppRemindersEnabled}
                onToggleTask={handleToggleTask}
                onOpenAddTask={(date) => {
                  setEditingTask(null);
                  setTaskModalDate(date || todayKey);
                  setTaskModalOpen(true);
                }}
                onOpenEditTask={(task) => {
                  setEditingTask(task);
                  setTaskModalDate(task.date);
                  setTaskModalOpen(true);
                }}
                onStartFocus={(title) => {
                  setFocusTaskTitle(title);
                  setFocusModalOpen(true);
                }}
                onRescheduleMissed={handleRescheduleMissed}
                onSaveReflection={handleSaveReflection}
                onAddProgram={handleAddProgram}
                onDeleteProgram={handleDeleteProgram}
              />
            )}

            {activeTab === "takvim" && (
              <CalendarView
                todayKey={todayKey}
                tasks={state.tasks}
                programs={state.programs}
                onToggleTask={handleToggleTask}
                onOpenAddTask={(date) => {
                  setEditingTask(null);
                  setTaskModalDate(date);
                  setTaskModalOpen(true);
                }}
                onOpenEditTask={(task) => {
                  setEditingTask(task);
                  setTaskModalDate(task.date);
                  setTaskModalOpen(true);
                }}
              />
            )}

            {activeTab === "saglik" && (
              <HealthView
                todayKey={todayKey}
                weights={state.weights}
                meals={state.meals}
                waterLogs={state.waterLogs}
                sleepLogs={state.sleepLogs}
                goals={state.goals}
                cloudProviders={cloudProviders}
                providersLoadState={providersLoadState}
                onRetryProviders={() => refreshCloudProviders(true)}
                visionProvider={state.aiPreferences.visionProvider}
                openScannerSignal={mealScannerSignal}
                onChangeVisionProvider={(visionProvider) =>
                  handleUpdateAiPreferences({ visionProvider })
                }
                onSaveWeight={handleSaveWeight}
                onDeleteWeight={handleDeleteWeight}
                onSaveMeal={handleSaveMeal}
                onDeleteMeal={handleDeleteMeal}
                onAddWater={handleAddWater}
                onDeleteWater={handleDeleteWater}
                onSaveSleep={handleSaveSleep}
                onDeleteSleep={handleDeleteSleep}
                onUpdateGoals={(goals) => setState((prev) => ({ ...prev, goals }))}
              />
            )}

            {activeTab === "koc" && (
              <CoachView
                todayKey={todayKey}
                fullState={state}
                messages={state.coachMessages}
                cloudProviders={cloudProviders}
                providersLoadState={providersLoadState}
                onRetryProviders={() => refreshCloudProviders(true)}
                aiPreferences={state.aiPreferences}
                onUpdateAiPreferences={handleUpdateAiPreferences}
                onAddMessage={handleAddCoachMessage}
                onUpdateMessageDraftStatus={handleUpdateDraftStatus}
                onConfirmDraft={handleConfirmDraft}
              />
            )}

            {activeTab === "ayarlar" && (
              <SettingsView
                fullState={state}
                goals={state.goals}
                reminders={state.reminders}
                secrets={secrets}
                onUpdateGoals={(goals) => setState((prev) => ({ ...prev, goals }))}
                onUpdateReminders={(reminders) => setState((prev) => ({ ...prev, reminders }))}
                onImportState={(imported) => {
                  setState(imported);
                  showToast("Yedekten geri yüklendi", "success");
                }}
                onResetData={() => {
                  setState(resetAppState());
                  showToast("Tüm veriler sıfırlandı", "info");
                }}
                onSaveSecret={handleSaveSecret}
                onDeleteSecret={handleDeleteSecret}
              />
            )}
          </Suspense>
        </div>
      </main>

      {/* Mobile Bottom Tab Bar with Safe Area Inset */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0f0e0f]/95 backdrop-blur-md border-t border-white/10 pb-[env(safe-area-inset-bottom)]"
        aria-label="Mobil alt gezinme"
      >
        <div className="h-14 grid grid-cols-5 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`min-h-[44px] h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? "text-[#ff9f0a]" : "text-[#9BA1A6]"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[11px] font-medium whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      <TaskModal
        open={taskModalOpen}
        initialDate={taskModalDate}
        editingTask={editingTask}
        programs={state.programs}
        onClose={() => setTaskModalOpen(false)}
        onSave={handleSaveTask}
        onDelete={handleDeleteTask}
      />

      <FocusModeModal
        open={focusModalOpen}
        tasks={state.tasks.filter((t) => t.date === todayKey)}
        initialTaskTitle={focusTaskTitle}
        onClose={() => setFocusModalOpen(false)}
        onCompleteSession={handleCompleteFocus}
      />

      <ToastHost />
    </div>
  );
}

export default App;
