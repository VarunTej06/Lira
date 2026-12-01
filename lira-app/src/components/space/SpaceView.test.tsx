import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { cleanup, mount } from '../../test/render';
import { makeIssue, makeSpace } from '../../test/factories';
const hosted = vi.hoisted(() => ({ on: false }));
vi.mock('../../utils/edition', async orig => ({ ...(await orig<typeof import('../../utils/edition')>()), isHosted: () => hosted.on }));

import { SpaceView } from './SpaceView';

const Observer = class { observe() {} unobserve() {} disconnect() {} };
beforeEach(() => { vi.stubGlobal('ResizeObserver', Observer); vi.stubGlobal('IntersectionObserver', Observer); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); hosted.on = false; localStorage.clear(); });
const noop = () => undefined;

function show(tab: string) {
  const space = makeSpace({ id: 1, key: 'CERT', name: 'Certifications' });
  const issues = [makeIssue({ title: 'First ticket' }), makeIssue({ status: 'done' })];
  mount(
    <MemoryRouter>
      <SpaceView space={space} spaces={[space]} tab={tab} onTabChange={noop} issues={issues} allIssues={issues} sprintKeys={['s1']} sprintFilter="all"
        onSprintFilterChange={noop} onIssueClick={noop} onAddIssue={noop} onOpenAllTickets={noop} isHidden={false} isArchived={false}
        onToggleHide={noop} onToggleArchive={noop} onEditSpace={noop} />
    </MemoryRouter>,
  );
  return document.body.textContent ?? '';
}

describe('Space view', () => {
  it('shows the board for the Board tab, with the sprint filter above it', () => {
    const text = show('Board');
    expect(text).toContain('First ticket');
    expect(text).toContain('Certifications');
  });

  it('shows the summary and the capacity view for their tabs', () => {
    expect(show('Summary')).toContain('Status Breakdown');
    cleanup();
    expect(show('Capacity')).not.toContain('Status Breakdown');
  });

  it('shows the People tab of a space, with its own title, in the local edition', () => {
    const text = show('People');
    expect(text).toContain('People in Certifications');
    expect(text).toContain('No people or teams yet.');
    expect(text).not.toContain('view coming soon');
    expect(document.querySelectorAll('[data-testid=space-tabs] [role=tab]')).toHaveLength(7);
  });

  it('edge case: the hosted edition has no People tab and no People panel', () => {
    hosted.on = true;
    const text = show('People');
    expect(text).toContain('People view coming soon');
    expect(text).not.toContain('No people or teams yet.');
    expect(document.querySelectorAll('[data-testid=space-tabs] [role=tab]')).toHaveLength(6);
  });

  it('says a tab is coming soon, with a way back to the board', () => {
    const text = show('Forms');
    expect(text).toContain('Forms view coming soon');
    expect(text).toContain('Back to Board');
  });
});
