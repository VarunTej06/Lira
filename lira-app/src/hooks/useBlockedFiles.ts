import { useEffect, useState } from 'react';
import { listBlocked, type BlockedAttachment } from '../services/attachmentsApi';
import { isHosted } from '../utils/edition';
import { activeOrg, isOrgAdmin } from '../utils/hostedOrg';
import { reportError } from '../utils/reportError';
import { useLiveCount } from './useLiveCount';

const NONE: BlockedAttachment[] = [];

/**
 * The files the malware scan blocked, for the bell. Only the Owner and Admins of a hosted organisation ask; everyone else, and the
 * local edition, get an empty list without a call. It loads again when the server says a file's check ended.
 */
export function useBlockedFiles(): BlockedAttachment[] {
  const [blocked, setBlocked] = useState(NONE);
  const live = useLiveCount('attachment');
  const org = activeOrg();
  const allowed = isHosted() && org !== null && isOrgAdmin();

  useEffect(() => {
    if (!allowed || !org) return;
    let current = true;
    listBlocked(org).then(r => { if (current && r.ok) setBlocked(r.data); }).catch(reportError('list the blocked files'));
    return () => { current = false; };
  }, [allowed, org, live]);

  return allowed ? blocked : NONE;
}
