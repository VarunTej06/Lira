export type ToastKind = 'success' | 'danger' | 'warning';

export interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
  detail?: string;
  /** Opens a ticket: the host decides how, so the store knows nothing of screens. */
  view?: { ticketId: number };
}

/** A success closes by itself; danger and warning stay until the person closes them, because they say something was not added. */
export const AUTO_CLOSE_MS = 5000;

let toasts: readonly Toast[] = [];
let counter = 0;
const timers = new Map<number, number>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => { l(); });

export const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const snapshot = (): readonly Toast[] => toasts;

export function dismissToast(id: number): void {
  window.clearTimeout(timers.get(id));
  timers.delete(id);
  toasts = toasts.filter(t => t.id !== id);
  emit();
}

/** Shows a popup in the shared area and returns its id. */
export function pushToast(toast: Omit<Toast, 'id'>): number {
  counter += 1;
  const id = counter;
  toasts = [...toasts, { ...toast, id }];
  if (toast.kind === 'success') timers.set(id, window.setTimeout(() => { dismissToast(id); }, AUTO_CLOSE_MS));
  emit();
  return id;
}

/** For tests: drops every popup and timer. */
export function clearToasts(): void {
  timers.forEach(t => { window.clearTimeout(t); });
  timers.clear();
  toasts = [];
  emit();
}
