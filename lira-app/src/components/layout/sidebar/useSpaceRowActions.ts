import type React from 'react';
import { useState } from 'react';
import { confirmDialog } from '../../common/dialogStore';
import type { Space } from '../../../types/space';
import { deleteSpace } from '../../../hooks/useSpaces';

/** Star and delete actions of a space row; both close the row's menu first. */
export function useSpaceRowActions(setOpenMenuId: (id: number | null) => void) {
  const [starredIds, setStarredIds] = useState<Set<number>>(new Set());

  const toggleStar = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setStarredIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setOpenMenuId(null);
  };

  const handleDelete = async (space: Space, e: React.MouseEvent) => {
    e.stopPropagation();
    setOpenMenuId(null);
    if (!space.id) return;
    if (!(await confirmDialog({ title: 'Delete space', message: `Delete "${space.name}" and all its issues? This cannot be undone.`, confirmLabel: 'Delete space', tone: 'danger' }))) return;
    await deleteSpace(space.id);
  };

  return { starredIds, setStarredIds, toggleStar, handleDelete };
}
