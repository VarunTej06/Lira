import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, mount, q } from '../../../test/render';
import { CapacityBanner } from './CapacityBanner';
import type { CapacityState } from './useCapacityState';

afterEach(cleanup);
const banner = (over: Partial<CapacityState>) =>
  mount(<CapacityBanner {...({ space: undefined, groupBy: 'assignee', teamTotal: 104, teamDone: 92, teamInProgress: 3, teamPoints: 696, ...over } as CapacityState)} />);

describe('CapacityBanner', () => {
  it('shows the percent inside the ring, with done and in-progress counts beside it', () => {
    banner({});
    const text = document.body.textContent ?? '';
    expect(q('[role="img"]')?.textContent).toBe('88%');
    expect(text).toContain('92 of 104 done');
    expect(text).toContain('3 in progress');
    expect(text).not.toContain('% Done');
    expect(q('[role="img"]')?.getAttribute('aria-label')).toBe('88% done');
  });

  it('shows 100% inside the ring when every ticket is done', () => {
    banner({ teamDone: 104, teamInProgress: 0 });
    expect(q('[role="img"]')?.textContent).toBe('100%');
  });

  it('edge case: shows 0% and "0 of 0 done" when the sprint has no tickets', () => {
    banner({ teamTotal: 0, teamDone: 0, teamInProgress: 0, teamPoints: 0 });
    expect(q('[role="img"]')?.textContent).toBe('0%');
    expect(document.body.textContent).toContain('0 of 0 done');
    expect(document.body.textContent).toContain('0 in progress');
  });
});
