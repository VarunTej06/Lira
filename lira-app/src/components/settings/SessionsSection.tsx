import { Laptop } from 'lucide-react';
import { Skeleton } from '../common/Skeleton';
import { placeholderKeys } from '../../utils/listKeys';
import { lastActive } from '../../utils/lastActive';
import type { DeviceSession } from '../../services/sessionsApi';
import type { useSessions } from './useSessions';

const ROW_PLACEHOLDERS = placeholderKeys(3, 'session-row');
const SECONDARY = 'rounded px-3 py-1.5 text-ui border border-lira-border disabled:opacity-60';
const PILL = 'rounded px-1.5 py-0.5 text-2xs font-semibold bg-lira-blue-light text-lira-blue-text';

function SessionRow({ session, nowMs, busy, onEnd }: { session: DeviceSession; nowMs: number; busy: boolean; onEnd: () => void }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <div className="flex items-start gap-2.5 min-w-0">
        <Laptop className="w-4 h-4 mt-0.5 flex-shrink-0 text-lira-muted" aria-hidden="true" />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-1.5 font-medium">
            <span>{session.device}</span>
            {session.current && <span className={PILL}>This device</span>}
            {session.remember && <span className="rounded px-1.5 py-0.5 text-2xs border border-lira-border text-lira-muted">Stays signed in</span>}
          </p>
          <p className="text-lira-muted text-xs">{session.ipHint ? `Network ${session.ipHint}, ` : ''}{session.current ? 'Active now' : lastActive(session.lastSeenAt, nowMs)}</p>
        </div>
      </div>
      {!session.current && <button type="button" disabled={busy} onClick={onEnd} className={SECONDARY}>Sign out</button>}
    </li>
  );
}

/** "Where you're signed in": every browser or device with a live session, with a way to end each one or all the others. */
export function SessionsSection({ sessions }: { sessions: ReturnType<typeof useSessions> }) {
  const { state, busy, retry, endOne, endOthers } = sessions;
  const others = state.kind === 'ready' ? state.sessions.filter(s => !s.current).length : 0;
  return (
    <section aria-label="Where you're signed in" className="space-y-2">
      <h3 className="font-bold">Where you're signed in</h3>
      <p className="text-lira-muted">Each browser or device that is signed in to your account. Sign out of any you do not recognise.</p>
      {state.kind === 'loading' && (
        <div role="status" className="space-y-2">
          <span className="sr-only">Loading where you are signed in</span>
          {ROW_PLACEHOLDERS.map(k => <Skeleton key={k} className="h-12" />)}
        </div>
      )}
      {state.kind === 'error' && (
        <div role="alert" className="space-y-2">
          <p className="text-red-600">{state.message}</p>
          <button type="button" onClick={retry} className={SECONDARY}>Try again</button>
        </div>
      )}
      {state.kind === 'ready' && state.sessions.length === 0 && <p className="text-lira-muted">No signed-in devices were found.</p>}
      {state.kind === 'ready' && state.sessions.length > 0 && (
        <ul className="divide-y divide-lira-border border-y border-lira-border">
          {state.sessions.map(s => <SessionRow key={s.id} session={s} nowMs={state.loadedAt} busy={busy !== null} onEnd={() => { void endOne(s); }} />)}
        </ul>
      )}
      {others > 0 && <button type="button" disabled={busy !== null} onClick={() => { void endOthers(); }} className={SECONDARY}>Sign out of all other devices</button>}
    </section>
  );
}
