import { CheckCircle2, AlertCircle } from 'lucide-react';
import type { NavToast } from './useBackupActions';

/** Toast feedback banner at the bottom right of the page. */
export function NavToastBanner({ toast }: { toast: NavToast }) {
  return (
    <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl border text-xs font-semibold animate-scale-in transition-all ${
      toast.type === 'error'
        ? 'bg-red-900/95 text-red-100 border-red-700'
        : 'bg-lira-nav/95 text-white border-white/20'
    }`}>
      {toast.type === 'error' ? (
        <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0" />
      ) : (
        <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
      )}
      <span>{toast.message}</span>
    </div>
  );
}
