import type React from 'react';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import { getPriorityConfig } from '../../utils/priorityUtils';
import { toneStyle } from '../../utils/tone';
import { Avatar } from '../common/Avatar';
import { PriorityIcon } from '../common/Icons';
import { ROW_SLOT, type RowSlotName } from './rowSlots';
import { statusMeta } from './statusMeta';

/** A fixed-width box that keeps its content in the middle and never shrinks. */
export const RowSlot: React.FC<{ name: RowSlotName; children?: React.ReactNode }> = ({ name, children }) => (
  <span data-slot={name} className={`${ROW_SLOT[name]} flex-shrink-0 items-center justify-center min-w-0`}>{children}</span>
);

interface Props {
  issue: Issue;
  space?: Space;
  showSpace?: boolean;
  /** The sprint column holds the sprint chip, or the "carried" note when the chip is off. */
  sprint: React.ReactNode;
}

/** Space key, sprint, priority, status, story points and assignee of one ticket, each in its own slot. */
export function TicketRowMeta({ issue, space, showSpace, sprint }: Props) {
  const st = statusMeta(issue.status);
  return (
    <>
      {showSpace && (
        <RowSlot name="space">
          {space && <span className="text-3xs font-semibold px-1.5 py-0.5 rounded bg-gray-200 text-gray-800 truncate" title={space.name}>{space.key}</span>}
        </RowSlot>
      )}
      <RowSlot name="sprint">{sprint}</RowSlot>
      <RowSlot name="priority"><span title={getPriorityConfig(issue.priority).label}><PriorityIcon priority={issue.priority} /></span></RowSlot>
      <RowSlot name="status">
        <span className="text-3xs font-semibold px-1 py-0.5 rounded w-full text-center truncate" title={st.label} style={toneStyle(st.color, st.bg)}>{st.label}</span>
      </RowSlot>
      <RowSlot name="points">
        {typeof issue.storyPoints === 'number' && (
          <span className="text-3xs bg-gray-100 text-gray-600 rounded-full px-1.5 py-0.5" title="Story points">{issue.storyPoints}</span>
        )}
      </RowSlot>
      <RowSlot name="avatar"><Avatar initials={issue.assigneeInitials} size="xs" /></RowSlot>
    </>
  );
}
