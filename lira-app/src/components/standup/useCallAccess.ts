import { useEffect, useState } from 'react';
import { myAccess } from '../../services/accessApi';
import { activeOrg } from '../../utils/hostedOrg';
import { reportError } from '../../utils/reportError';

/** The role of the person using the app in their organisation, asked once and kept for the next buttons that need it. */
const asked = new Map<string, Promise<string | null>>();

export function forgetCallAccess(): void { asked.clear(); }

/** The person's role, or null until the server has answered (or when it cannot say). The server checks it again on every call, so this only decides what to show. */
export function useMyRole(): string | null {
  const org = activeOrg();
  const [role, setRole] = useState<string | null>(null);
  useEffect(() => {
    if (!org) return;
    let current = true;
    let pending = asked.get(org);
    if (!pending) { pending = (async () => { const r = await myAccess(org); return r.ok ? r.data.role : null; })(); asked.set(org, pending); }
    void pending.then(r => { if (current) setRole(r); }).catch(reportError('read the stand-up access'));
    return () => { current = false; };
  }, [org]);
  return role;
}

/** Whether the person is an Owner or Admin, who schedule and manage calls (everyone else only sees the calls they are invited to). False until the server has answered. */
export function useCanManageCalls(): boolean {
  const role = useMyRole();
  return role === 'owner' || role === 'admin';
}
