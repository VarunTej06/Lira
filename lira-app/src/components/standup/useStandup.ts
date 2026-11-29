import { useMemo, useState } from 'react';
import { useAllIssues } from '../../hooks/useIssues';
import type { Issue } from '../../types/issue';
import { type StandupScope, agendaText, buildAgenda, issuesForScope, loadNotes, saveNotes } from '../../utils/standupUtils';
import { standupPeople } from '../../utils/standupPeople';
import { useResetWhen } from '../../hooks/useResetWhen';
import { NO_ISSUES } from '../../utils/emptyLists';
import { todayStr } from './standupShared';
import { useStandupTeam } from './useStandupTeam';
import { useStandupCalls } from './useStandupCalls';

export type Tab = 'agenda' | 'schedule' | 'team';

/** All the state and actions of the standup window: the agenda, the saved calls, the team and the invites. */
export function useStandup(isOpen: boolean, scope: StandupScope, onClose: () => void) {
  const everything = useAllIssues() ?? NO_ISSUES;
  const scoped = useMemo(() => issuesForScope(everything, scope), [everything, scope]);
  const agenda = useMemo(() => buildAgenda(scoped, everything), [scoped, everything]);

  const [tab, setTab] = useState<Tab>('agenda');
  const [view, setView] = useState<'status' | 'person'>('status');
  const [notes, setNotes] = useState('');
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Load what was saved each time the window opens
  useResetWhen([isOpen, scope.id, scope.name], () => {
    if (!isOpen) return;
    setTab('agenda');
    setNotes(loadNotes(scope.id, todayStr()));
    setMsg(null);
  });

  const flash = (t: string) => { setMsg(t); window.setTimeout(() => setMsg(null), 4000); };
  const team = useStandupTeam(isOpen, scope, scoped, flash);
  const calls = useStandupCalls(isOpen, scope, agenda, team, { flash, showTeam: () => setTab('team') });
  const people = useMemo(() => standupPeople(scoped, agenda, team.dir), [scoped, agenda, team.dir]);

  const openIssue = (issue: Issue) => {
    onClose();
    window.setTimeout(() => window.dispatchEvent(new CustomEvent('lira-open-issue', { detail: issue })), 120);
  };

  const changeNotes = (text: string) => { setNotes(text); saveNotes(scope.id, todayStr(), text); };
  const copyAgenda = async () => {
    try {
      await navigator.clipboard.writeText(agendaText(scope.name, agenda, notes));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { flash('Could not copy. Select the text manually'); }
  };

  return {
    scope, scoped, agenda, people, tab, setTab, view, setView, msg, copied, notes, changeNotes, copyAgenda, openIssue,
    ...team, ...calls,
  };
}

export type StandupState = ReturnType<typeof useStandup>;
