import { useMemo } from 'react';
import type React from 'react';
import { summaryStats } from '../../utils/summaryStats';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import {
  EpicPanel, HighPriorityPanel, LabelsPanel, PriorityPanel, StatCards, StatusPanel, SummaryHero,
} from './SummaryPanels';

interface SummaryViewProps {
  issues: Issue[];
  space: Space | undefined;
  onIssueClick: (issue: Issue) => void;
}

export const SummaryView: React.FC<SummaryViewProps> = ({
  issues,
  space,
  onIssueClick,
}) => {
  const stats = useMemo(() => summaryStats(issues), [issues]);
  const share = (n: number) => (stats.total > 0 ? Math.round((n / stats.total) * 100) : 0);

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50/50 p-6 space-y-6">
      <SummaryHero space={space} stats={stats} />
      <StatCards stats={stats} share={share} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <StatusPanel stats={stats} share={share} />
        <PriorityPanel stats={stats} share={share} />
      </div>
      <EpicPanel stats={stats} onIssueClick={onIssueClick} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <HighPriorityPanel stats={stats} onIssueClick={onIssueClick} />
        <LabelsPanel stats={stats} />
      </div>
    </div>
  );
};
