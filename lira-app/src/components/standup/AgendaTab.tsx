import { Check, Copy, AlertTriangle, Clock, Ban, ListChecks } from 'lucide-react';
import { Avatar } from '../common/Avatar';
import type { Issue } from '../../types/issue';
import { FIELD, LABEL, PersonTicket, Section, TicketRow } from './parts';
import type { StandupState } from './useStandup';
import { NO_ASSIGNEE_KEY, type Agenda } from '../../utils/standupUtils';
import { GROUPINGS, GROUPING_LABEL, type AgendaGroup } from '../../utils/agendaGroups';
import { FilterMultiSelect } from '../common/FilterMultiSelect';

const SEVERITY_TONE = { high: 'bg-red-100 text-red-700', medium: 'bg-amber-100 text-amber-700', low: 'bg-gray-100 text-gray-600' };
const blockedNote = (blockedBy: Issue[]) => (blockedBy.length ? `blocked by ${blockedBy.map(x => x.key).join(', ')}` : 'marked Blocked');

function PersonCard({ p, openIssue }: { p: NonNullable<AgendaGroup['person']>; openIssue: StandupState['openIssue'] }) {
  return (
    <div className="border border-lira-border rounded-2xl bg-white overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 border-b border-lira-border">
        <Avatar initials={p.key === NO_ASSIGNEE_KEY ? '?' : p.key} size="sm" />
        <span className="text-sm font-semibold text-lira-text">{p.name}</span>
        {p.stale.length > 0 && <span className="ml-auto text-3xs px-2 py-0.5 rounded-full bg-red-100 text-red-700">{p.stale.length} need update</span>}
      </div>
      {([['Yesterday', p.done], ['Today', p.doing], ['Next', p.next], ['Backlog', p.backlog]] as const).map(([label, list]) => (
        <div key={label} className="px-3 py-1.5 border-b border-lira-border last:border-0">
          <div className="text-3xs font-semibold uppercase tracking-wide text-lira-muted mb-0.5">{label}</div>
          {list.length === 0 ? <div className="text-xs text-lira-muted">None</div> : list.map(i => <PersonTicket key={i.id} issue={i} onOpen={openIssue} />)}
        </div>
      ))}
      {p.blocked.length > 0 && (
        <div className="px-3 py-1.5 bg-amber-50/60">
          <div className="text-3xs font-semibold uppercase tracking-wide text-amber-700 mb-0.5">Blockers</div>
          {p.blocked.map(b => <div key={b.issue.id} className="text-xs text-amber-800 truncate">{b.issue.key}{b.blockedBy.length ? ` ← ${b.blockedBy.map(x => x.key).join(', ')}` : ' (blocked)'}</div>)}
        </div>
      )}
    </div>
  );
}

type Open = StandupState['openIssue'];

/** The agenda by status: the sections as they have always been. */
function StatusSections({ agenda, openIssue }: { agenda: Agenda; openIssue: Open }) {
  const rows = (list: Issue[]) => list.map(i => <TicketRow key={i.id} issue={i} onOpen={openIssue} />);
  return (
    <div className="space-y-3">
      <Section title="Needs an update" icon={<AlertTriangle className="w-3.5 h-3.5 text-red-500" />} count={agenda.needsUpdate.length} empty="Everything is up to date">
        {agenda.needsUpdate.map(n => <TicketRow key={n.issue.id} issue={n.issue} note={n.reason} tone={SEVERITY_TONE[n.severity]} onOpen={openIssue} />)}
      </Section>
      <Section title="Blocked" icon={<Ban className="w-3.5 h-3.5 text-amber-500" />} count={agenda.blocked.length} empty="Nothing is blocked.">
        {agenda.blocked.map(b => <TicketRow key={b.issue.id} issue={b.issue} note={blockedNote(b.blockedBy)} tone="bg-amber-100 text-amber-700" onOpen={openIssue} />)}
      </Section>
      <Section title="In progress" icon={<Clock className="w-3.5 h-3.5 text-lira-blue" />} count={agenda.inProgress.length} empty="Nothing in progress.">{rows(agenda.inProgress)}</Section>
      <Section title="Done in the last 24 hours" icon={<Check className="w-3.5 h-3.5 text-emerald-500" />} count={agenda.doneRecently.length} empty="Nothing finished yet.">{rows(agenda.doneRecently)}</Section>
      <Section title="Up next · To do" icon={<ListChecks className="w-3.5 h-3.5 text-lira-muted" />} count={agenda.upNext.length} empty="Nothing waiting.">{rows(agenda.upNext)}</Section>
      <Section title="Backlog" icon={<ListChecks className="w-3.5 h-3.5 text-lira-muted" />} count={agenda.backlog.length} empty="Backlog is empty.">{rows(agenda.backlog)}</Section>
    </div>
  );
}

/** What sits inside a group: the groups under it, or at the end of the chain the status sections or the plain tickets. */
function GroupContent({ g, statusOn, openIssue }: { g: AgendaGroup; statusOn: boolean; openIssue: Open }) {
  if (g.children.length > 0) return <GroupList groups={g.children} statusOn={statusOn} openIssue={openIssue} />;
  if (statusOn) return <StatusSections agenda={g.agenda} openIssue={openIssue} />;
  return (
    <Section title="Tickets" icon={<ListChecks className="w-3.5 h-3.5 text-lira-muted" />} count={g.issues.length} empty="No tickets.">
      {g.issues.map(i => <TicketRow key={i.id} issue={i} onOpen={openIssue} />)}
    </Section>
  );
}

/** One space or one person of the grouped agenda. */
function GroupBlock({ g, statusOn, openIssue }: { g: AgendaGroup; statusOn: boolean; openIssue: Open }) {
  if (g.kind === 'person' && !statusOn && g.person) return <PersonCard p={g.person} openIssue={openIssue} />;
  return (
    <section aria-label={g.title} className="space-y-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-lira-text">
        {g.kind === 'person' && <Avatar initials={g.person?.key === NO_ASSIGNEE_KEY ? '?' : g.person?.key} size="sm" />}
        {g.title}<span className="text-2xs font-normal text-lira-muted">{g.issues.length}</span>
      </h3>
      <GroupContent g={g} statusOn={statusOn} openIssue={openIssue} />
    </section>
  );
}

/** Sibling groups: person cards sit two across, spaces stack. */
function GroupList({ groups, statusOn, openIssue }: { groups: AgendaGroup[]; statusOn: boolean; openIssue: Open }) {
  const cards = !statusOn && groups.every(g => g.kind === 'person');
  return (
    <div className={cards ? 'grid md:grid-cols-2 gap-3' : 'space-y-4'}>
      {groups.map(g => <GroupBlock key={g.id} g={g} statusOn={statusOn} openIssue={openIssue} />)}
    </div>
  );
}

type ControlProps = Pick<StandupState, 'groupings' | 'toggleGroup' | 'spaceOptions' | 'spaceIds' | 'toggleSpace' | 'clearSpaces'>;

/** Which groupings are on (any mix, at least one) and which spaces the agenda covers. */
function GroupControls({ groupings, toggleGroup, spaceOptions, spaceIds, toggleSpace, clearSpaces }: ControlProps) {
  return (
    <>
      <fieldset className="border-0 p-0 m-0 min-w-0">
        <legend className="sr-only">Group the agenda</legend>
        <div className="inline-flex rounded-xl border border-lira-border overflow-hidden text-xs">
          {GROUPINGS.map(g => (
            <button type="button" key={g} aria-pressed={groupings.includes(g)} onClick={() => toggleGroup(g)} className={`px-3 py-1.5 cursor-pointer ${groupings.includes(g) ? 'bg-lira-blue text-lira-on-blue' : 'bg-white text-lira-muted hover:text-lira-text'}`}>
              {GROUPING_LABEL[g]}
            </button>
          ))}
        </div>
      </fieldset>
      {spaceOptions.length > 1 && (
        <FilterMultiSelect label="Spaces" options={spaceOptions} selected={spaceIds} onToggle={toggleSpace} onClear={clearSpaces}
          searchable={spaceOptions.length > 6} searchPlaceholder="Search spaces" emptyText="No spaces" />
      )}
    </>
  );
}

/** Today's agenda, built from the live tickets, grouped by space, person and status in any mix. */
export function AgendaTab(s: StandupState) {
  const { agenda, groups, groupings, copied, copyAgenda, notes, changeNotes, openIssue } = s;
  const tiles = [
    { label: 'Need an update', value: agenda.needsUpdate.length, color: 'text-red-600' },
    { label: 'In progress', value: agenda.inProgress.length, color: 'text-lira-blue' },
    { label: 'Blocked', value: agenda.blocked.length, color: 'text-amber-600' },
    { label: 'To do / backlog', value: agenda.upNext.length + agenda.backlog.length, color: 'text-lira-text' },
    { label: 'Done · 24h', value: agenda.doneRecently.length, color: 'text-emerald-600' },
  ];
  const grouped = groupings.includes('space') || groupings.includes('person');

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {tiles.map(t => (
          <div key={t.label} className="border border-lira-border rounded-xl px-3 py-2 bg-white">
            <div className={`text-xl font-semibold ${t.color}`}>{t.value}</div>
            <div className="text-2xs text-lira-muted">{t.label}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <GroupControls {...s} />
        <button type="button" onClick={copyAgenda} className="ml-auto flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl border border-lira-border bg-white hover:bg-gray-50 text-lira-text cursor-pointer">
          {copied ? <><Check className="w-3.5 h-3.5 text-emerald-500" /> Copied</> : <><Copy className="w-3.5 h-3.5" /> Copy call notes</>}
        </button>
      </div>

      {!grouped && <StatusSections agenda={agenda} openIssue={openIssue} />}
      {grouped && groups.length === 0 && <p className="text-sm text-lira-muted">No tickets in this scope.</p>}
      {grouped && groups.length > 0 && <GroupList groups={groups} statusOn={groupings.includes('status')} openIssue={openIssue} />}

      <div>
        <label htmlFor="agenda-tab-notes-action-items-saved" className={LABEL}>Notes & action items (saved for today)</label>
        <textarea id="agenda-tab-notes-action-items-saved" rows={3} value={notes} onChange={e => changeNotes(e.target.value)} placeholder="Decisions, blockers to chase, parking lot…" className={FIELD} />
      </div>
    </>
  );
}
