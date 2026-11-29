import type React from 'react';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import { ColumnDropZone, ColumnHeader } from './BoardColumnParts';
import { useColumnWipLimit } from './useColumnWipLimit';
import { PALETTE } from '../../theme/palette';

interface BoardColumnProps {
  id: string;
  title: string;
  issues: Issue[];
  allIssues?: Issue[];
  space?: Space;
  onIssueClick: (issue: Issue) => void;
  onAddIssue: (status: string) => void;
  accentColor?: string;
  minHeight?: number;
  wipLimit?: number;
}

const COLUMN_HEADER_STYLES: Record<string, { color: string; bg: string; dot: string }> = {
  backlog: { color: PALETTE.textMuted, bg: PALETTE.surfaceMuted, dot: PALETTE.textMuted },
  todo: { color: PALETTE.textStrong, bg: PALETTE.border, dot: PALETTE.textStrong },
  inprogress: { color: PALETTE.brand, bg: PALETTE.brandBg, dot: PALETTE.amber },
  done: { color: PALETTE.successText, bg: PALETTE.successBg, dot: PALETTE.success },
};

export const BoardColumn: React.FC<BoardColumnProps> = ({
  id,
  title,
  issues,
  allIssues,
  space,
  onIssueClick,
  onAddIssue,
  accentColor,
  minHeight,
  wipLimit: propWipLimit,
}) => {
  const style = COLUMN_HEADER_STYLES[id] || COLUMN_HEADER_STYLES.todo;

  const internalLimit = useColumnWipLimit(id, title);

  const activeLimit = propWipLimit !== undefined ? propWipLimit : internalLimit;
  const isExceeded = activeLimit !== undefined && activeLimit > 0 && issues.length > activeLimit;

  return (
    <div className={`flex flex-col w-[300px] min-w-[300px] max-w-[300px] flex-shrink-0 self-stretch rounded-xl transition-all ${
      isExceeded ? 'ring-2 ring-red-400 bg-red-50/20' : ''
    }`}>
      <ColumnHeader id={id} title={title} count={issues.length} limit={activeLimit} isExceeded={isExceeded} style={style}
        accentColor={accentColor} onAddIssue={onAddIssue} />
      <ColumnDropZone id={id} title={title} issues={issues} allIssues={allIssues} space={space} minHeight={minHeight}
        onIssueClick={onIssueClick} onAddIssue={onAddIssue} />
    </div>
  );
};
