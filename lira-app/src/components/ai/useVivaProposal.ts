import { useRef, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import type { ChatMessage } from '../../services/aiAgentService';
import { confirmVivaPreview, sendVivaMessage, undoVivaChange, type VivaApplied, type VivaErrorCode, type VivaPreview, type VivaUndone } from '../../services/vivaServer';
import { refreshFromServer } from '../../services/hostedRefresh';
import { activeOrg } from '../../utils/hostedOrg';
import { currentTime } from '../../utils/clock';
import { reportError } from '../../utils/reportError';
import { useLatest } from '../../hooks/useLatest';

export type Phase =
  | { name: 'waiting'; note?: string }
  | { name: 'confirming' }
  | { name: 'cancelled' }
  | { name: 'failed'; message: string }
  | { name: 'applied' | 'undoing'; undoId: string; undoUntil: string; lines: string[]; note?: string; closed?: boolean }
  | { name: 'undone'; lines: string[] };
export interface Proposal { preview: VivaPreview; phase: Phase }
export interface ProposalActions { confirm: (messageId: string) => void; cancel: (messageId: string) => void; undo: (messageId: string) => void }

/** A refusal where trying again can work (the preview is still pending); every other one ends the proposal. */
const CAN_RETRY: VivaErrorCode[] = ['network', 'ai_rate_limited', 'ai_unavailable'];
/** An undo that can never work: another try would only ask the same thing. */
const UNDO_ENDED: VivaErrorCode[] = ['ai_undo_expired', 'ai_undo_used', 'ai_undo_conflict', 'status_step', 'not_found'];
/** An answer the app has no code for is retried only when the server itself failed (5xx): it leaves the preview pending then. A 400, 403, 422 or unreadable 200 has spent it. */
const canRetry = (res: { code: VivaErrorCode; status: number }) => CAN_RETRY.includes(res.code) || (res.code === 'other' && res.status >= 500);

const keysOf = (verb: string, rows: { key: string }[]) => rows.map(r => `${verb} ${r.key}`);
const appliedLines = ({ applied }: VivaApplied) => [...keysOf('Created', applied.created), ...keysOf('Updated', applied.updated)];
const undoneLines = (u: VivaUndone) => [...keysOf('Put back', u.restored), ...keysOf('Removed', u.removed)];
const leftOut = (n: number) => `${n === 1 ? '1 change was' : `${n} changes were`} left out because Viva has no access to ${n === 1 ? 'it' : 'them'}.`;
const assistant = (text: string): ChatMessage => ({ id: uuidv4(), sender: 'assistant', text, timestamp: currentTime() });

/** The proposals Viva's server made in this chat, by the id of the message that carried them: confirm, cancel, undo. */
export function useVivaProposals() {
  const [proposals, setProposals] = useState<Record<string, Proposal>>({});
  const latest = useLatest(proposals);
  /** With `only`, the change is made only while the proposal is in that phase, so a late failure cannot undo a success. */
  const setPhase = (id: string, phase: Phase, only?: Phase['name']) => setProposals(all => (all[id] && (!only || all[id].phase.name === only) ? { ...all, [id]: { ...all[id], phase } } : all));
  const sending = useRef(new Set<string>());
  const refresh = () => { refreshFromServer(null).catch(reportError('refresh after Viva')); };

  /** Sends a message to Viva's server and returns the reply to show; a proposal that came with it is kept for its Confirm. */
  const ask = async (text: string, spaceId?: number): Promise<ChatMessage> => {
    const org = activeOrg();
    if (!org) return assistant('Sign in again to ask Viva.');
    const res = await sendVivaMessage(org, text, spaceId);
    if (!res.ok) return assistant(res.message);
    const { reply, preview, dropped, notice } = res.data;
    const left = preview ? preview.dropped.length : (dropped?.length ?? 0);
    const message = assistant([reply, notice?.message, preview ? undefined : left ? leftOut(left) : undefined].filter(Boolean).join('\n\n'));
    if (preview) setProposals(all => ({ ...all, [message.id]: { preview, phase: { name: 'waiting' } } }));
    return message;
  };

  const apply = async (id: string) => {
    const org = activeOrg();
    const current = latest.current[id];
    // Two clicks in the same tick both see 'waiting' (the state has not rendered yet), so the id is claimed here first.
    if (!org || current?.phase.name !== 'waiting' || sending.current.has(id)) return;
    sending.current.add(id);
    setPhase(id, { name: 'confirming' });
    try {
      const res = await confirmVivaPreview(org, current.preview.id);
      if (!res.ok) return setPhase(id, canRetry(res) ? { name: 'waiting', note: res.message } : { name: 'failed', message: res.message }, 'confirming');
      setPhase(id, { name: 'applied', undoId: res.data.undoId, undoUntil: res.data.undoUntil, lines: appliedLines(res.data) });
      refresh();
    } finally { sending.current.delete(id); }
  };

  const cancel = (id: string) => { if (latest.current[id]?.phase.name === 'waiting') setPhase(id, { name: 'cancelled' }); };

  const undo = async (id: string) => {
    const org = activeOrg();
    const phase = latest.current[id]?.phase;
    if (!org || phase?.name !== 'applied' || phase.closed) return;
    setPhase(id, { ...phase, name: 'undoing', note: undefined });
    const res = await undoVivaChange(org, phase.undoId);
    if (!res.ok) return setPhase(id, { ...phase, note: res.message, closed: UNDO_ENDED.includes(res.code) });
    setPhase(id, { name: 'undone', lines: undoneLines(res.data) });
    refresh();
  };

  const actions: ProposalActions = {
    confirm: id => { apply(id).catch(reportError('confirm a Viva proposal')); },
    cancel,
    undo: id => { undo(id).catch(reportError('undo a Viva change')); },
  };
  return { proposals, ask, actions };
}
