import { issueLink } from '../../../utils/links';
import { Clock, AlertTriangle } from 'lucide-react';
import { Avatar } from '../../common/Avatar';
import type { Issue } from '../../../types/issue';
import type { CapacityState } from './useCapacityState';
import { pressable } from '../../../utils/pressable';

type Member = CapacityState['workloads'][number];

/** The coloured segments of the progress bar: the share of each stage in a person's work. */
const BAR_SEGMENTS = [
  { key: 'done', color: 'bg-emerald-500', label: 'Done' },
  { key: 'inProgress', color: 'bg-amber-400', label: 'In Progress' },
  { key: 'blocked', color: 'bg-red-500', label: 'Blocked' },
  { key: 'todo', color: 'bg-blue-400', label: 'To Do' },
] as const;

/** The five stage counters under the bar (full class names, so Tailwind sees them). */
const STAGE_COUNTERS = [
  { key: 'backlog', label: 'Backlog', box: 'bg-gray-50 border border-lira-border rounded p-1.5', head: 'text-4xs text-lira-muted uppercase font-bold', value: 'text-xs font-bold text-slate-700' },
  { key: 'todo', label: 'To Do', box: 'bg-blue-50/60 border border-blue-200 rounded p-1.5', head: 'text-4xs text-blue-600 uppercase font-bold', value: 'text-xs font-bold text-blue-700' },
  { key: 'inProgress', label: 'In Prog', box: 'bg-amber-50/60 border border-amber-200 rounded p-1.5', head: 'text-4xs text-amber-600 uppercase font-bold', value: 'text-xs font-bold text-amber-700' },
  { key: 'blocked', label: 'Blocked', box: 'bg-red-50/60 border border-red-200 rounded p-1.5', head: 'text-4xs text-red-600 uppercase font-bold', value: 'text-xs font-bold text-red-700' },
  { key: 'done', label: 'Done', box: 'bg-emerald-50/60 border border-emerald-200 rounded p-1.5', head: 'text-4xs text-emerald-600 uppercase font-bold', value: 'text-xs font-bold text-emerald-700' },
] as const;

function MemberHeader({ member }: { member: Member }) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-3">
        <Avatar initials={member.initials} size="md" />
        <div>
          <h3 className="text-sm font-bold text-lira-text leading-tight">{member.name}</h3>
          <p className="text-2xs text-lira-muted font-medium">
            {member.storyPoints} Story Points · {member.total} Work Items
          </p>
        </div>
      </div>

      {member.overdue > 0 && (
        <span className="flex items-center gap-1 text-2xs font-bold text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
          <AlertTriangle className="w-3 h-3" />
          {member.overdue} Overdue
        </span>
      )}
    </div>
  );
}

function MemberProgress({ member }: { member: Member }) {
  const completionPct = member.total > 0 ? Math.round((member.done / member.total) * 100) : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between text-xs font-semibold">
        <span className="text-lira-muted">Sprint Delivery Progress</span>
        <span className="text-emerald-600">{completionPct}% Done</span>
      </div>
      <div className="h-2.5 w-full bg-gray-100 rounded-full overflow-hidden flex">
        {BAR_SEGMENTS.map(seg => (
          <div
            key={seg.key}
            className={`${seg.color} h-full transition-all duration-300`}
            style={{ width: `${(member[seg.key] / member.total) * 100}%` }}
            title={`${seg.label}: ${member[seg.key]}`}
          />
        ))}
      </div>

      {/* Stage counters */}
      <div className="grid grid-cols-5 gap-1.5 text-center pt-2">
        {STAGE_COUNTERS.map(c => (
          <div key={c.key} className={c.box}>
            <div className={c.head}>{c.label}</div>
            <div className={c.value}>{member[c.key]}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ActiveTickets({ issues, onIssueClick }: { issues: Issue[]; onIssueClick: CapacityState['onIssueClick'] }) {
  return (
    <div className="border-t border-lira-border pt-3 space-y-2">
      <div className="flex items-center justify-between text-xs font-semibold text-lira-muted">
        <span className="flex items-center gap-1">
          <Clock className="w-3.5 h-3.5 text-amber-500" />
          Active In Progress ({issues.length})
        </span>
      </div>

      {issues.length === 0 ? (
        <p className="text-xs text-lira-muted py-2.5 text-center bg-gray-50 rounded-lg">
          No active tickets in progress.
        </p>
      ) : (
        <div className="space-y-1.5">
          {issues.slice(0, 4).map(task => (
            <div
              key={task.id}
              {...pressable(() => onIssueClick?.(task))} {...issueLink(task)}
              className="flex items-center justify-between p-2 rounded-lg border border-lira-border bg-gray-50/70 hover:bg-white hover:border-lira-blue transition-all cursor-pointer text-xs group"
            >
              <span className="font-bold text-lira-blue truncate mr-2 font-mono group-hover:underline">
                {task.key}
              </span>
              <span className="text-lira-text truncate flex-1">{task.title}</span>
              <span className="text-3xs ml-2 font-semibold text-gray-500 uppercase">
                {task.priority}
              </span>
            </div>
          ))}
          {issues.length > 4 && (
            <div className="text-3xs text-lira-muted text-right font-medium">
              +{issues.length - 4} more active tickets
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function WorkloadCard({ member, onIssueClick }: { member: Member; onIssueClick: CapacityState['onIssueClick'] }) {
  return (
    <div className="bg-white rounded-xl border border-lira-border p-5 space-y-4 hover:border-lira-blue transition-all">
      <MemberHeader member={member} />
      <MemberProgress member={member} />
      <ActiveTickets issues={member.issues.filter(i => i.status === 'inprogress')} onIssueClick={onIssueClick} />
    </div>
  );
}

const VIEWS = [{ id: 'person', label: 'Person' }, { id: 'team', label: 'Team' }] as const;

/** Person or team; shown only when teams exist, since without them a team view would be one "No team" card. */
function ViewChoice({ view, onChange }: { view: CapacityState['assigneeView']; onChange: CapacityState['setAssigneeView'] }) {
  return (
    <fieldset className="flex items-center gap-3 bg-white p-3 rounded-xl border border-lira-border" data-testid="assignee-view">
      <legend className="sr-only">Group assignees by</legend>
      <span className="text-xs font-bold text-lira-muted uppercase" aria-hidden>Group by:</span>
      {VIEWS.map(v => (
        <label key={v.id} className="flex items-center gap-1.5 text-xs font-semibold text-lira-text cursor-pointer">
          <input type="radio" name="assignee-view" value={v.id} checked={view === v.id} onChange={() => onChange(v.id)} /> {v.label}
        </label>
      ))}
    </fieldset>
  );
}

/** Workload grouped by person, or by team when there are teams and the team view is chosen. */
export function GroupByAssignee({ onIssueClick, groupBy, workloads, assigneeView, setAssigneeView, hasTeams, teamGroups }: CapacityState) {
  if (groupBy !== 'assignee') return null;
  const byTeam = hasTeams && assigneeView === 'team';
  return (
    <div className="space-y-4">
      {hasTeams && <ViewChoice view={assigneeView} onChange={setAssigneeView} />}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {byTeam
          ? teamGroups.map(g => <WorkloadCard key={g.id} member={g.workload} onIssueClick={onIssueClick} />)
          : workloads.map(member => <WorkloadCard key={member.initials} member={member} onIssueClick={onIssueClick} />)}
      </div>
    </div>
  );
}
