/**
 * Uygulama genelinde kısa, sessiz geri bildirim için küçük bir pub/sub.
 * Prop-drilling önlemek için App katmanı yalnızca showToast çağırır,
 * ToastHost dinleyip ekranda gösterir.
 */

export type ToastKind = "success" | "info" | "error";

export interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

type Listener = (toast: ToastItem) => void;

const listeners = new Set<Listener>();
let sequence = 0;

export function subscribeToast(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function showToast(message: string, kind: ToastKind = "info"): void {
  sequence += 1;
  const toast: ToastItem = { id: sequence, message, kind };
  listeners.forEach((listener) => listener(toast));
}
