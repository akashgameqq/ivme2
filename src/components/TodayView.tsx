import React, { useMemo, useState } from "react";
import {
  CalendarPlus,
  Check,
  Clock,
  Edit3,
  Flame,
  FolderPlus,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import { DayReflection, FocusSession, Program, TaskItem } from "@/types";
import { addDays, formatShortTurkishDate, formatTurkishDate } from "@/lib/dateUtils";

interface TodayViewProps {
  todayKey: string;
  tasks: TaskItem[];
  programs: Program[];
  reflections: DayReflection[];
  focusSessions: FocusSession[];
  streak: number;
  inAppRemindersEnabled: boolean;
  onToggleTask: (id: string) => void;
  onOpenAddTask: (date?: string) => void;
  onOpenEditTask: (task: TaskItem) => void;
  onStartFocus: (taskTitle?: string) => void;
  onRescheduleMissed: (taskId: string, targetDate: string) => { skippedDuplicate: boolean };
  onSaveReflection: (date: string, rating: number, note: string) => void;
  onAddProgram: (name: string, description: string) => void;
  onDeleteProgram: (id: string) => void;
}

const REPEAT_LABELS: Record<TaskItem["repeat"], string> = {
  none: "Tek seferlik",
  daily: "Her gün",
  weekdays: "Hafta içi",
  weekly: "Haftalık",
};

export const TodayView: React.FC<TodayViewProps> = ({
  todayKey,
  tasks,
  programs,
  reflections,
  focusSessions,
  streak,
  inAppRemindersEnabled,
  onToggleTask,
  onOpenAddTask,
  onOpenEditTask,
  onStartFocus,
  onRescheduleMissed,
  onSaveReflection,
  onAddProgram,
  onDeleteProgram,
}) => {
  const [selectedProgramFilter, setSelectedProgramFilter] = useState<string>("all");
  const [rescheduleNotice, setRescheduleNotice] = useState<string | null>(null);
  const [newProgramName, setNewProgramName] = useState("");
  const [newProgramDesc, setNewProgramDesc] = useState("");
  const [showProgramForm, setShowProgramForm] = useState(false);

  const todayReflection = reflections.find((r) => r.date === todayKey);
  const [rating, setRating] = useState<number>(todayReflection?.rating ?? 4);
  const [reflectionNote, setReflectionNote] = useState<string>(todayReflection?.note ?? "");
  const [reflectionSavedMsg, setReflectionSavedMsg] = useState<string | null>(null);

  React.useEffect(() => {
    setRating(todayReflection?.rating ?? 4);
    setReflectionNote(todayReflection?.note ?? "");
  }, [todayReflection?.rating, todayReflection?.note]);

  const activeProgramFilter =
    selectedProgramFilter === "all" || programs.some((p) => p.id === selectedProgramFilter)
      ? selectedProgramFilter
      : "all";

  const todayTasks = useMemo(() => {
    return tasks
      .filter((t) => t.date === todayKey)
      .filter((t) => (activeProgramFilter === "all" ? true : t.programId === activeProgramFilter))
      .sort((a, b) => a.time.localeCompare(b.time));
  }, [tasks, todayKey, activeProgramFilter]);

  const allTodayTasks = useMemo(() => tasks.filter((t) => t.date === todayKey), [tasks, todayKey]);
  const completedCount = allTodayTasks.filter((t) => t.completed).length;
  const totalCount = allTodayTasks.length;
  const completionRate = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);

  const missedTasks = useMemo(() => {
    return tasks
      .filter((t) => t.date < todayKey && !t.completed)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [tasks, todayKey]);

  const nextTask = allTodayTasks
    .filter((t) => !t.completed)
    .sort((a, b) => a.time.localeCompare(b.time))[0];

  const weeklyStats = useMemo(() => {
    let planned = 0;
    let done = 0;
    const days: { dateKey: string; shortLabel: string; done: number; planned: number; pct: number }[] = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = addDays(todayKey, -i);
      const dt = tasks.filter((t) => t.date === d);
      const dDone = dt.filter((t) => t.completed).length;
      const dPlanned = dt.length;
      planned += dPlanned;
      done += dDone;
      const [y, m, day] = d.split("-").map(Number);
      const shortLabel = new Intl.DateTimeFormat("tr-TR", { weekday: "short" }).format(
        new Date(y, m - 1, day),
      );
      days.push({
        dateKey: d,
        shortLabel,
        done: dDone,
        planned: dPlanned,
        pct: dPlanned === 0 ? 0 : Math.round((dDone / dPlanned) * 100),
      });
    }
    const weekStart = addDays(todayKey, -6);
    const focusMin = focusSessions
      .filter((s) => s.completedAt.slice(0, 10) >= weekStart)
      .reduce((sum, s) => sum + s.durationMinutes, 0);
    return { planned, done, focusMin, days };
  }, [tasks, focusSessions, todayKey]);

  const programMap = useMemo(() => {
    const map = new Map<string, Program>();
    programs.forEach((p) => map.set(p.id, p));
    return map;
  }, [programs]);

  const handleReschedule = (taskId: string, targetDate: string) => {
    const res = onRescheduleMissed(taskId, targetDate);
    if (res.skippedDuplicate) {
      setRescheduleNotice(
        `${formatShortTurkishDate(targetDate)} için bu tekrarlı görev zaten planlı; yinelenen kopya eklenmedi.`,
      );
    } else {
      setRescheduleNotice(`Görev ${formatShortTurkishDate(targetDate)} tarihine yeniden planlandı.`);
    }
  };

  const handleProgramSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProgramName.trim()) return;
    onAddProgram(newProgramName.trim(), newProgramDesc.trim());
    setNewProgramName("");
    setNewProgramDesc("");
    setShowProgramForm(false);
  };

  const handleReflectionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveReflection(todayKey, rating, reflectionNote.trim());
    setReflectionSavedMsg("Gün sonu değerlendirmesi kaydedildi.");
    window.setTimeout(() => setReflectionSavedMsg(null), 3000);
  };

  return (
    <div className="space-y-6">
      {/* Top Hero Summary Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 rounded-2xl bg-[#17181a] border border-white/10 p-6 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm text-[#9BA1A6]">{formatTurkishDate(todayKey)}</p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-[#ECEDEE] text-balance">
                Bugünün programı
              </h1>
              <p className="mt-2 text-sm text-[#9BA1A6] max-w-xl">
                {nextTask
                  ? `Sıradaki adım: ${nextTask.title} · saat ${nextTask.time}`
                  : totalCount > 0
                    ? "Bugünkü tüm planlı görevlerini tamamladın."
                    : "Bugün için henüz görev eklenmemiş."}
              </p>
            </div>

            {/* Progress Ring */}
            <div className="shrink-0 relative w-20 h-20 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 80 80">
                <circle
                  cx="40"
                  cy="40"
                  r="34"
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="6"
                />
                <circle
                  cx="40"
                  cy="40"
                  r="34"
                  fill="none"
                  stroke={completionRate === 100 && totalCount > 0 ? "#4ADE80" : "#ff9f0a"}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 34}
                  strokeDashoffset={2 * Math.PI * 34 * (1 - completionRate / 100)}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-base font-semibold font-mono-tabular text-[#ECEDEE]">
                  %{completionRate}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-sm text-[#9BA1A6]">
              <span className="font-mono-tabular text-[#ECEDEE]">
                {completedCount}/{totalCount} görev tamamlandı
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 text-[#ff9f0a] font-mono-tabular">
                <Flame className="w-4 h-4" />
                {streak} gün seri
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onStartFocus(nextTask?.title)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-white/10 bg-[#0f0e0f] text-sm font-medium text-[#ECEDEE] hover:border-[#ff9f0a]/50 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 text-[#ff9f0a]" />
                <span>Odak başlat</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAddTask(todayKey)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#ff9f0a] text-[#0f0e0f] text-sm font-semibold hover:bg-[#ffb340] transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Görev ekle</span>
              </button>
            </div>
          </div>
        </section>

        {/* Weekly Consistency & Summary */}
        <section className="lg:col-span-5 rounded-2xl bg-[#17181a] border border-white/10 p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#ECEDEE]">Haftalık düzenlilik</h2>
            <p className="mt-1 text-sm text-[#9BA1A6]">
              Son 7 gündeki görev tamamlama ve odak oturumların.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-[#0f0e0f] border border-white/10 p-3.5">
              <p className="text-xs text-[#9BA1A6]">Tamamlanan</p>
              <p className="mt-1 text-xl font-semibold font-mono-tabular text-[#4ADE80]">
                {weeklyStats.done}
              </p>
            </div>
            <div className="rounded-xl bg-[#0f0e0f] border border-white/10 p-3.5">
              <p className="text-xs text-[#9BA1A6]">Planlanan</p>
              <p className="mt-1 text-xl font-semibold font-mono-tabular text-[#ECEDEE]">
                {weeklyStats.planned}
              </p>
            </div>
            <div className="rounded-xl bg-[#0f0e0f] border border-white/10 p-3.5">
              <p className="text-xs text-[#9BA1A6]">Odak süresi</p>
              <p className="mt-1 text-xl font-semibold font-mono-tabular text-[#ff9f0a]">
                {weeklyStats.focusMin} dk
              </p>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-white/10">
            <div className="grid grid-cols-7 gap-2 items-end h-20">
              {weeklyStats.days.map((d) => (
                <div key={d.dateKey} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <div className="w-full h-12 rounded-lg bg-[#0f0e0f] border border-white/5 flex items-end overflow-hidden p-0.5">
                    <div
                      className={`w-full rounded-md transition-all duration-300 ${
                        d.pct === 100 && d.planned > 0 ? "bg-[#4ADE80]" : "bg-[#ff9f0a]"
                      }`}
                      style={{ height: `${d.planned === 0 ? 8 : Math.max(14, d.pct)}%`, opacity: d.planned === 0 ? 0.2 : 1 }}
                      title={`${d.shortLabel}: ${d.done}/${d.planned}`}
                    />
                  </div>
                  <span className="text-[11px] text-[#9BA1A6] capitalize">{d.shortLabel}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Missed Tasks Reminder Card */}
      {inAppRemindersEnabled && missedTasks.length > 0 && (
        <section className="rounded-2xl bg-[#17181a] border border-[#ff9f0a]/30 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#ECEDEE]">
                Tamamlanmamış önceki görevler ({missedTasks.length})
              </h2>
              <p className="text-sm text-[#9BA1A6]">
                Geciken görevleri bugüne veya yarına güvenle yeniden planlayabilirsin.
              </p>
            </div>
          </div>

          {rescheduleNotice && (
            <p className="mt-3 text-sm text-[#4ADE80]">{rescheduleNotice}</p>
          )}

          <div className="mt-4 divide-y divide-white/10">
            {missedTasks.map((task) => (
              <div
                key={task.id}
                className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-medium text-[#ECEDEE]">{task.title}</p>
                  <p className="text-xs text-[#9BA1A6] font-mono-tabular">
                    {formatShortTurkishDate(task.date)} · {task.time} · {REPEAT_LABELS[task.repeat]}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleReschedule(task.id, todayKey)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0f0e0f] border border-white/10 text-xs font-medium text-[#ECEDEE] hover:border-[#ff9f0a] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <CalendarPlus className="w-3.5 h-3.5 text-[#ff9f0a]" />
                    <span>Bugüne al</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReschedule(task.id, addDays(todayKey, 1))}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0f0e0f] border border-white/10 text-xs font-medium text-[#9BA1A6] hover:text-[#ECEDEE] transition-colors whitespace-nowrap"
                  >
                    Yarına ertele
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Content Split: Task List + Programs / End-of-day Reflection */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-2xl bg-[#17181a] border border-white/10 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
            <h2 className="text-lg font-semibold text-[#ECEDEE]">Günlük akış</h2>
            <div className="flex flex-wrap items-center gap-1.5 bg-[#0f0e0f] p-1 rounded-xl border border-white/10">
              <button
                type="button"
                onClick={() => setSelectedProgramFilter("all")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  activeProgramFilter === "all"
                    ? "bg-[#ff9f0a] text-[#0f0e0f]"
                    : "text-[#9BA1A6] hover:text-[#ECEDEE]"
                }`}
              >
                Tümü
              </button>
              {programs.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedProgramFilter(p.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    activeProgramFilter === p.id
                      ? "bg-[#ff9f0a] text-[#0f0e0f]"
                      : "text-[#9BA1A6] hover:text-[#ECEDEE]"
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          {todayTasks.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-[#9BA1A6]">Seçili filtre için bugüne ait görev yok.</p>
              <button
                type="button"
                onClick={() => onOpenAddTask(todayKey)}
                className="mt-4 min-h-[44px] px-4 py-2 rounded-xl bg-[#0f0e0f] border border-white/10 text-sm font-medium text-[#ff9f0a] hover:border-[#ff9f0a] transition-colors"
              >
                İlk görevi ekle
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-white/10 mt-2">
              {todayTasks.map((task) => {
                const prog = programMap.get(task.programId);
                return (
                  <li key={task.id} className="py-3.5 flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => onToggleTask(task.id)}
                      className={`mt-0.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border transition-colors shrink-0 ${
                        task.completed
                          ? "bg-[#4ADE80]/15 border-[#4ADE80]/50 text-[#4ADE80]"
                          : "bg-[#0f0e0f] border-white/15 text-transparent hover:border-[#ff9f0a]"
                      }`}
                      aria-label={
                        task.completed
                          ? `${task.title} görevini yapılmadı işaretle`
                          : `${task.title} görevini tamamlandı işaretle`
                      }
                    >
                      <Check className="w-5 h-5" />
                    </button>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-base font-medium leading-snug ${
                            task.completed ? "line-through text-[#687076]" : "text-[#ECEDEE]"
                          }`}
                        >
                          {task.title}
                        </p>
                        <button
                          type="button"
                          onClick={() => onOpenEditTask(task)}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#9BA1A6] hover:text-[#ECEDEE] hover:bg-white/5 transition-colors shrink-0"
                          aria-label={`${task.title} görevini düzenle`}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#9BA1A6]">
                        <span className="inline-flex items-center gap-1 font-mono-tabular">
                          <Clock className="w-3.5 h-3.5" />
                          {task.time}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{task.durationMinutes} dk</span>
                        {prog && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{prog.name}</span>
                          </>
                        )}
                        {task.repeat !== "none" && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{REPEAT_LABELS[task.repeat]}</span>
                          </>
                        )}
                      </div>

                      {task.notes && (
                        <p className="mt-1.5 text-xs text-[#9BA1A6] leading-relaxed">{task.notes}</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right column: Programs + End of Day Reflection */}
        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-2xl bg-[#17181a] border border-white/10 p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-[#ECEDEE]">Programlar</h2>
              <button
                type="button"
                onClick={() => setShowProgramForm((prev) => !prev)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0f0e0f] border border-white/10 text-xs font-medium text-[#ff9f0a] hover:border-[#ff9f0a]/50 transition-colors inline-flex items-center gap-1.5"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Yeni program</span>
              </button>
            </div>

            {showProgramForm && (
              <form onSubmit={handleProgramSubmit} className="mt-4 space-y-3 p-3.5 rounded-xl bg-[#0f0e0f] border border-white/10">
                <input
                  type="text"
                  required
                  value={newProgramName}
                  onChange={(e) => setNewProgramName(e.target.value)}
                  placeholder="Program adı (örn. Akşam Toparlanma)"
                  className="w-full min-h-[40px] rounded-lg bg-[#17181a] border border-white/10 px-3 text-sm text-[#ECEDEE] placeholder:text-[#687076] focus:outline-none focus:border-[#ff9f0a]"
                />
                <input
                  type="text"
                  value={newProgramDesc}
                  onChange={(e) => setNewProgramDesc(e.target.value)}
                  placeholder="Kısa açıklama"
                  className="w-full min-h-[40px] rounded-lg bg-[#17181a] border border-white/10 px-3 text-sm text-[#ECEDEE] placeholder:text-[#687076] focus:outline-none focus:border-[#ff9f0a]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowProgramForm(false)}
                    className="px-3 py-1.5 text-xs text-[#9BA1A6] hover:text-[#ECEDEE]"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-lg bg-[#ff9f0a] text-[#0f0e0f] text-xs font-semibold"
                  >
                    Oluştur
                  </button>
                </div>
              </form>
            )}

            <ul className="mt-4 divide-y divide-white/10">
              {programs.map((prog) => {
                const count = tasks.filter((t) => t.programId === prog.id && t.date === todayKey).length;
                return (
                  <li key={prog.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-[#ECEDEE]">{prog.name}</p>
                      <p className="text-xs text-[#9BA1A6] mt-0.5">
                        {prog.description || "Açıklama yok"} · Bugün {count} görev
                      </p>
                    </div>
                    {programs.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteProgram(prog.id)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#687076] hover:text-[#F87171] transition-colors"
                        aria-label={`${prog.name} programını sil`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          {/* End-of-day Reflection */}
          <section className="rounded-2xl bg-[#17181a] border border-white/10 p-6">
            <h2 className="text-lg font-semibold text-[#ECEDEE]">Gün sonu değerlendirmesi</h2>
            <p className="mt-1 text-sm text-[#9BA1A6]">
              Bugünü nasıl geçirdiğini kısaca puanla ve yarın için not bırak.
            </p>

            <form onSubmit={handleReflectionSubmit} className="mt-4 space-y-3">
              <div>
                <span className="block text-xs text-[#9BA1A6] mb-2">Günün verimliliği (1–5)</span>
                <div className="grid grid-cols-5 gap-2">
                  {[1, 2, 3, 4, 5].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setRating(num)}
                      className={`min-h-[44px] rounded-xl text-sm font-semibold font-mono-tabular transition-colors ${
                        rating === num
                          ? "bg-[#ff9f0a] text-[#0f0e0f]"
                          : "bg-[#0f0e0f] border border-white/10 text-[#9BA1A6] hover:text-[#ECEDEE]"
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={2}
                value={reflectionNote}
                onChange={(e) => setReflectionNote(e.target.value)}
                placeholder="Bugün ne iyi gitti? Yarın neyi sadeleştirebilirsin?"
                className="w-full rounded-xl bg-[#0f0e0f] border border-white/10 px-3.5 py-2.5 text-sm text-[#ECEDEE] placeholder:text-[#687076] focus:outline-none focus:border-[#ff9f0a]"
              />

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-[#4ADE80]">{reflectionSavedMsg ?? ""}</span>
                <button
                  type="submit"
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0f0e0f] border border-white/10 text-sm font-medium text-[#ECEDEE] hover:border-[#ff9f0a] transition-colors"
                >
                  Değerlendirmeyi kaydet
                </button>
              </div>
            </form>

            {focusSessions.length > 0 && (
              <div className="mt-5 pt-4 border-t border-white/10">
                <h3 className="text-xs font-medium text-[#9BA1A6] mb-2">Son odak oturumları</h3>
                <ul className="space-y-1.5 text-xs">
                  {focusSessions.slice(0, 3).map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2 text-[#ECEDEE]">
                      <span className="truncate">{s.taskTitle}</span>
                      <span className="font-mono-tabular text-[#ff9f0a] shrink-0">
                        {s.durationMinutes} dk
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
