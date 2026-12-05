import { Droppable } from '@hello-pangea/dnd';
import { Plus, AlertCircle } from 'lucide-react';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import { IssueCard } from './IssueCard';
import { toneStyle } from '../../utils/tone';

export interface ColumnStyle { color: string; bg: string; dot: string }

/** The column's title row: its colour dot, the ticket count (or "count / limit"), and the Add button. */
export function ColumnHeader({ id, title, count, limit, isExceeded, style, accentColor, onAddIssue }: {
  id: string; title: string; count: number; limit: number | undefined; isExceeded: boolean; style: ColumnStyle;
  accentColor: string | undefined; onAddIssue: (status: string) => void;
}) {
  // A new ticket starts in Backlog or To Do (newTicketStatus), so the later columns say where it lands instead of their own name.
  const addLabel = id === 'inprogress' || id === 'done' ? 'Add issue (new tickets start in To Do)' : `Add issue to ${title}`;
  return (
    <div className="flex items-center justify-between px-2 py-2 mb-2 flex-shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        <div
          className="w-2.5 h-2.5 rounded-full flex-shrink-0"
          style={{ backgroundColor: accentColor || style.dot }}
        />
        <span className="text-sm font-semibold text-lira-text truncate">{title}</span>

        {limit !== undefined && limit > 0 ? (
          <span
            className={`ml-1 px-2 py-0.5 text-xs font-bold rounded-full flex-shrink-0 flex items-center gap-1 transition-all ${
              isExceeded ? 'bg-red-500 text-white animate-pulse ring-2 ring-red-300' : 'bg-gray-200 text-gray-700'
            }`}
            title={isExceeded ? `WIP limit exceeded! (${count} / ${limit})` : `WIP Limit: ${count} / ${limit}`}
          >
            {isExceeded && <AlertCircle className="w-3 h-3" />}
            {count} / {limit}
          </span>
        ) : (
          <span
            className="ml-1 px-2 py-0.5 text-xs font-bold rounded-full flex-shrink-0"
            style={toneStyle(style.color, style.bg)}
          >
            {count}
          </span>
        )}
      </div>

      {/* Top-right Add Issue button aligned with heading */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onAddIssue(id);
        }}
        className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-lira-muted hover:text-lira-blue hover:bg-white/80 border border-transparent hover:border-lira-border transition-all cursor-pointer flex-shrink-0 group"
        title={addLabel}
        aria-label={addLabel}
      >
        <Plus className="w-3.5 h-3.5 text-lira-muted group-hover:text-lira-blue transition-colors" />
        <span className="group-hover:text-lira-blue transition-colors">Add</span>
      </button>
    </div>
  );
}

/** The drop area under a header: the cards, a placeholder while dragging, and a prompt when the column is empty. */
export function ColumnDropZone({ id, title, issues, allIssues, space, minHeight, onIssueClick, onAddIssue }: {
  id: string; title: string; issues: Issue[]; allIssues: Issue[] | undefined; space: Space | undefined; minHeight: number | undefined;
  onIssueClick: (issue: Issue) => void; onAddIssue: (status: string) => void;
}) {
  return (
    <Droppable droppableId={id}>
      {(provided, snapshot) => (
        <div
          ref={provided.innerRef}
          {...provided.droppableProps}
          style={{ minHeight: `${minHeight || 650}px` }}
          className={`flex flex-col gap-2.5 p-2 rounded-xl transition-colors duration-150 flex-1 w-full ${
            snapshot.isDraggingOver ? 'bg-lira-blue-light/95 border-2 border-dashed border-lira-blue/70 ring-2 ring-lira-blue/20' : 'bg-gray-100/50 hover:bg-gray-100 border-2 border-transparent'
          }`}
        >
          {issues.map((issue, index) => (
            <IssueCard
              key={issue.id}
              issue={issue}
              index={index}
              space={space}
              allIssues={allIssues}
              onClick={onIssueClick}
            />
          ))}
          {provided.placeholder}

          {/* Empty column placeholder */}
          {issues.length === 0 && !snapshot.isDraggingOver && (
            <button
              type="button"
              onClick={() => onAddIssue(id)}
              className="w-full flex flex-col items-center justify-center py-10 px-4 border-2 border-dashed border-gray-200 hover:border-lira-blue/50 hover:bg-lira-blue-light/20 rounded-xl text-center cursor-pointer transition-all group my-1 select-none flex-1 min-h-[140px]"
            >
              <span className="text-xs text-lira-muted group-hover:text-lira-blue font-medium">
                No {title.toLowerCase()} issues
              </span>
              <span className="text-xs text-lira-blue mt-1.5 font-semibold flex items-center gap-1 group-hover:underline">
                <Plus className="w-3.5 h-3.5" /> Add issue
              </span>
            </button>
          )}
        </div>
      )}
    </Droppable>
  );
}
