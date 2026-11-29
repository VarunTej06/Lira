import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, mount, qa } from '../../../test/render';
import { makeIssue } from '../../../test/factories';
import { ROW_SLOT } from '../../sprints/rowSlots';
import { RecentIssues } from './OverviewTab';

afterEach(cleanup);
const rows = (issues: ReturnType<typeof makeIssue>[]) => mount(<RecentIssues recentIssues={issues} onIssueClick={() => undefined} />);

describe('Recent activity rows', () => {
  it('give every row a status slot and a date slot of fixed width', () => {
    rows([makeIssue({ id: 1, key: 'A-1', status: 'inprogress' }), makeIssue({ id: 2, key: 'A-2', status: 'done' })]);
    for (const name of ['status', 'when'] as const) {
      const slots = qa(`[data-slot="${name}"]`);
      expect(slots).toHaveLength(2);
      for (const s of slots) {
        expect(s.className).toContain(ROW_SLOT[name]);
        expect(s.className).toContain('flex-shrink-0');
      }
    }
  });

  it('keep the slots when a ticket has no dates, showing "Recently"', () => {
    rows([makeIssue({ id: 3, key: 'A-3', createdAt: undefined, updatedAt: undefined } as never)]);
    expect(qa('[data-slot="when"]')[0].textContent).toBe('Recently');
    expect(qa('[data-slot="status"]')).toHaveLength(1);
  });

  it('cut a long status with a tooltip instead of widening the slot', () => {
    rows([makeIssue({ id: 4, key: 'A-4', status: 'Waiting for the customer to reply' })]);
    const pill = qa('[data-slot="status"] span')[0];
    expect(pill.className).toContain('truncate');
    expect(pill.getAttribute('title')).toBeTruthy();
  });
});
