import { Video, Download, Mail, Calendar } from 'lucide-react';
import { CallFields, ScheduledCalls } from './ScheduleParts';
import type { StandupState } from './useStandup';

/** Plan a (repeating) call and send the invite through the person's own calendar or mail. */
export function ScheduleTab(s: StandupState) {
  const { scope, saved, invited, invitedEmails, missingEmail, setTab } = s;
  const actions = [
    { label: 'Google Meet invite', hint: 'Pre-filled Google Calendar event, whole team as guests', Icon: Video, tint: 'bg-emerald-100 text-emerald-700', run: s.sendGoogle },
    { label: 'Microsoft Teams invite', hint: 'Pre-filled Teams meeting with all attendees', Icon: Video, tint: 'bg-lira-blue-light text-lira-blue', run: s.sendTeams },
    { label: 'Download .ics', hint: 'Works with Outlook, Apple Calendar and others', Icon: Download, tint: 'bg-amber-100 text-amber-700', run: s.downloadIcs },
    { label: 'Email the team', hint: 'Draft with time and tickets that need updates', Icon: Mail, tint: 'bg-sky-100 text-sky-700', run: s.emailTeam },
  ];

  return (
    <>
      {saved.length > 0 && <ScheduledCalls saved={saved} removeSaved={s.removeSaved} />}

      <CallFields {...s} />

      <div className="rounded-2xl border border-lira-border bg-gray-50 px-4 py-3 text-xs text-lira-muted">
        Inviting the <strong className="text-lira-text">{scope.name}</strong> team: <strong className="text-lira-text">{invitedEmails.length}</strong> of {invited.length} people have an email
        {missingEmail.length > 0 && <>. Missing: {missingEmail.map(m => m.name).join(', ')} (<button type="button" className="text-lira-blue underline cursor-pointer" onClick={() => setTab('team')}>add emails</button>)</>}.
        Liraspaces opens a pre-filled invite for everyone; you confirm it in your calendar, which then emails the whole team.
      </div>

      <div className="grid sm:grid-cols-2 gap-2">
        {actions.map(({ label, hint, Icon, tint, run }) => (
          <button type="button" key={label} onClick={run} className="flex items-center gap-2 px-4 py-3 rounded-2xl border border-lira-border bg-white hover:border-lira-blue hover:bg-lira-blue-light/40 transition-colors text-left cursor-pointer">
            <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${tint}`}><Icon className="w-4 h-4" /></span>
            <span><span className="block text-sm font-semibold text-lira-text">{label}</span><span className="block text-2xs text-lira-muted">{hint}</span></span>
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <button type="button" onClick={() => window.open('https://meet.google.com/new', '_blank', 'noopener')} className="text-xs text-lira-blue hover:underline cursor-pointer flex items-center gap-1">
          <Video className="w-3.5 h-3.5" /> Start an instant Google Meet now
        </button>
        <button type="button" onClick={s.saveOnly} className="text-sm px-4 py-2 rounded-xl bg-lira-blue text-lira-on-blue hover:bg-lira-blue-hover cursor-pointer flex items-center gap-1.5">
          <Calendar className="w-4 h-4" /> Save call
        </button>
      </div>
    </>
  );
}
