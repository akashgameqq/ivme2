import React, { useEffect, useMemo, useState } from "react";
import { CalendarDays, CheckSquare, HeartPulse, MessageSquare, Plus, Settings } from "lucide-react";
import {
  AppState,
  AppTab,
  CoachMessage,
  MealEntry,
  ParsedCommandDraft,
  SleepEntry,
  TaskItem,
  WeightEntry,
} from "@/types";
import { generateId, getCurrentTimeHHMM, toLocalDateKey } from "@/lib/dateUtils";
import {
  computeCompletionStreak,
  ensureNextRecurringOccurrence,
  loadAppState,
  rescheduleTaskToDate,
  resetAppState,
  saveAppState,
} from "@/lib/storage";
import { TodayView } from "@/components/TodayView";
import { CalendarView } from "@/components/CalendarView";
import { HealthView } from "@/components/HealthView";
import { CoachView } from "@/components/CoachView";
import { SettingsView } from "@/components/SettingsView";
import { TaskModal } from "@/components/TaskModal";
import { FocusModeModal } from "@/components/FocusModeModal";

const NAV_ITEMS: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "bugun", label: "Bugün", icon: CheckSquare },
  { id: "takvim", label: "Takvim", icon: CalendarDays },
  { id: "saglik", label: "Sağlık", icon: HeartPulse },
  { id: "koc", label: "Koç", icon: MessageSquare },
  { id: "ayarlar", label: "Ayarlar", icon: Settings },
];

export function App() {
  const [state, setState] = useState<AppState>(() => loadAppState());
  const [activeTab, setActiveTab] = useState<AppTab>("bugun");
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskModalDate, setTaskModalDate] = useState(() => toLocalDateKey());
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [focusModalOpen, setFocusModalOpen] = useState(false);
  const [focusTaskTitle, setFocusTaskTitle] = useState<string | undefined>(undefined);

  const todayKey = toLocalDateKey();

  useEffect(() => {
    saveAppState(state);
  }, [state]);

  const streak = useMemo(
    () => computeCompletionStreak(state.tasks, todayKey),
    [state.tasks, todayKey],
  );

  const todayWaterMl = useMemo(
    () =>
      state.waterLogs
        .filter((w) => w.date === todayKey)
        .reduce((sum, w) => sum + w.ml, 0),
    [state.waterLogs, todayKey],
  );

  const pendingTodayTasksCount = useMemo(
    () => state.tasks.filter((t) => t.date === todayKey && !t.completed).length,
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

  return (
    <div className="min-h-screen bg-[#0f0e0f] text-[#ECEDEE] pb-20 md:pb-10">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-[#0f0e0f]/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab("bugun")}
            className="text-lg font-bold tracking-tight text-[#ECEDEE] whitespace-nowrap shrink-0"
          >
            İvme
          </button>

          <nav className="hidden md:flex items-center gap-6" aria-label="Ana gezinme">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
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
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#ff9f0a] text-[#0f0e0f] text-xs font-semibold hover:bg-[#ffb340] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Yeni görev</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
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
            messages={state.coachMessages}
            pendingTasksCount={pendingTodayTasksCount}
            todayWaterMl={todayWaterMl}
            dailyWaterGoalMl={state.goals.dailyWaterMl}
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
            onUpdateGoals={(goals) => setState((prev) => ({ ...prev, goals }))}
            onUpdateReminders={(reminders) => setState((prev) => ({ ...prev, reminders }))}
            onImportState={(imported) => setState(imported)}
            onResetData={() => setState(resetAppState())}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#0f0e0f]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-5 items-center"
        aria-label="Mobil alt gezinme"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-1 transition-colors ${
                active ? "text-[#ff9f0a]" : "text-[#9BA1A6]"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] font-medium whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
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
    </div>
  );
}

export default App;
