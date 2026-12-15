import React, { useEffect, useState } from "react";
import { Check, Pause, Play, RotateCcw, X } from "lucide-react";
import { TaskItem } from "@/types";

interface FocusModeModalProps {
  open: boolean;
  tasks: TaskItem[];
  initialTaskTitle?: string;
  onClose: () => void;
  onCompleteSession: (taskTitle: string, durationMinutes: number) => void;
}

const PRESET_MINUTES = [15, 25, 45];

export const FocusModeModal: React.FC<FocusModeModalProps> = ({
  open,
  tasks,
  initialTaskTitle,
  onClose,
  onCompleteSession,
}) => {
  const [selectedTitle, setSelectedTitle] = useState(initialTaskTitle || "Derin odak oturumu");
  const [durationMin, setDurationMin] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!open) {
      setRunning(false);
      return;
    }
    const defaultTask = initialTaskTitle || tasks.find((t) => !t.completed)?.title || "Derin odak oturumu";
    setSelectedTitle(defaultTask);
    setDurationMin(25);
    setSecondsLeft(25 * 60);
    setRunning(false);
  }, [open, initialTaskTitle, tasks]);

  useEffect(() => {
    if (!running || !open) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const elapsedMinutes = Math.max(1, Math.round((durationMin * 60 - secondsLeft) / 60) || durationMin);
  const progress = Math.max(0, Math.min(1, 1 - secondsLeft / (durationMin * 60)));

  const handleSelectPreset = (min: number) => {
    setRunning(false);
    setDurationMin(min);
    setSecondsLeft(min * 60);
  };

  const handleFinish = () => {
    setRunning(false);
    onCompleteSession(selectedTitle, elapsedMinutes);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="focus-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#17181a] border border-white/10 p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 id="focus-modal-title" className="text-lg font-semibold text-[#ECEDEE]">
            Odak modu
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#9BA1A6] hover:text-[#ECEDEE] hover:bg-white/5 transition-colors"
            aria-label="Odak modunu kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="mt-1 text-sm text-[#9BA1A6]">
          Tek bir işe odaklan. Süre dolduğunda veya erken bitirdiğinde oturum kaydedilir.
        </p>

        <div className="mt-5">
          <label htmlFor="focus-task-select" className="block text-xs font-medium text-[#9BA1A6] mb-1.5">
            Odaklanılan görev
          </label>
          <input
            id="focus-task-select"
            type="text"
            value={selectedTitle}
            onChange={(e) => setSelectedTitle(e.target.value)}
            className="w-full min-h-[44px] rounded-xl bg-[#0f0e0f] border border-white/10 px-3.5 py-2 text-sm text-[#ECEDEE] focus:outline-none focus:border-[#ff9f0a]"
          />
        </div>

        <div className="mt-4 flex items-center gap-2">
          {PRESET_MINUTES.map((min) => (
            <button
              key={min}
              type="button"
              onClick={() => handleSelectPreset(min)}
              className={`flex-1 min-h-[44px] rounded-xl text-sm font-medium font-mono-tabular transition-colors ${
                durationMin === min
                  ? "bg-[#ff9f0a]/15 text-[#ff9f0a] border border-[#ff9f0a]/40"
                  : "bg-[#0f0e0f] text-[#9BA1A6] border border-white/10 hover:text-[#ECEDEE]"
              }`}
            >
              {min} dk
            </button>
          ))}
        </div>

        <div className="my-7 flex flex-col items-center">
          <div className="relative w-44 h-44 flex items-center justify-center">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="7"
              />
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke="#ff9f0a"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 52}
                strokeDashoffset={2 * Math.PI * 52 * (1 - progress)}
                className="transition-all duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-4xl font-semibold font-mono-tabular text-[#ECEDEE]">
                {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
              </span>
              <span className="mt-1 text-xs text-[#9BA1A6]">
                {running ? "Odak sürüyor" : secondsLeft === 0 ? "Süre tamamlandı" : "Hazır"}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setRunning((prev) => !prev)}
            className="flex-1 min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-[#ff9f0a] text-[#0f0e0f] font-semibold text-sm hover:bg-[#ffb340] transition-colors"
          >
            {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span>{running ? "Duraklat" : "Başlat"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRunning(false);
              setSecondsLeft(durationMin * 60);
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#0f0e0f] border border-white/10 text-[#9BA1A6] hover:text-[#ECEDEE] transition-colors"
            aria-label="Süreyi sıfırla"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleFinish}
            className="min-h-[44px] px-4 flex items-center justify-center gap-1.5 rounded-xl bg-[#4ADE80]/15 border border-[#4ADE80]/30 text-[#4ADE80] text-sm font-medium hover:bg-[#4ADE80]/25 transition-colors"
          >
            <Check className="w-4 h-4" />
            <span>Bitir</span>
          </button>
        </div>
      </div>
    </div>
  );
};
