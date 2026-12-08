import type { UploadPhase } from '../../utils/attachmentStatus';
import { phaseText } from '../../utils/attachmentStatus';

/** The bar under a file that is on its way: a filling bar with its percentage while uploading, a moving bar while the server checks it. */
export function FileProgress({ phase, percent, name }: { phase: UploadPhase; percent: number; name: string }) {
  if (phase !== 'uploading' && phase !== 'checking') return null;
  const uploading = phase === 'uploading';
  return (
    <div className="mt-1">
      <div
        role="progressbar" aria-label={`${phaseText(phase, percent)}: ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploading ? Math.round(percent) : undefined}
        className="h-1.5 w-full rounded-full bg-gray-200 overflow-hidden"
      >
        <div className={`h-full rounded-full bg-lira-blue ${uploading ? '' : 'w-1/3 animate-pulse motion-reduce:animate-none'}`} style={uploading ? { width: `${percent}%` } : undefined} />
      </div>
      <p className="text-3xs text-lira-muted mt-0.5">{phaseText(phase, percent)}{uploading ? '' : '…'}</p>
    </div>
  );
}
