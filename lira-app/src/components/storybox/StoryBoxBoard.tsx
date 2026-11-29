import { Layers, Target } from 'lucide-react';
import { useState, type DragEvent } from 'react';
import { db } from '../../db/db';
import { useLeaveGuard } from '../../hooks/useLeaveGuard';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import { currentTime } from '../../utils/clock';
import { lanes, minutesOf, phaseNow } from '../../utils/storyRound';
import { votesFor, type StoryBox } from '../../utils/storybox';
import { confirmDialog } from '../common/dialogStore';
import { Participants } from './Participants';
import { StoryBoxHeader } from './StoryBoxHeader';
import { StoryLanes } from './StoryLanes';
import { useStoryRoom } from './useStoryRoom';
import { VotingStage } from './VotingStage';
import { VotingTimeTile } from './VotingTimeTile';

interface Props { box: StoryBox; issues: Issue[]; spaces: Space[]; canManage: boolean; onChange: (box: StoryBox) => void; onDelete: () => void; onBack: () => void }

const LEAVE_MS = 450;

/**
 * One story box as a planning room: the tickets still to be sized and those sized, and below them a estimation window. The people who run the
 * box drag a ticket onto the stage (or press its button) to ask everyone for points; everyone gives theirs within the time, the facilitator
 * reveals them, picks the final points and confirms, and the ticket moves to the sized lane.
 */
export function StoryBoxBoard({ box, issues, spaces, canManage, onChange, onDelete, onBack }: Props) {
  const room = useStoryRoom(box, onChange);
  const [text, setText] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [landed, setLanded] = useState<number | null>(null);
  const open = box.status === 'open';
  const canRun = canManage && open;
  const minutes = minutesOf(box);
  const round = room.room.rounds.find(r => r.ticketId === room.room.activeTicketId);
  const phase = round ? phaseNow(round, room.nowMs, room.room.offsetMs) : undefined;
  const all = lanes(issues, box, room.room.activeTicketId);
  const match = (i: Issue) => `${i.key} ${i.title}`.toLowerCase().includes(text.toLowerCase());
  const activeIssue = issues.find(i => i.id === room.room.activeTicketId);
  const spaceKey = (id: number) => spaces.find(s => s.id === id)?.key ?? '';
  const points = new Map(votesFor(room.room.votes, room.room.activeTicketId ?? -1).map(v => [v.userId, v.points]));
  const sizedPoints = all.sized.reduce((sum, i) => sum + (i.storyPoints ?? 0), 0);

  useLeaveGuard(open && round ? 'A ticket is being voted on in this story box. The voting carries on and you can come back to it, but anyone waiting for you will keep waiting.' : null);
  async function putBack(ticketId: number) {
    if (room.room.people.some(p => p.voted) && !(await confirmDialog({ title: 'Put the ticket back?', message: 'The points already given for it are dropped. You can put it up again later, or put another ticket up first.', confirmLabel: 'Put it back' }))) return;
    await room.cancel(ticketId);
  }
  const start = (ticketId: number) => { setLanded(null); void room.start(ticketId); };
  const drop = (e: DragEvent) => { e.preventDefault(); const id = Number(e.dataTransfer.getData('text/plain')); if (canRun && !round && Number.isInteger(id) && id > 0) start(id); };
  /** The ticket leaves the stage first, then the points are confirmed and put on it, so the move is seen before the lane changes. */
  async function finalise(ticketId: number, p: number) {
    setLeaving(true);
    await new Promise(r => window.setTimeout(r, LEAVE_MS));
    const done = await room.finalise(ticketId, p);
    setLeaving(false);
    if (!done) return;
    await db.issues.update(ticketId, { storyPoints: p, updatedAt: currentTime() });
    setLanded(ticketId);
  }
  const close = () => onChange(open ? { ...box, status: 'closed', closedAt: currentTime().toISOString() } : { ...box, status: 'open', closedAt: undefined });
  const tiles = [
    { label: 'Tickets sized', value: `${all.sized.length + (round?.phase === 'confirmed' ? 1 : 0)} of ${all.pending.length + all.sized.length + (round ? 1 : 0)}`, icon: <Target className="w-4 h-4" />, tone: 'text-emerald-600 bg-emerald-50' },
    { label: 'Points boxed', value: String(sizedPoints), icon: <Layers className="w-4 h-4" />, tone: 'text-lira-blue bg-lira-blue-light' },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-lira-bg">
      <section aria-label={box.name} className="max-w-6xl mx-auto p-6 space-y-4">
        <StoryBoxHeader box={box} spaces={spaces} canManage={canManage} text={text} onText={setText} onClose={close} onDelete={onDelete} onBack={onBack} />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {tiles.map(t => (
            <div key={t.label} className="bg-white border border-lira-border rounded-2xl px-4 py-3 flex items-center gap-3">
              <span className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${t.tone}`}>{t.icon}</span>
              <div><div className="text-2xl font-semibold text-lira-text leading-none">{t.value}</div><div className="text-2xs text-lira-muted mt-1">{t.label}</div></div>
            </div>
          ))}
          <VotingTimeTile minutes={minutes} canChange={canRun} onChange={m => onChange({ ...box, votingMinutes: m })} />
        </div>

        {!open && <p role="status" className="text-xs text-lira-muted bg-white border border-lira-border rounded-2xl px-4 py-3">This box is closed: points can no longer be given. It stays here as history.</p>}
        {room.problem && <p role="alert" className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-2xl px-4 py-3">{room.problem}</p>}
        <StoryLanes pending={all.pending.filter(match)} sized={all.sized.filter(match)} spaceKey={spaceKey} canRun={canRun} idle={!round} landedId={landed} onStart={start} />
        {open && (round && phase ? (
          <VotingStage box={box} room={room.room} issue={activeIssue} round={round} phase={phase} nowMs={room.nowMs} minutes={minutes} canRun={canRun} leaving={leaving}
            reveal={t => { void room.reveal(t); }} revote={t => { void room.revote(t); }} finalise={(t, p) => { void finalise(t, p); }} vote={(t, p) => { void room.vote(t, p); }} cancel={t => { void putBack(t); }} />
        ) : (
          <section aria-label="Estimation window" onDragOver={e => { if (canRun) e.preventDefault(); }} onDrop={drop} className="rounded-2xl border-2 border-dashed border-lira-border bg-white/60 px-6 py-10 text-center text-xs text-lira-muted">
            {canRun ? `Drag a ticket here, or press Start voting on a ticket, to ask everyone for points. Each ticket is open for ${minutes} minute${minutes === 1 ? '' : 's'}.` : 'Waiting for the facilitator to put a ticket up for voting.'}
          </section>
        ))}
        {open && <Participants people={room.room.people} points={points} revealed={phase === 'revealed'} waiting={!round} />}
      </section>
    </div>
  );
}
