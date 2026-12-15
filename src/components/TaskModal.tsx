import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Program, TaskItem, TaskRepeat } from "@/types";

interface TaskModalProps {
  open: boolean;
  initialDate: string;
  editingTask: TaskItem | null;
  programs: Program[];
  onClose: () => void;
  onSave: (task: Omit<TaskItem, "id" | "completed" | "completedAt">, existingId?: string) => void;
  onDelete?: (id: string) => void;
}

const REPEAT_OPTIONS: { value: TaskRepeat; label: string }[] = [
  { value: "none", label: "Tek seferlik" },
  { value: "daily", label: "Her gün" },
  { value: "weekdays", label: "Hafta içi" },
  { value: "weekly", label: "Haftalık" },
];

export const TaskModal: React.FC<TaskModalProps> = ({
  open,
  initialDate,
  editingTask,
  programs,
  onClose,
  onSave,
  onDelete,
}) => {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState("09:00");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [repeat, setRepeat] = useState<TaskRepeat>("none");
  const [programId, setProgramId] = useState(programs[0]?.id ?? "");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    if (editingTask) {
      setTitle(editingTask.title);
      setDate(editingTask.date);
      setTime(editingTask.time);
      setDurationMinutes(editingTask.durationMinutes);
      setRepeat(editingTask.repeat);
      setProgramId(editingTask.programId);
      setNotes(editingTask.notes);
    } else {
      setTitle("");
      setDate(initialDate);
      setTime("09:00");
      setDurationMinutes(30);
      setRepeat("none");
      setProgramId(programs[0]?.id ?? "");
      setNotes("");
    }
  }, [open, editingTask, initialDate, programs]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave(
      {
        title: title.trim(),
        date,
        time,
        durationMinutes: Math.max(5, Math.min(360, Number(durationMinutes) || 30)),
        repeat,
        programId,
        notes: notes.trim(),
      },
      editingTask?.id,
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#17181a] border border-white/10 p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
          <h2 id="task-modal-title" className="text-lg font-semibold text-[#ECEDEE]">
            {editingTask ? "Görevi düzenle" : "Yeni görev ekle"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#9BA1A6] hover:text-[#ECEDEE] hover:bg-white/5 transition-colors"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="task-title" className="block text-sm font-medium text-[#ECEDEE] mb-1.5">
              Görev başlığı
            </label>
            <input
              id="task-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Örn. 30 dakika odaklanmış okuma"
              className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3.5 py-2.5 text-sm text-[#ECEDEE] placeholder:text-[#687076] focus:outline-none focus:border-[#ff9f0a]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="task-date" className="block text-sm font-medium text-[#ECEDEE] mb-1.5">
                Tarih
              </label>
              <input
                id="task-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 py-2 text-sm text-[#ECEDEE] font-mono-tabular focus:outline-none focus:border-[#ff9f0a]"
              />
            </div>

            <div>
              <label htmlFor="task-time" className="block text-sm font-medium text-[#ECEDEE] mb-1.5">
                Saat
              </label>
              <input
                id="task-time"
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 py-2 text-sm text-[#ECEDEE] font-mono-tabular focus:outline-none focus:border-[#ff9f0a]"
              />
            </div>

            <div>
              <label htmlFor="task-duration" className="block text-sm font-medium text-[#ECEDEE] mb-1.5">
                Süre (dk)
              </label>
              <input
                id="task-duration"
                type="number"
                min={5}
                max={360}
                step={5}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 py-2 text-sm text-[#ECEDEE] font-mono-tabular focus:outline-none focus:border-[#ff9f0a]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-program" className="block text-sm font-medium text-[#ECEDEE] mb-1.5">
                Program
              </label>
              <select
                id="task-program"
                value={programId}
                onChange={(e) => setProgramId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 py-2 text-sm text-[#ECEDEE] focus:outline-none focus:border-[#ff9f0a]"
              >
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="task-repeat" className="block text-sm font-medium text-[#ECEDEE] mb-1.5">
                Tekrar
              </label>
              <select
                id="task-repeat"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value as TaskRepeat)}
                className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3 py-2 text-sm text-[#ECEDEE] focus:outline-none focus:border-[#ff9f0a]"
              >
                {REPEAT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="task-notes" className="block text-sm font-medium text-[#ECEDEE] mb-1.5">
              Notlar
            </label>
            <textarea
              id="task-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="İsteğe bağlı kısa hatırlatma veya adım"
              className="w-full rounded-xl bg-[#0f0e0f] border border-white/10 px-3.5 py-2.5 text-sm text-[#ECEDEE] placeholder:text-[#687076] focus:outline-none focus:border-[#ff9f0a]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            {editingTask && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  onDelete(editingTask.id);
                  onClose();
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-[#F87171] hover:bg-[#F87171]/10 transition-colors"
              >
                Görevi sil
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-[#9BA1A6] hover:text-[#ECEDEE] hover:bg-white/5 transition-colors"
              >
                İptal
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold bg-[#ff9f0a] text-[#0f0e0f] hover:bg-[#ffb340] transition-colors"
              >
                {editingTask ? "Değişiklikleri kaydet" : "Görevi kaydet"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
