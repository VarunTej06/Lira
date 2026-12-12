import { send, sendOnce } from './authApi';

/** One place the person is signed in, as the server describes it. `ipHint` is the network, never a full address. */
export interface DeviceSession {
  id: string;
  current: boolean;
  device: string;
  ipHint: string | null;
  createdAt: string;
  lastSeenAt: string;
  remember: boolean;
}

export const listSessions = () => send<DeviceSession[]>('GET', '/api/me/sessions');
export const endSession = (id: string) => send<void>('DELETE', `/api/me/sessions/${encodeURIComponent(id)}`);
export const endOtherSessions = () => send<{ ended: number }>('POST', '/api/me/sessions/revoke-others');
export const changePassword = (currentPassword: string, newPassword: string) => send<void>('POST', '/api/me/password', { currentPassword, newPassword });

/** What the person typed to prove who they are: their password, or a code from the app (or a recovery code). */
export type ReauthProof = { password: string } | { code: string };

/** `google`: the account has no password and no two-step, so the only proof is signing in with Google again. */
export type ReauthOutcome = { kind: 'ok' } | { kind: 'google' } | { kind: 'wrong'; message: string } | { kind: 'failed'; message: string };

/** Sent without the re-check retry, so a refused proof can never ask for another proof. */
export async function reauth(proof: ReauthProof): Promise<ReauthOutcome> {
  const r = await sendOnce<{ method?: unknown } | undefined>('POST', '/api/me/reauth', proof);
  if (r.ok) return r.data?.method === 'google' ? { kind: 'google' } : { kind: 'ok' };
  return r.status === 401 ? { kind: 'wrong', message: r.message } : { kind: 'failed', message: r.message };
}
