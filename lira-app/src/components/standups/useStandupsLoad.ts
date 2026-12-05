import { useEffect, useState } from 'react';
import { useLiveCount } from '../../hooks/useLiveCount';
import { myAccess } from '../../services/accessApi';
import { googleStatus, listStandups, standupAudience, type Audience, type GoogleStatus, type Standup } from '../../services/standupsApi';

export type StandupsLoad = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; calls: Standup[]; admin: boolean; owner: boolean; audience: Audience | null; google: GoogleStatus | null };

/** The calls, the caller's role and, for Owners and Admins, the people to invite and the Google status. Loads again whenever `reloads` changes, and when the server says the calls changed. */
export function useStandupsLoad(org: string | null | undefined, reloads: number) {
  const [load, setLoad] = useState<StandupsLoad>({ state: 'loading' });
  const live = useLiveCount('standup');
  useEffect(() => {
    if (!org) return;
    let current = true;
    void (async () => {
      const [access, calls] = await Promise.all([myAccess(org), listStandups(org)]);
      if (!current) return;
      if (!access.ok) { setLoad({ state: 'error', message: access.message }); return; }
      if (!calls.ok) { setLoad({ state: 'error', message: calls.message }); return; }
      const owner = access.data.role === 'owner';
      const admin = owner || access.data.role === 'admin';
      const [audience, google] = admin ? await Promise.all([standupAudience(org), googleStatus(org)]) : [null, null];
      if (current) setLoad({ state: 'ready', calls: calls.data, admin, owner, audience: audience?.ok ? audience.data : null, google: google?.ok ? google.data : null });
    })();
    return () => { current = false; };
  }, [org, reloads, live]);
  return { load, setLoad };
}
