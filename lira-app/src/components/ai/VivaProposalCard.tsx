import { Check, RotateCcw, X } from 'lucide-react';
import type { Proposal } from './useVivaProposal';
import { timeLeftText, useCountdown } from './useCountdown';
import { withKeys } from '../../utils/listKeys';

const BUTTON = 'px-3 py-1 rounded-lg text-2xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-default';
const PRIMARY = `${BUTTON} bg-lira-blue text-lira-on-blue`;
const SECONDARY = `${BUTTON} bg-white border border-lira-border text-lira-text inline-flex items-center gap-1`;

const Lines = ({ lines }: { lines: string[] }) => (
  <ul className="list-disc pl-4 space-y-0.5 text-2xs text-lira-text">
    {withKeys(lines).map(({ key, item }) => <li key={key}>{item}</li>)}
  </ul>
);

interface Props {
  proposal: Proposal;
  onConfirm: () => void;
  onCancel: () => void;
  onUndo: () => void;
}

/** What the card says in its live region, so a screen reader hears the outcome. */
function statusText(proposal: Proposal, expired: boolean): string {
  const { phase } = proposal;
  if (phase.name === 'failed') return phase.message;
  if (phase.name === 'cancelled') return 'Cancelled, nothing changed.';
  if (phase.name === 'confirming') return 'Applying the changes…';
  if (phase.name === 'undoing') return 'Putting the tickets back…';
  if (phase.name === 'undone') return 'Undone.';
  if (phase.name === 'applied') return phase.note ?? 'Done.';
  return phase.note ?? (expired ? 'This preview ran out of time. Ask Viva again.' : '');
}

/** A change Viva proposed: what it would do, in plain lines, with Confirm and Cancel; afterwards what was done, with Undo. */
export function VivaProposalCard({ proposal, onConfirm, onCancel, onUndo }: Props) {
  const { preview, phase } = proposal;
  const previewLeft = useCountdown(preview.expiresAt);
  const undoLeft = useCountdown('undoUntil' in phase ? phase.undoUntil : preview.expiresAt);
  const expired = previewLeft === 0;
  const busy = phase.name === 'confirming' || phase.name === 'undoing';
  const result = 'lines' in phase ? phase.lines : null;
  const open = phase.name === 'waiting' || phase.name === 'confirming';
  const canUndo = 'undoUntil' in phase && !phase.closed && undoLeft > 0;
  const left = preview.dropped.length;

  return (
    <section aria-label="Viva proposal" className="mt-2.5 p-2.5 bg-lira-blue-light/70 rounded-xl border border-lira-border space-y-2" data-testid="viva-proposal">
      <p className="text-3xs font-bold uppercase tracking-wider text-lira-muted">{result ? (phase.name === 'undone' ? 'Put back' : 'Done') : 'Viva proposes'}</p>
      <Lines lines={result ?? preview.summary} />
      {left > 0 && !result && <p className="text-2xs text-lira-muted">{left === 1 ? '1 change was' : `${left} changes were`} left out because Viva has no access to {left === 1 ? 'it' : 'them'}.</p>}
      {open && !expired && <p className="text-2xs text-lira-muted">Ready to confirm for {timeLeftText(previewLeft)}.</p>}
      {open && (
        <div className="flex items-center gap-2">
          <button type="button" onClick={onConfirm} disabled={busy || expired} className={PRIMARY}><Check className="w-3 h-3 inline mr-1" aria-hidden="true" />{busy ? 'Applying' : 'Confirm'}</button>
          <button type="button" onClick={onCancel} disabled={busy} className={SECONDARY}><X className="w-3 h-3" aria-hidden="true" />Cancel</button>
        </div>
      )}
      {canUndo && (
        <div className="flex items-center gap-2">
          <button type="button" onClick={onUndo} disabled={busy} className={SECONDARY}><RotateCcw className="w-3 h-3" aria-hidden="true" />{busy ? 'Undoing' : 'Undo'}</button>
          <span className="text-2xs text-lira-muted">Undo stays open for {timeLeftText(undoLeft)}.</span>
        </div>
      )}
      <p role="status" aria-live="polite" className="text-2xs text-lira-muted empty:hidden">{statusText(proposal, expired)}</p>
    </section>
  );
}
