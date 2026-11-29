import type React from 'react';
import { useMemo } from 'react';
import { AlertTriangle, Clock, CheckCircle2, ListTodo } from 'lucide-react';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import type { Project } from '../../types/project';
import { allSprintKeys, currentSprintKey, isDone, issuesInSprint, sprintStats } from '../../utils/sprintUtils';
import { CountUp } from '../common/motion';
import { isMine } from '../../utils/currentUser';
import { currentTimeMs } from '../../utils/clock';
import { dueBuckets, recentlyTouched, sortOpenByUrgency } from '../../utils/forYouData';
import { must } from '../../utils/must';
import { Card, EmptyNote, Greeting, ProjectsCard, SpacesCard, SprintCard, StatTiles, TicketRows } from './ForYouParts';

interface ForYouPageProps {
  spaces: Space[];
  issues: Issue[];
  projects: Project[];
  onIssueClick: (issue: Issue) => void;
  onOpenSpace: (spaceId: number) => void;
  onOpenProject: (project: Project) => void;
  onOpenSprint: (key: string) => void;
  onCreateIssue: () => void;
}

/** Personal landing page: what's on my plate, what's late, and shortcuts into every part of Lira. */
export const ForYouPage: React.FC<ForYouPageProps> = ({
  spaces, issues, projects, onIssueClick, onOpenSpace, onOpenProject, onOpenSprint, onCreateIssue,
}) => {
  const spaceById = useMemo(() => new Map(spaces.map(s => [must(s.id), s])), [spaces]);
  const sprintKeys = useMemo(() => allSprintKeys(issues), [issues]);
  const cur = currentSprintKey();

  const mine = useMemo(() => issues.filter(i => isMine(i) && i.type !== 'epic'), [issues]);
  const myOpen = useMemo(() => sortOpenByUrgency(mine), [mine]);
  const { overdue, dueSoon } = dueBuckets(myOpen, currentTimeMs());
  const doneThisSprint = mine.filter(i => isDone(i) && issuesInSprint([i], cur).length > 0).length;
  const recent = useMemo(() => recentlyTouched(issues), [issues]);
  const curStats = sprintStats(issuesInSprint(issues, cur)); // one pass over the tickets: cheaper than keeping a memo in step

  const stats = [
    { label: 'Assigned to me', value: myOpen.length, icon: <ListTodo className="w-4 h-4" />, tone: 'text-lira-blue bg-lira-blue-light' },
    { label: 'Overdue', value: overdue.length, icon: <AlertTriangle className="w-4 h-4" />, tone: 'text-red-600 bg-red-50' },
    { label: 'Due in 7 days', value: dueSoon.length, icon: <Clock className="w-4 h-4" />, tone: 'text-amber-600 bg-amber-50' },
    { label: 'Done this sprint', value: doneThisSprint, icon: <CheckCircle2 className="w-4 h-4" />, tone: 'text-emerald-600 bg-emerald-50' },
  ];
  const rows = { spaceById, sprintKeys, onIssueClick };

  return (
    <div className="flex-1 overflow-y-auto bg-lira-bg">
      <div className="max-w-6xl mx-auto p-6 space-y-5">
        <Greeting cur={cur} onCreateIssue={onCreateIssue} />
        <StatTiles stats={stats} />

        <div className="grid xl:grid-cols-3 gap-5">
          <div className="xl:col-span-2 space-y-5">
            <Card title="Assigned to me" icon={<ListTodo className="w-4 h-4 text-lira-blue" />}
              action={<span className="text-xs text-lira-muted"><CountUp value={myOpen.length} suffix=" open" /></span>}>
              {myOpen.length === 0 ? <EmptyNote text="Nothing assigned to you. Enjoy the quiet." /> : <TicketRows issues={myOpen.slice(0, 8)} {...rows} />}
            </Card>

            {(overdue.length > 0 || dueSoon.length > 0) && (
              <Card title="Overdue & due soon" icon={<AlertTriangle className="w-4 h-4 text-amber-500" />}>
                <TicketRows issues={[...overdue, ...dueSoon].slice(0, 6)} {...rows} />
              </Card>
            )}

            <Card title="Recently worked on" icon={<Clock className="w-4 h-4 text-lira-muted" />}>
              <TicketRows issues={recent} {...rows} />
            </Card>
          </div>

          <div className="space-y-5">
            <SprintCard cur={cur} curStats={curStats} onOpenSprint={onOpenSprint} />
            <SpacesCard spaces={spaces} issues={issues} onOpenSpace={onOpenSpace} />
            <ProjectsCard projects={projects} onOpenProject={onOpenProject} />
          </div>
        </div>
      </div>
    </div>
  );
};
