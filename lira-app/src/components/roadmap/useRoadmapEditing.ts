import { useState, type Dispatch, type SetStateAction } from 'react';
import { notifySaved } from '../common/savedToastStore';
import type { Issue } from '../../types/issue';
import type { Space } from '../../types/space';
import { itemChecklist, type Roadmap, type RoadmapItem } from '../../utils/roadmapUtils';
import { syncEpicFromItem } from '../../services/roadmapEpics';
import type { Notice } from './useEnsureEpics';
import type { ItemSaveOptions } from './itemDraft';
import type { blankMilestone } from './blankItems';
import { withItem, withMilestone, withoutItem } from './roadmapDetailRules';
import { prepareItemSave } from './saveItemFlow';

export const openIssueEvent = (issue: Issue) => window.dispatchEvent(new CustomEvent('lira-open-issue', { detail: issue }));

type Milestone = ReturnType<typeof blankMilestone>;

interface EditingContext {
  roadmap: Roadmap;
  issues: Issue[];
  space: Space | undefined;
  update: (id: string, change: (r: Roadmap) => Roadmap) => void;
  setNotice: Dispatch<SetStateAction<Notice>>;
}

/** The item and milestone dialogs of one roadmap, and everything that saves, deletes or opens from them. */
export function useRoadmapEditing({ roadmap, issues, space, update, setNotice }: EditingContext) {
  const [editing, setEditing] = useState<{ item: RoadmapItem; isNew: boolean } | null>(null);
  const [editingMs, setEditingMs] = useState<{ ms: Milestone; isNew: boolean } | null>(null);

  /** Dates or length changed by dragging: save the item and push the dates to its epic. */
  const changeItem = (item: RoadmapItem) => {
    update(roadmap.id, r => ({ ...r, items: r.items.map(i => (i.id === item.id ? item : i)) }));
    void syncEpicFromItem(item);
  };
  const saveItem = async (item: RoadmapItem, opts: ItemSaveOptions) => {
    let saved: Awaited<ReturnType<typeof prepareItemSave>>;
    try {
      saved = await prepareItemSave(item, opts, roadmap, space);
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Could not create the epic.' });
      return;
    }
    if (saved.notice) setNotice(saved.notice);
    update(roadmap.id, r => withItem(r, saved.item, opts.newLane));
    notifySaved('Roadmap item saved');
    setEditing(null);
  };
  const deleteItem = (id: string) => {
    update(roadmap.id, r => withoutItem(r, id));
    setEditing(null);
  };
  const openItem = (id: string) => {
    const item = roadmap.items.find(i => i.id === id);
    if (item) setEditing({ item: { ...item, children: itemChecklist(item, issues) }, isNew: false }); // ticks made on the task show here
  };
  // Opening the epic (or its task) closes the edit dialog first, so the ticket popup is not hidden behind it.
  // The roadmap page stays where it is, and is what you see again when the ticket popup closes.
  const openByKey = (key: string) => {
    const t = issues.find(i => i.key === key);
    setEditing(null);
    if (t) window.setTimeout(() => openIssueEvent(t), 0);
  };
  const saveMs = (m: Milestone) => {
    update(roadmap.id, r => withMilestone(r, m));
    setEditingMs(null);
    notifySaved('Milestone saved');
  };
  const deleteMs = (id: string) => {
    update(roadmap.id, r => ({ ...r, milestones: r.milestones.filter(m => m.id !== id) }));
    setEditingMs(null);
  };
  const openMilestone = (id: string) => {
    const ms = roadmap.milestones.find(m => m.id === id);
    if (ms) setEditingMs({ ms, isNew: false });
  };

  return { editing, setEditing, editingMs, setEditingMs, changeItem, saveItem, deleteItem, openItem, openByKey, saveMs, deleteMs, openMilestone };
}
