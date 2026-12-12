import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { useLatest } from '../../hooks/useLatest';
import { useLiveCount } from '../../hooks/useLiveCount';
import { useResetWhen } from '../../hooks/useResetWhen';
import { deleteMyEntry, entryChanges, listEntries, saveMyEntry, type ChangesSince, type EntryScope, type EntryText, type StandupEntry } from '../../services/standupsApi';
import { currentTimeMs } from '../../utils/clock';
import { reportError } from '../../utils/reportError';
import { trimDraft } from '../../utils/standupEntries';

export type EntriesLoad = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; entries: StandupEntry[] };
export type ChangesLoad = { state: 'loading' } | { state: 'error' } | { state: 'ready'; data: ChangesSince };
export type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved'; at: string } | { kind: 'error'; message: string } | { kind: 'conflict' };

/** The words beside Save: Saving, or the time of the last save. */
export function saveStatusText(save: SaveState): string {
  if (save.kind === 'saving') return 'Saving';
  return save.kind === 'saved' ? `Saved at ${save.at}` : '';
}

const LOAD_FAILED = 'Stand-up notes could not be loaded.';
const IDLE: SaveState = { kind: 'idle' };

/** After a save, my note replaces the old one; the others stay where they are. */
const withMine = (list: StandupEntry[], saved: StandupEntry): StandupEntry[] => [...list.filter(e => !e.mine), { ...saved, mine: true }];

/**
 * The notes of one scope and day: everyone's entries, the "changed since" list, and saving or deleting my own. Loads again when the
 * scope or day changes and when the server says stand-ups changed. A 409 becomes the conflict state; a 403 means this person may only read.
 */
export function useStandupEntries(org: string | null | undefined, scope: EntryScope, day: string) {
  const { scopeType, scopeId } = scope;
  const [reloads, setReloads] = useState(0);
  const live = useLiveCount('standup');
  const [load, setLoad] = useState<EntriesLoad>({ state: 'loading' });
  const [changes, setChanges] = useState<ChangesLoad>({ state: 'loading' });
  const [save, setSave] = useState<SaveState>(IDLE);
  const [readOnly, setReadOnly] = useState(false);
  const here = useLatest(`${org}|${scopeType}|${scopeId}|${day}`);
  const key = `${org}|${scopeType}|${scopeId}|${day}`;

  useResetWhen([key], () => { setLoad({ state: 'loading' }); setChanges({ state: 'loading' }); setSave(IDLE); });

  useEffect(() => {
    if (!org) return;
    let current = true;
    const where = { scopeType, scopeId };
    const entries = listEntries(org, where, day).then(r => {
      if (current) setLoad(r.ok ? { state: 'ready', entries: r.data.entries } : { state: 'error', message: LOAD_FAILED });
    });
    const since = entryChanges(org, where, day).then(r => {
      if (current) setChanges(r.ok ? { state: 'ready', data: r.data } : { state: 'error' });
    });
    Promise.all([entries, since]).catch(reportError('load the stand-up notes'));
    return () => { current = false; };
  }, [org, scopeType, scopeId, day, reloads, live]);

  const reload = () => setReloads(n => n + 1);
  const retry = () => { setLoad({ state: 'loading' }); setChanges({ state: 'loading' }); reload(); };
  const loadNewer = () => { setSave(IDLE); reload(); };

  const failed = (status: number, message: string) => {
    if (status === 409) setSave({ kind: 'conflict' });
    else if (status === 403) { setReadOnly(true); setSave(IDLE); }
    else setSave({ kind: 'error', message });
  };

  const submit = async (draft: EntryText, mine: StandupEntry | undefined) => {
    if (!org) return;
    const sent = key;
    setSave({ kind: 'saving' });
    const r = await saveMyEntry(org, scope, day, trimDraft(draft), mine?.version);
    if (here.current !== sent) return;
    if (!r.ok) { failed(r.status, r.message); return; }
    setLoad(l => (l.state === 'ready' ? { state: 'ready', entries: withMine(l.entries, r.data) } : l));
    setSave({ kind: 'saved', at: format(currentTimeMs(), 'HH:mm') });
  };

  const remove = async (mine: StandupEntry) => {
    if (!org) return;
    const sent = key;
    setSave({ kind: 'saving' });
    const r = await deleteMyEntry(org, scope, day, mine.version);
    if (here.current !== sent) return;
    if (!r.ok) { failed(r.status, r.message); return; }
    setLoad(l => (l.state === 'ready' ? { state: 'ready', entries: l.entries.filter(e => !e.mine) } : l));
    setSave(IDLE);
  };

  return { load, changes, save, readOnly, retry, loadNewer, submit, remove };
}
