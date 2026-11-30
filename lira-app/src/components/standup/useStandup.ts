import { useMemo, useState } from 'react';
import { useAllIssues } from '../../hooks/useIssues';
import type { Issue } from '../../types/issue';
import { type StandupScope, agendaText, buildAgenda, issuesForScope, loadNotes, saveNotes } from '../../utils/standupUtils';
import { agendaGroups, filterBySpaces, groupedAgendaText, spaceChoices, toggleGrouping, type Grouping } from '../../utils/agendaGroups';
import { useSpaces } from '../../hooks/useSpaces';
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
  // The invites describe the whole call; the space filter only narrows what is shown and copied here.
  const callAgenda = useMemo(() => buildAgenda(scoped, everything), [scoped, everything]);
  const spaces = useSpaces();
  const names = useMemo(() => new Map(spaces.flatMap(sp => (sp.id === undefined ? [] : [[sp.id, sp.name] as const]))), [spaces]);
  const [groupings, setGroupings] = useState<Grouping[]>(['status']);
  const [spaceIds, setSpaceIds] = useState<string[]>([]);
  const spaceOptions = useMemo(() => spaceChoices(scoped, names), [scoped, names]);
  const shown = useMemo(() => filterBySpaces(scoped, spaceIds.map(Number)), [scoped, spaceIds]);
  const agenda = useMemo(() => buildAgenda(shown, everything), [shown, everything]);

  const [tab, setTab] = useState<Tab>('agenda');
  const [notes, setNotes] = useState('');
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Load what was saved each time the window opens
  useResetWhen([isOpen, scope.id, scope.name], () => {
    if (!isOpen) return;
    setTab('agenda');
    setSpaceIds([]);
    setNotes(loadNotes(scope.id, todayStr()));
    setMsg(null);
  });

  const flash = (t: string) => { setMsg(t); window.setTimeout(() => setMsg(null), 4000); };
  const team = useStandupTeam(isOpen, scope, scoped, flash);
  const calls = useStandupCalls(isOpen, scope, callAgenda, team, { flash, showTeam: () => setTab('team') });
  const groups = useMemo(() => agendaGroups(shown, everything, team.dir, names, groupings), [shown, everything, team.dir, names, groupings]);
  const toggleGroup = (g: Grouping) => setGroupings(on => toggleGrouping(on, g));
  const toggleSpace = (id: string) => setSpaceIds(on => (on.includes(id) ? on.filter(x => x !== id) : [...on, id]));

  const openIssue = (issue: Issue) => {
    onClose();
    window.setTimeout(() => window.dispatchEvent(new CustomEvent('lira-open-issue', { detail: issue })), 120);
  };

  const changeNotes = (text: string) => { setNotes(text); saveNotes(scope.id, todayStr(), text); };
  const copyAgenda = async () => {
    try {
      const text = groups.length > 0 ? groupedAgendaText(scope.name, groups, groupings.includes('status'), notes) : agendaText(scope.name, agenda, notes);
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { flash('Could not copy. Select the text manually'); }
  };

  return {
    scope, scoped, agenda, groups, groupings, toggleGroup, spaceIds, spaceOptions, toggleSpace, clearSpaces: () => setSpaceIds([]), tab, setTab, msg, copied, notes, changeNotes, copyAgenda, openIssue,
    ...team, ...calls,
  };
}

export type StandupState = ReturnType<typeof useStandup>;
