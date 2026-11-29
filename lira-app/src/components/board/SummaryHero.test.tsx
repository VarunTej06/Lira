import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, mount, q } from '../../test/render';
import { SummaryHero, type SummaryStats } from './SummaryPanels';

afterEach(cleanup);
const hero = (done: number, total: number, completionRate: number) =>
  mount(<SummaryHero space={undefined} stats={{ done, total, completionRate } as SummaryStats} />);

describe('SummaryHero', () => {
  it('prints "92 of 104 done" beside the ring and the percent once, inside the ring', () => {
    hero(92, 104, 88);
    expect(document.body.textContent).toContain('92 of 104 done');
    expect(q('[role="img"]')?.textContent).toBe('88%');
    expect(document.body.textContent?.split('88%').length).toBe(2);
    expect(q('[role="img"]')?.getAttribute('aria-label')).toBe('88% done');
  });

  it('edge case: shows "0 of 0 done" and 0% for a space with no tickets', () => {
    hero(0, 0, 0);
    expect(document.body.textContent).toContain('0 of 0 done');
    expect(q('[role="img"]')?.textContent).toBe('0%');
  });
});
