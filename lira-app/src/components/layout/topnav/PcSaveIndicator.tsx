import { HardDrive } from 'lucide-react';
import { saveToDiskNow } from '../../../services/localDiskSync';

interface PcSaveIndicatorProps {
  status: string;
  filePath: string;
  showToast: (message: string, type?: 'success' | 'error') => void;
}

/** Local PC storage indicator: click to save to this computer's disk now. */
export function PcSaveIndicator({ status, filePath, showToast }: PcSaveIndicatorProps) {
  return (
    <button
      type="button"
      onClick={async () => {
        const ok = await saveToDiskNow();
        showToast(
          ok ? 'Workspace saved to local PC disk (data/spaces/*.json)!' : 'Failed to save to PC disk',
          ok ? 'success' : 'error'
        );
      }}
      className="hidden lg:flex items-center gap-1.5 px-2 py-1 text-xs text-lira-text hover:opacity-70 transition-opacity cursor-pointer"
      title={`Saved locally on your PC in: ${filePath}\nClick to force save now.`}
    >
      <HardDrive className="w-4 h-4" />
      {status === 'saving' ? (
        <>
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
          <span className="text-2xs font-medium">Saving to PC…</span>
        </>
      ) : status === 'error' ? (
        <>
          <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
          <span className="text-2xs font-medium">Save error</span>
        </>
      ) : (
        <>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          <span className="text-2xs font-medium">PC Saved</span>
        </>
      )}
    </button>
  );
}
