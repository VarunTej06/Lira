import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { Issue } from '../types/issue';
import { sprintKey } from '../utils/sprintUtils';

export function useIssuesBySpace(spaceId: number | undefined) {
  return useLiveQuery<Issue[], Issue[]>(
    async () => {
      if (!spaceId) return [];
      return await db.issues.where('spaceId').equals(spaceId).sortBy('rank');
    },
    [spaceId],
    []
  );
}

export function useAllIssues() {
  return useLiveQuery<Issue[], Issue[]>(
    async () => {
      return await db.issues.toArray();
    },
    [],
    []
  );
}


export function useIssue(id: number | undefined) {
  return useLiveQuery<Issue | undefined>(
    () => id ? db.issues.get(id) : undefined,
    [id]
  );
}

// Get direct children of an issue
export function useChildIssues(parentId: number | undefined) {
  return useLiveQuery<Issue[], Issue[]>(
    async () => {
      if (parentId === undefined) return [];
      return await db.issues.where('parentId').equals(parentId).sortBy('rank');
    },
    [parentId],
    []
  );
}


import { createIssueHosted } from '../services/hostedSync';
import { triggerDiskSync } from '../services/localDiskSync';
import { isHosted } from '../utils/edition';

export async function updateIssue(id: number, changes: Partial<Issue>): Promise<void> {
  await db.issues.update(id, { ...changes, updatedAt: new Date() });
  triggerDiskSync();
}

export async function createIssue(issue: Omit<Issue, 'id'>): Promise<number> {
  const full = { ...issue, sprint: issue.sprint || sprintKey(new Date()) };
  const id = isHosted() ? await createIssueHosted(full) : await db.issues.add(full);
  triggerDiskSync();
  return id;
}

export async function deleteIssue(id: number): Promise<void> {
  // Also delete all children recursively
  const children = await db.issues.where('parentId').equals(id).toArray();
  for (const child of children) {
    if (child.id) await deleteIssue(child.id);
  }
  await db.issues.delete(id);
  triggerDiskSync();
}

export async function moveIssue(id: number, newStatus: string, newRank: number): Promise<void> {
  await db.issues.update(id, { status: newStatus, rank: newRank, updatedAt: new Date() });
  triggerDiskSync();
}

export async function getNextIssueKey(spaceKey: string): Promise<string> {
  const all = await db.issues.toArray();
  const spaceIssues = all.filter(i => i.key.startsWith(`${spaceKey}-`));
  const numbers = spaceIssues.map(i => {
    const num = parseInt(i.key.split('-')[1], 10);
    return Number.isNaN(num) ? 0 : num;
  });
  const max = numbers.length > 0 ? Math.max(...numbers) : 0;
  return `${spaceKey}-${max + 1}`;
}
