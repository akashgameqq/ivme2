import React, { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Edit3, Plus } from "lucide-react";
import { Program, TaskItem } from "@/types";
import { formatTurkishDate, getMonthGrid, getTurkishMonthYear } from "@/lib/dateUtils";

interface CalendarViewProps {
  todayKey: string;
  tasks: TaskItem[];
  programs: Program[];
  onToggleTask: (id: string) => void;
  onOpenAddTask: (date: string) => void;
  onOpenEditTask: (task: TaskItem) => void;
}

const WEEKDAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

export const CalendarView: React.FC<CalendarViewProps> = ({
  todayKey,
  tasks,
  programs,
  onToggleTask,
  onOpenAddTask,
  onOpenEditTask,
}) => {
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const initialDateObj = useMemo(() => {
    const [y, m] = todayKey.split("-").map(Number);
    return { year: y, monthIndex: m - 1 };
  }, [todayKey]);

  const [viewYear, setViewYear] = useState(initialDateObj.year);
  const [viewMonth, setViewMonth] = useState(initialDateObj.monthIndex);

  const cells = useMemo(() => getMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const t of tasks) {
      const arr = map.get(t.date) ?? [];
      arr.push(t);
      map.set(t.date, arr);
    }
    return map;
  }, [tasks]);

  const programMap = useMemo(() => {
    const map = new Map<string, Program>();
    programs.forEach((p) => map.set(p.id, p));
    return map;
  }, [programs]);

  const selectedTasks = useMemo(() => {
    return [...(tasksByDate.get(selectedDate) ?? [])].sort((a, b) => a.time.localeCompare(b.time));
  }, [tasksByDate, selectedDate]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Monthly Grid */}
      <section className="lg:col-span-7 rounded-2xl bg-[#17181a] border border-white/10 p-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <h1 className="text-xl font-semibold text-[#ECEDEE] capitalize">
              {getTurkishMonthYear(viewYear, viewMonth)}
            </h1>
            <p className="mt-0.5 text-xs text-[#9BA1A6]">
              Planlı, tamamlanan ve kaçırılan görevleri görmek için bir güne dokun.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={goPrevMonth}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#0f0e0f] border border-white/10 text-[#9BA1A6] hover:text-[#ECEDEE] transition-colors"
              aria-label="Önceki ay"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#0f0e0f] border border-white/10 text-[#9BA1A6] hover:text-[#ECEDEE] transition-colors"
              aria-label="Sonraki ay"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-7 gap-1.5 text-center">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-1.5 text-xs font-medium text-[#9BA1A6]">
              {day}
            </div>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1.5">
          {cells.map((dateKey, index) => {
            if (!dateKey) {
              return <div key={`empty_${index}`} className="min-h-[58px]" />;
            }

            const dayNumber = Number(dateKey.split("-")[2]);
            const dayTasks = tasksByDate.get(dateKey) ?? [];
            const doneCount = dayTasks.filter((t) => t.completed).length;
            const missedCount =
              dateKey < todayKey ? dayTasks.filter((t) => !t.completed).length : 0;
            const plannedCount =
              dateKey >= todayKey ? dayTasks.filter((t) => !t.completed).length : 0;

            const isSelected = dateKey === selectedDate;
            const isToday = dateKey === todayKey;

            return (
              <button
                key={dateKey}
                type="button"
                onClick={() => setSelectedDate(dateKey)}
                className={`min-h-[60px] rounded-xl p-2 flex flex-col items-center justify-between border transition-colors ${
                  isSelected
                    ? "bg-[#ff9f0a]/15 border-[#ff9f0a] text-[#ECEDEE]"
                    : isToday
                      ? "bg-[#0f0e0f] border-white/25 text-[#ECEDEE]"
                      : "bg-[#0f0e0f] border-white/5 text-[#ECEDEE] hover:border-white/20"
                }`}
              >
                <span
                  className={`text-sm font-mono-tabular ${
                    isSelected ? "font-semibold text-[#ff9f0a]" : ""
                  }`}
                >
                  {dayNumber}
                </span>

                <div className="flex items-center gap-1 text-[10px] font-mono-tabular">
                  {doneCount > 0 && <span className="text-[#4ADE80]">{doneCount}✓</span>}
                  {plannedCount > 0 && <span className="text-[#ff9f0a]">{plannedCount}•</span>}
                  {missedCount > 0 && <span className="text-[#F87171]">{missedCount}!</span>}
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center gap-4 text-xs text-[#9BA1A6]">
          <span>
            <span className="text-[#4ADE80] font-mono-tabular">✓</span> Tamamlanan
          </span>
          <span>
            <span className="text-[#ff9f0a] font-mono-tabular">•</span> Planlanan
          </span>
          <span>
            <span className="text-[#F87171] font-mono-tabular">!</span> Kaçırılan
          </span>
        </div>
      </section>

      {/* Selected Day Panel */}
      <section className="lg:col-span-5 rounded-2xl bg-[#17181a] border border-white/10 p-6">
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/10">
          <div>
            <h2 className="text-lg font-semibold text-[#ECEDEE]">
              {formatTurkishDate(selectedDate)}
            </h2>
            <p className="mt-0.5 text-xs text-[#9BA1A6] font-mono-tabular">
              {selectedTasks.length} görev
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenAddTask(selectedDate)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#ff9f0a] text-[#0f0e0f] text-xs font-semibold hover:bg-[#ffb340] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Bu güne ekle</span>
          </button>
        </div>

        {selectedTasks.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm text-[#9BA1A6]">
              {selectedDate} tarihi için planlanmış görev bulunmuyor.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-white/10 mt-2">
            {selectedTasks.map((task) => {
              const prog = programMap.get(task.programId);
              const isMissed = task.date < todayKey && !task.completed;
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
                    aria-label={`${task.title} durumunu değiştir`}
                  >
                    <Check className="w-5 h-5" />
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={`text-sm font-medium ${
                          task.completed ? "line-through text-[#687076]" : "text-[#ECEDEE]"
                        }`}
                      >
                        {task.title}
                      </p>
                      <button
                        type="button"
                        onClick={() => onOpenEditTask(task)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#9BA1A6] hover:text-[#ECEDEE]"
                        aria-label="Görevi düzenle"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-[#9BA1A6] font-mono-tabular">
                      {task.time} · {task.durationMinutes} dk
                      {prog ? ` · ${prog.name}` : ""}
                      {isMissed ? " · Gecikmiş" : ""}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
