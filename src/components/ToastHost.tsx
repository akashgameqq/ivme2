import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, Info, XCircle } from "lucide-react";
import { subscribeToast, ToastItem, ToastKind } from "@/lib/toast";

const TOAST_DURATION_MS = 2600;
const MAX_VISIBLE = 3;

const KIND_PRESENTATION: Record<
  ToastKind,
  { icon: React.ComponentType<{ className?: string }>; tone: string }
> = {
  success: { icon: CheckCircle2, tone: "text-[#30d158]" },
  info: { icon: Info, tone: "text-[#ff9f0a]" },
  error: { icon: XCircle, tone: "text-[#ff453a]" },
};

export const ToastHost: React.FC = () => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.length = 0;
    };
  }, []);

  useEffect(
    () =>
      subscribeToast((toast) => {
        setToasts((prev) => [...prev, toast].slice(-MAX_VISIBLE));
        const timer = window.setTimeout(() => {
          setToasts((prev) => prev.filter((item) => item.id !== toast.id));
        }, TOAST_DURATION_MS);
        timersRef.current.push(timer);
      }),
    [],
  );

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 pointer-events-none md:bottom-6"
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const { icon: Icon, tone } = KIND_PRESENTATION[toast.kind];
        return (
          <div
            key={toast.id}
            className="toast-in pointer-events-auto w-full max-w-sm rounded-xl border border-white/10 bg-[#17181a] px-4 py-3 shadow-lg shadow-black/40 flex items-center gap-3"
          >
            <Icon className={`w-4 h-4 shrink-0 ${tone}`} />
            <span className="text-sm text-[#ECEDEE] leading-snug">{toast.message}</span>
          </div>
        );
      })}
    </div>
  );
};
