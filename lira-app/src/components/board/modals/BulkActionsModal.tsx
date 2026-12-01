import { confirmDialog } from '../../common/dialogStore';
import type React from 'react';
import { useState } from 'react';
import { Check } from 'lucide-react';
import { Modal } from '../../common/Modal';
import { BulkIssueList, BulkToolbar } from './BulkActionsParts';
import { db } from '../../../db/db';
import { saveToDiskNow } from '../../../services/localDiskSync';
import { updateIssue } from '../../../hooks/useIssues';
import type { Issue } from '../../../types/issue';
import type { Space } from '../../../types/space';
import { must } from '../../../utils/must';
import { useAssigneeHint, useAssignees } from '../../../hooks/useAssignees';
import { initialsOf } from '../../../utils/hostedProfile';

const STATUSES = [['backlog', 'Backlog'], ['todo', 'To Do'], ['inprogress', 'In Progress'], ['done', 'Done']];
const PRIORITIES = [['highest', 'Highest'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low'], ['lowest', 'Lowest']];

/** A labelled choice and its Apply button. */
function ApplyRow({ label, value, onChange, options, disabled, onApply }: {
  label: string; value: string; onChange: (v: string) => void; options: string[][]; disabled: boolean; onApply: () => void;
}) {
  return (
    <div className="space-y-1">
      <span className="text-3xs font-bold text-lira-muted uppercase">{label}</span>
      <div className="flex gap-1.5">
        <select value={value} onChange={e => onChange(e.target.value)} className="flex-1 px-2 py-1.5 text-xs border border-lira-border rounded-lg bg-white">
          {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
        </select>
        <button type="button" onClick={onApply} disabled={disabled} className="px-2.5 py-1.5 text-xs font-semibold bg-lira-blue text-lira-on-blue rounded-lg hover:bg-lira-blue-hover disabled:opacity-40 cursor-pointer whitespace-nowrap">Apply</button>
      </div>
    </div>
  );
}

/** Change the status, priority or assignee of, or delete, many tickets of a space at once. */
export const BulkActionsModal: React.FC<{ isOpen: boolean; onClose: () => void; space: Space | undefined; issues: Issue[] }> = ({ isOpen, onClose, space, issues }) => {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [batchStatus, setBatchStatus] = useState('inprogress');
  const [batchPriority, setBatchPriority] = useState('high');
  const [batchAssignee, setBatchAssignee] = useState('');
  const people = useAssignees(space?.id).filter(o => o.value !== '');
  const hint = useAssigneeHint(space?.id);
  const assignees = [...people.map(o => [o.value, o.label]), ['Unassigned', 'Unassigned']];
  const chosen = batchAssignee || assignees[0]?.[0] || 'Unassigned';
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const count = selectedIds.size;
  const allSelected = issues.length > 0 && count === issues.length;
  const toggleSelectAll = () => setSelectedIds(allSelected ? new Set() : new Set(issues.map(i => must(i.id)).filter(Boolean)));
  const toggleSelect = (id: number) => setSelectedIds(prev => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next; });

  /** Runs one change for every selected ticket, shows the result (or the error), and closes after a moment. */
  const run = async (apply: (id: number) => Promise<unknown>, success: string, opts: { toast: boolean; closeAfter: number }) => {
    if (count === 0) return;
    setIsProcessing(true);
    try {
      for (const id of selectedIds) await apply(id);
      setFeedback(`✓ ${success}`);
      if (opts.toast) setSavedToast(true);
      setTimeout(() => { setSavedToast(false); setFeedback(null); onClose(); }, opts.closeAfter);
      return true;
    } catch (err) {
      setFeedback(`Error: ${err instanceof Error ? err.message : 'Failed'}`);
    } finally {
      setIsProcessing(false);
    }
  };
  const apply = (change: Partial<Issue>, success: string) => run(id => updateIssue(id, change), success, { toast: true, closeAfter: 2000 });

  const handleBulkDelete = async () => {
    if (count === 0) return;
    if (!(await confirmDialog({ title: 'Delete work items', message: `Permanently delete ${count} selected work item${count === 1 ? '' : 's'}? This cannot be undone.`, confirmLabel: 'Delete', tone: 'danger' }))) return;
    const done = await run(async id => { await db.issues.delete(id); }, `Deleted ${count} issues.`, { toast: false, closeAfter: 1200 });
    if (done) { await saveToDiskNow(); setSelectedIds(new Set()); }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Bulk Actions · ${space?.name || 'Workspace'}`} size="lg">
      <div className="p-6 space-y-4 text-lira-text">
        <p className="text-xs text-lira-muted">Select multiple work items to update statuses, reassign owners, or batch update priorities in bulk.</p>

        <BulkToolbar count={count} total={issues.length} allSelected={allSelected} isProcessing={isProcessing} onToggleAll={toggleSelectAll} onDelete={handleBulkDelete}>
          <ApplyRow label="Change Status" value={batchStatus} onChange={setBatchStatus} options={STATUSES} disabled={count === 0 || isProcessing}
            onApply={() => apply({ status: batchStatus as Issue['status'] }, `Moved ${count} issues to "${batchStatus}".`)} />
          <ApplyRow label="Set Priority" value={batchPriority} onChange={setBatchPriority} options={PRIORITIES} disabled={count === 0 || isProcessing}
            onApply={() => apply({ priority: batchPriority as Issue['priority'] }, `Updated priority of ${count} issues to "${batchPriority}".`)} />
          <ApplyRow label="Reassign To" value={chosen} onChange={setBatchAssignee} options={assignees} disabled={count === 0 || isProcessing}
            onApply={() => apply(chosen === 'Unassigned' ? { assignee: '', assigneeInitials: '' } : { assignee: chosen, assigneeInitials: initialsOf(chosen) }, `Assigned ${count} issues to "${chosen}".`)} />
        </BulkToolbar>
        {hint && <p className="text-2xs text-lira-muted">{hint}</p>}

        {feedback && <div className="p-2.5 bg-lira-blue-light text-lira-text text-xs rounded-lg border border-lira-border font-semibold">{feedback}</div>}

        <BulkIssueList issues={issues} selectedIds={selectedIds} onToggle={toggleSelect} />

        <div className="flex justify-end border-t border-lira-border pt-4">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-semibold bg-lira-blue text-lira-on-blue rounded-lg hover:bg-lira-blue-hover cursor-pointer">Done</button>
        </div>
      </div>

      {savedToast && (
        <div className="fixed bottom-6 right-6 z-[100] flex items-center gap-2 px-4 py-2.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg animate-fade-in pointer-events-none">
          <Check className="w-4 h-4 text-white" /><span>✓ Saved</span>
        </div>
      )}
    </Modal>
  );
};
