import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, click, mount, q } from '../test/render';
import { useCreateIssueDialog } from './useCreateIssueDialog';
import { must } from '../utils/must';

afterEach(cleanup);

function Probe() {
  const d = useCreateIssueDialog();
  return (
    <div>
      <span data-testid="state">{JSON.stringify({ isOpen: d.isOpen, status: d.status, sprint: d.sprint ?? null, spaceId: d.spaceId ?? null, chooseSpace: d.chooseSpace, type: d.type ?? null })}</span>
      <button type="button" data-testid="plain" onClick={() => d.open('todo')} />
      <button type="button" data-testid="full" onClick={() => d.open('inprogress', { sprint: '2026-12', spaceId: 4, chooseSpace: true, type: 'bug' })} />
      <button type="button" data-testid="close" onClick={d.close} />
    </div>
  );
}
const state = () => JSON.parse(must(must(q('[data-testid="state"]')).textContent));

describe('useCreateIssueDialog', () => {
  it('starts closed with To Do', () => {
    mount(<Probe />);
    expect(state()).toEqual({ isOpen: false, status: 'todo', sprint: null, spaceId: null, chooseSpace: false, type: null });
  });
  it('opens with the status, and with sprint, space, choose-space and ticket type when given', async () => {
    mount(<Probe />);
    await click(q('[data-testid="full"]'));
    expect(state()).toEqual({ isOpen: true, status: 'inprogress', sprint: '2026-12', spaceId: 4, chooseSpace: true, type: 'bug' });
  });
  it('forgets the options of an earlier opening', async () => {
    mount(<Probe />);
    await click(q('[data-testid="full"]'));
    await click(q('[data-testid="plain"]'));
    expect(state()).toEqual({ isOpen: true, status: 'todo', sprint: null, spaceId: null, chooseSpace: false, type: null });
  });
  it('closes', async () => {
    mount(<Probe />);
    await click(q('[data-testid="plain"]'));
    await click(q('[data-testid="close"]'));
    expect(state().isOpen).toBe(false);
  });
});
