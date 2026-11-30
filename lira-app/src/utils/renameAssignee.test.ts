import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Issue } from '../types/issue';
import { db } from '../db/db';
import { makeIssue } from '../test/factories';
import { carryRename, renameAssignee } from './renameAssignee';

const issue = (id: number, assignee: string | undefined, type: Issue['type'] = 'task'): Issue => makeIssue({ id, assignee, assigneeInitials: 'XX', type });

describe('renaming an assignee on tickets', () => {
  it('gives the new name and its initials to every ticket of the old name', () => {
    const out = renameAssignee([issue(1, 'Asha Rao'), issue(2, 'Asha Rao')], 'Asha Rao', 'Asha Menon');
    expect(out.map(i => [i.assignee, i.assigneeInitials])).toEqual([['Asha Menon', 'AM'], ['Asha Menon', 'AM']]);
  });
  it('includes epics', () => {
    expect(renameAssignee([issue(1, 'Asha Rao', 'epic')], 'Asha Rao', 'Ana Rao').map(i => i.id)).toEqual([1]);
  });
  it('leaves tickets of other names untouched and unlisted', () => {
    expect(renameAssignee([issue(1, 'Ben Lee'), issue(2, undefined)], 'Asha Rao', 'Ana Rao')).toEqual([]);
  });
  it('edge case: an unchanged name changes nothing', () => {
    expect(renameAssignee([issue(1, 'Asha Rao')], 'Asha Rao', 'Asha Rao')).toEqual([]);
  });
  it('edge case: no tickets at all gives an empty list', () => {
    expect(renameAssignee([], 'Asha Rao', 'Ana Rao')).toEqual([]);
  });
});

describe('saving a renamed assignee', () => {
  beforeEach(async () => { await db.issues.clear(); });
  it('writes the new name and initials on the tickets of the old name only', async () => {
    const a = await db.issues.add(makeIssue({ id: undefined, assignee: 'Asha Rao', assigneeInitials: 'AR' }));
    const b = await db.issues.add(makeIssue({ id: undefined, assignee: 'Ben Lee', assigneeInitials: 'BL' }));
    await carryRename('Asha Rao', 'Ana Rao');
    expect(await db.issues.get(a)).toMatchObject({ assignee: 'Ana Rao', assigneeInitials: 'AR' });
    expect(await db.issues.get(b)).toMatchObject({ assignee: 'Ben Lee', assigneeInitials: 'BL' });
  });
  it('edge case: an unchanged name writes nothing', async () => {
    const a = await db.issues.add(makeIssue({ id: undefined, assignee: 'Asha Rao' }));
    const before = await db.issues.get(a);
    await carryRename('Asha Rao', 'Asha Rao');
    expect(await db.issues.get(a)).toEqual(before);
  });
});
