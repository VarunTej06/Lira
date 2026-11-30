import { afterEach, describe, expect, it, vi } from 'vitest';
import { byText, click, cleanup, mount } from '../../test/render';
import { makeIssue, makeSpace } from '../../test/factories';
import { currentUser } from '../../utils/currentUser';
import { ForYouPage } from './ForYouPage';

afterEach(cleanup);
const noop = () => undefined;
const DAY = 86_400_000;

function page(issues: ReturnType<typeof makeIssue>[], over: Record<string, unknown> = {}) {
  const projects = [{ id: 'p1', key: 'PRJ', name: 'Project one' }] as never;
  mount(<ForYouPage spaces={[makeSpace({ id: 1, name: 'Alpha' })]} issues={issues} projects={projects} onIssueClick={noop} onOpenSpace={noop}
    onOpenProject={noop} onOpenSprint={noop} onCreateIssue={noop} {...over} />);
  return document.body.textContent ?? '';
}

describe('For you page cards', () => {
  const me = currentUser().initials;

  it('lists my open tickets, the late ones in their own card, and the projects', () => {
    const late = makeIssue({ assignee: me, title: 'Late one', dueDate: new Date(Date.now() - DAY).toISOString() as never });
    const text = page([late, makeIssue({ assignee: 'ZZ', title: 'Not mine' })]);
    expect(text).toContain('Assigned to me');
    expect(text).toContain('Late one');
    expect(text).toContain('Overdue & due soon');
    expect(text).toContain('Project one');
    expect(text).toContain('Alpha');
  });

  it('edge case: says so when nothing is assigned and there are no projects, and hides the overdue card', () => {
    const text = page([], { projects: [] });
    expect(text).toContain('Nothing assigned to you. Enjoy the quiet.');
    expect(text).toContain('No projects yet');
    expect(text).not.toContain('Overdue & due soon');
  });

  it('calls the handlers for Create ticket and for a space', async () => {
    const onCreateIssue = vi.fn();
    const onOpenSpace = vi.fn();
    page([], { onCreateIssue, onOpenSpace });
    await click(byText('button', '+ Create ticket'));
    expect(onCreateIssue).toHaveBeenCalledTimes(1);
    await click(byText('button', /Alpha/));
    expect(onOpenSpace).toHaveBeenCalledWith(1);
  });
});
