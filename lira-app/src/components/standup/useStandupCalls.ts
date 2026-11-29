import { useState } from 'react';
import { notifySaved } from '../common/savedToastStore';
import {
  type Standup, type StandupScope, type Platform, type Repeat, type TeamMember, type buildAgenda,
  REPEAT_LABEL, CALL_EVENT, downloadText, googleCalendarUrl, icsFile, inviteDescription,
  loadStandups, mailtoUrl, saveStandups, teamsUrl, startEnd,
} from '../../utils/standupUtils';
import { useResetWhen } from '../../hooks/useResetWhen';
import { nextWeekday } from './standupShared';

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

interface Who { invited: TeamMember[]; invitedEmails: string[] }

/** The call being planned, the saved calls, and the buttons that send the invite or save the call. */
export function useStandupCalls(
  isOpen: boolean, scope: StandupScope, agenda: ReturnType<typeof buildAgenda>, who: Who,
  ui: { flash: (text: string) => void; showTeam: () => void },
) {
  const { invited, invitedEmails } = who;
  const [saved, setSaved] = useState<Standup[]>([]);
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(nextWeekday());
  const [time, setTime] = useState('10:00');
  const [duration, setDuration] = useState(15);
  const [repeat, setRepeat] = useState<Repeat>('weekdays');
  const [platform, setPlatform] = useState<Platform>('meet');
  const [link, setLink] = useState('');

  useResetWhen([isOpen, scope.id, scope.name], () => {
    if (!isOpen) return;
    setSaved(loadStandups().filter(s => s.scopeId === scope.id));
    setTitle(`${scope.name} · ${CALL_EVENT[scope.type]}`);
  });

  const draft = (): Standup => ({
    id: `standup-${Date.now()}`,
    scopeId: scope.id, title: title.trim() || `${scope.name} · ${CALL_EVENT[scope.type]}`,
    startDate, time, duration, repeat, platform, link: link.trim(),
    memberKeys: invited.map(m => m.key), createdAt: new Date().toISOString(),
  });

  const store = (all: Standup[]) => {
    saveStandups(all);
    setSaved(all.filter(x => x.scopeId === scope.id));
  };
  const persist = (s: Standup) => store([s, ...loadStandups()]);
  const removeSaved = (id: string) => store(loadStandups().filter(s => s.id !== id));
  const description = (s: Standup) => inviteDescription(scope.name, agenda, s.platform, s.link, CALL_EVENT[scope.type]);

  /** The invite buttons need at least one person with an email. */
  const canInvite = (): boolean => {
    const problem = invited.length === 0 ? 'Select at least one team member'
      : invitedEmails.length === 0 ? 'Add email addresses for the team so the invite can reach them' : '';
    if (problem) { ui.flash(problem); ui.showTeam(); }
    return !problem;
  };

  const sendGoogle = () => {
    if (!canInvite()) return;
    const s = { ...draft(), platform: 'meet' as Platform };
    persist(s);
    window.open(googleCalendarUrl(s, invitedEmails, description(s)), '_blank', 'noopener');
    ui.flash(`Google Calendar opened with ${plural(invitedEmails.length, 'guest')}. Press Save to send the Meet invite.`);
  };
  const sendTeams = () => {
    if (!canInvite()) return;
    const s = { ...draft(), platform: 'teams' as Platform };
    persist(s);
    window.open(teamsUrl(s, invitedEmails, description(s)), '_blank', 'noopener');
    ui.flash(`Teams scheduler opened with ${plural(invitedEmails.length, 'attendee')}. Press Send there.`);
  };
  const downloadIcs = () => {
    if (!canInvite()) return;
    const s = draft();
    persist(s);
    downloadText(`${scope.name.replace(/\W+/g, '-')}-standup.ics`, icsFile(s, invited, description(s)));
    ui.flash('Calendar file downloaded. Open it in Outlook, Apple Calendar or Google Calendar to send it.');
  };
  const emailTeam = () => {
    if (!canInvite()) return;
    const s = draft();
    window.location.href = mailtoUrl(s, invitedEmails, `${description(s)}\n\nWhen: ${startEnd(s).start.toLocaleString()} (${REPEAT_LABEL[s.repeat]}, ${s.duration} min)`);
  };
  const saveOnly = () => { persist(draft()); notifySaved('Standup saved'); };

  return {
    saved, title, setTitle, startDate, setStartDate, time, setTime, duration, setDuration,
    repeat, setRepeat, platform, setPlatform, link, setLink,
    removeSaved, sendGoogle, sendTeams, downloadIcs, emailTeam, saveOnly,
  };
}
