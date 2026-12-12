import { useEffect, useState } from 'react';
import { endOtherSessions, endSession, listSessions, type DeviceSession } from '../../services/sessionsApi';
import { confirmDialog } from '../common/dialogStore';
import { pushToast } from '../common/toastStore';
import { currentTimeMs } from '../../utils/clock';
import { reportError } from '../../utils/reportError';

export type SessionsState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; sessions: DeviceSession[]; loadedAt: number };

/** The places the person is signed in: the list, ending one or all the others, and reading it again after each change. */
export function useSessions() {
  const [state, setState] = useState<SessionsState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    void listSessions().then(r => {
      if (!current) return;
      if (r.ok && Array.isArray(r.data)) setState({ kind: 'ready', sessions: r.data, loadedAt: currentTimeMs() });
      else setState({ kind: 'error', message: r.ok ? 'The server sent something unexpected.' : r.message });
    }).catch(reportError('read the signed-in devices'));
    return () => { current = false; };
  }, [attempt]);

  const refresh = () => { setAttempt(n => n + 1); };
  const retry = () => { setState({ kind: 'loading' }); refresh(); };

  async function endOne(session: DeviceSession) {
    setBusy(session.id);
    const r = await endSession(session.id);
    setBusy(null);
    pushToast(r.ok ? { kind: 'success', text: `Signed out of ${session.device}.` } : { kind: 'danger', text: r.message });
    refresh();
  }

  async function endOthers() {
    const sure = await confirmDialog({ title: 'Sign out of all other devices?', message: 'Every other browser and device will need to sign in again. This one stays signed in.', confirmLabel: 'Sign out others' });
    if (!sure) return;
    setBusy('others');
    const r = await endOtherSessions();
    setBusy(null);
    if (r.ok) pushToast({ kind: 'success', text: r.data.ended === 1 ? 'Signed out of 1 other device.' : `Signed out of ${r.data.ended} other devices.` });
    else pushToast({ kind: 'danger', text: r.message });
    refresh();
  }

  return { state, busy, retry, refresh, endOne, endOthers };
}
