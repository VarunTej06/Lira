import { SpaceIcon } from '../common/SpaceIcon';
import { projectLink, sprintLink } from '../../utils/links';
import type React from 'react';
import { ArrowRight, FolderKanban, CalendarClock } from 'lucide-react';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import type { Project } from '../../types/project';
import { daysLeft, isDone, sprintName, type sprintStats } from '../../utils/sprintUtils';
import { TicketRow } from '../sprints/sprintParts';
import { CountUp, SequenceBar } from '../common/motion';
import { currentTime } from '../../utils/clock';
import { must } from '../../utils/must';

export const Card: React.FC<{ title: string; icon?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }> = ({ title, icon, action, children }) => (
  <section className="bg-white border border-lira-border rounded-2xl overflow-hidden">
    <header className="flex items-center justify-between px-4 py-3 border-b border-lira-border">
      <h2 className="text-sm font-semibold text-lira-text flex items-center gap-2">{icon}{title}</h2>
      {action}
    </header>
    {children}
  </section>
);

export const EmptyNote = ({ text }: { text: string }) => <p className="px-4 py-8 text-center text-sm text-lira-muted">{text}</p>;

/** A card body of ticket rows, each showing its space and sprint. */
export function TicketRows({ issues, spaceById, sprintKeys, onIssueClick }: {
  issues: Issue[]; spaceById: Map<number, Space>; sprintKeys: string[]; onIssueClick: (issue: Issue) => void;
}) {
  return (
    <>
      {issues.map(i => (
        <TicketRow key={i.id} issue={i} space={spaceById.get(i.spaceId)} showSpace showSprint sprintOptions={sprintKeys} onClick={onIssueClick} />
      ))}
    </>
  );
}

export function Greeting({ cur, onCreateIssue }: { cur: string; onCreateIssue: () => void }) {
  const hour = currentTime().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold text-lira-text flex items-center gap-2">
          {greeting}, Varun
        </h1>
        <p className="text-sm text-lira-muted mt-0.5">
          {currentTime().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })} · {sprintName(cur)} · {daysLeft(cur)} days left
        </p>
      </div>
      <button type="button" onClick={onCreateIssue} className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-lira-blue text-lira-on-blue text-sm font-semibold hover:bg-lira-blue-hover transition-colors cursor-pointer">
        + Create ticket
      </button>
    </div>
  );
}

export function StatTiles({ stats }: { stats: { label: string; value: number; icon: React.ReactNode; tone: string }[] }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {stats.map(s => (
        <div key={s.label} className="bg-white border border-lira-border rounded-2xl px-4 py-3 flex items-center gap-3">
          <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${s.tone}`}>{s.icon}</span>
          <div>
            <div className="text-2xl font-semibold text-lira-text leading-none"><CountUp value={s.value} /></div>
            <div className="text-2xs text-lira-muted mt-1">{s.label}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function SprintCard({ cur, curStats, onOpenSprint }: { cur: string; curStats: ReturnType<typeof sprintStats>; onOpenSprint: (key: string) => void }) {
  return (
    <Card title={sprintName(cur)} icon={<CalendarClock className="w-4 h-4 text-teal-500" />}
      action={<button onClick={() => onOpenSprint(cur)} {...sprintLink(cur)} className="text-xs text-lira-blue hover:underline cursor-pointer flex items-center gap-1">Open <ArrowRight className="w-3 h-3" /></button>}>
      <div className="p-4 space-y-3">
        <div className="flex justify-between text-xs text-lira-muted">
          <span><CountUp value={curStats.done} /> of {curStats.total} done</span>
          <span className="font-semibold text-lira-text"><CountUp value={curStats.percent} suffix="%" /></span>
        </div>
        <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
          {/* one smooth movement from left to right: green, and straight on into blue */}
          <SequenceBar className="h-full" segments={[
            { percent: curStats.total ? (curStats.done / curStats.total) * 100 : 0, className: 'bg-green-500' },
            { percent: curStats.total ? (curStats.inprogress / curStats.total) * 100 : 0, className: 'bg-blue-500' },
          ]} />
        </div>
        <div className="grid grid-cols-4 gap-2 text-center">
          {[['To Do', curStats.todo + curStats.backlog], ['In progress', curStats.inprogress], ['Blocked', curStats.blocked], ['Done', curStats.done]].map(([l, v]) => (
            <div key={l as string} className="rounded-xl bg-gray-50 border border-lira-border py-2">
              <div className="text-lg font-semibold text-lira-text"><CountUp value={v as number} /></div>
              <div className="text-3xs text-lira-muted">{l}</div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

export function SpacesCard({ spaces, issues, onOpenSpace }: { spaces: Space[]; issues: Issue[]; onOpenSpace: (spaceId: number) => void }) {
  return (
    <Card title="Your spaces">
      <div className="p-2 grid grid-cols-1 gap-1">
        {spaces.map(s => {
          const open = issues.filter(i => i.spaceId === s.id && i.type !== 'epic' && !isDone(i)).length;
          return (
            <button type="button" key={s.id} onClick={() => onOpenSpace(must(s.id))}
              className="flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-gray-50 transition-colors text-left cursor-pointer">
              <span className="w-8 h-8 rounded-lg flex items-center justify-center text-sm bg-lira-blue-light text-lira-blue"><SpaceIcon icon={s.icon} /></span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-medium text-lira-text truncate">{s.name}</span>
                <span className="block text-2xs text-lira-muted"><CountUp value={open} suffix=" open" /></span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-lira-muted" />
            </button>
          );
        })}
      </div>
    </Card>
  );
}

export function ProjectsCard({ projects, onOpenProject }: { projects: Project[]; onOpenProject: (project: Project) => void }) {
  return (
    <Card title="Projects" icon={<FolderKanban className="w-4 h-4 text-lira-blue" />}>
      <div className="p-2">
        {projects.length === 0 ? <EmptyNote text='No projects yet' /> : projects.map(p => (
          <button key={p.id} onClick={() => onOpenProject(p)} {...projectLink(p.id)}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-gray-50 transition-colors text-left cursor-pointer">
            <span className="w-8 h-8 rounded-lg bg-lira-blue text-lira-on-blue text-3xs font-bold flex items-center justify-center">{p.key.slice(0, 2)}</span>
            <span className="flex-1 min-w-0 text-sm font-medium text-lira-text truncate">{p.name}</span>
          </button>
        ))}
      </div>
    </Card>
  );
}
