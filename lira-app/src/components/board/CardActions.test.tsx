import { afterEach, describe, expect, it, vi } from 'vitest';
import { CardActions } from './CardActions';
import { makeIssue } from '../../test/factories';
import { STATUS_LIST, statusLabel } from '../../utils/status';
import { cleanup, click, mount, q, qa } from '../../test/render';

vi.mock('../../hooks/useIssues', () => ({ updateIssue: vi.fn(), deleteIssue: vi.fn() }));

afterEach(cleanup);

describe('CardActions status buttons', () => {
  it('names every status button by its visible label', async () => {
    mount(<CardActions issue={makeIssue({ status: 'todo' })} hasParent eligibleParents={[]} onOpen={vi.fn()} />);
    await click(q('button[aria-label="Card actions"]'));
    const names = qa<HTMLButtonElement>('[role="menu"] button').map(b => b.getAttribute('aria-label'));
    for (const m of STATUS_LIST) expect(names).toContain(statusLabel(m.id as string));
  });

  it('edge case: shows no menu until the card menu is opened', () => {
    mount(<CardActions issue={makeIssue()} hasParent eligibleParents={[]} onOpen={vi.fn()} />);
    expect(q('[role="menu"]')).toBeNull();
  });
});
