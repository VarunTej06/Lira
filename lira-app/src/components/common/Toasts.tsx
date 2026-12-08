import { useSyncExternalStore } from 'react';
import { CircleCheck, ShieldAlert, TriangleAlert, X } from 'lucide-react';
import { dismissToast, snapshot, subscribe, type Toast, type ToastKind } from './toastStore';

const LOOK: Record<ToastKind, { box: string; icon: typeof CircleCheck }> = {
  success: { box: 'bg-emerald-50 border-emerald-200 text-emerald-800', icon: CircleCheck },
  danger: { box: 'bg-red-50 border-red-200 text-red-800', icon: ShieldAlert },
  warning: { box: 'bg-amber-50 border-amber-200 text-amber-800', icon: TriangleAlert },
};

function ToastCard({ toast, onView }: { toast: Toast; onView: (ticketId: number) => void }) {
  const { box, icon: Icon } = LOOK[toast.kind];
  const { view } = toast;
  return (
    <li role={toast.kind === 'success' ? 'status' : 'alert'} className={`pointer-events-auto flex items-start gap-2 w-80 max-w-full px-3 py-2.5 border rounded-lg ${box}`}>
      <Icon className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold break-words">{toast.text}</p>
        {toast.detail && <p className="text-2xs">{toast.detail}</p>}
      </div>
      {view && <button type="button" onClick={() => { onView(view.ticketId); dismissToast(toast.id); }} className="text-xs font-semibold underline cursor-pointer">View</button>}
      <button type="button" onClick={() => { dismissToast(toast.id); }} aria-label={`Close: ${toast.text}`} title="Close" className="p-0.5 rounded cursor-pointer"><X className="w-3.5 h-3.5" aria-hidden="true" /></button>
    </li>
  );
}

/**
 * The one popup area of the app, bottom right: file uploads and their scan results (ADR-0016) use it, and any later popup should.
 * It does not animate, so there is nothing to switch off for reduced motion. Mount it once, in the app layout.
 */
export function ToastsHost({ onView }: { onView: (ticketId: number) => void }) {
  const toasts = useSyncExternalStore(subscribe, snapshot, snapshot);
  if (toasts.length === 0) return null;
  return (
    <ul aria-label="Popups" className="fixed bottom-4 right-4 z-[400] flex flex-col gap-2 items-end pointer-events-none">
      {toasts.map(t => <ToastCard key={t.id} toast={t} onView={onView} />)}
    </ul>
  );
}
