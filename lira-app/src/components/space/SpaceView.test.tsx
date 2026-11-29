import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { cleanup, mount } from '../../test/render';
import { makeIssue, makeSpace } from '../../test/factories';
import { SpaceView } from './SpaceView';

const Observer = class { observe() {} unobserve() {} disconnect() {} };
beforeEach(() => { vi.stubGlobal('ResizeObserver', Observer); vi.stubGlobal('IntersectionObserver', Observer); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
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

  it('says a tab is coming soon, with a way back to the board', () => {
    const text = show('Forms');
    expect(text).toContain('Forms view coming soon');
    expect(text).toContain('Back to Board');
  });
});
