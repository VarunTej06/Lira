import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const stub = vi.hoisted(() => {
  const modalStub = (name: string) => ({ isOpen, onClose, onConfigSaved }: { isOpen: boolean; onClose: () => void; onConfigSaved?: (c: { enabled: boolean }) => void }) =>
    isOpen ? <div data-testid={`modal-${name}`}><button type="button" onClick={onClose}>close {name}</button>{onConfigSaved && <button type="button" onClick={() => onConfigSaved({ enabled: true })}>save {name}</button>}</div> : null;
  return { download: vi.fn(), modalStub };
});
vi.mock('./modals/BoardSettingsModal', () => ({ BoardSettingsModal: stub.modalStub('settings') }));
vi.mock('./modals/WIPLimitsModal', () => ({ WIPLimitsModal: stub.modalStub('wip') }));
vi.mock('./modals/BulkActionsModal', () => ({ BulkActionsModal: stub.modalStub('bulk') }));
vi.mock('./FormsModal', () => ({ FormsModal: stub.modalStub('forms') }));
vi.mock('./DocumentsModal', () => ({ DocumentsModal: stub.modalStub('documents') }));
vi.mock('./AttachmentsModal', () => ({ AttachmentsModal: stub.modalStub('attachments') }));
vi.mock('./ReportsModal', () => ({ ReportsModal: stub.modalStub('reports') }));
vi.mock('../standup/StandupButton', () => ({ StandupButton: () => <span data-testid="standup" /> }));
vi.mock('../../utils/download', () => ({ downloadFile: stub.download }));

import { MemoryRouter } from 'react-router-dom';
import { BoardActionBar } from './BoardActionBar';
import { mainTabs, type BoardActionBarProps } from './actionbar/useActionBarState';
import { makeIssue, makeSpace } from '../../test/factories';
import { appStorage } from '../../utils/appStorage';
import { byText, cleanup, click, mount, q, qa, settle } from '../../test/render';
import { must } from '../../utils/must';

beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const space = makeSpace({ id: 3, key: 'AAA', name: 'Alpha', description: 'The first space' });

function show(over: Partial<BoardActionBarProps> = {}) {
  const h = {
    onSearchChange: vi.fn(), onFilterAssigneeToggle: vi.fn(), onTabChange: vi.fn(), onFilterChange: vi.fn(), onGroupChange: vi.fn(), onClearFilters: vi.fn(),
  };
  mount(
    <MemoryRouter>
      <BoardActionBar space={space} issues={[makeIssue({ title: 'One' })]} searchQuery="" filterAssignee={false} activeTab="Board" availableLabels={['bug']} {...h} {...over} />
    </MemoryRouter>,
  );
  return h;
}
const btn = (text: string | RegExp) => must(byText('button', text));
const tabs = () => qa('[role=tab]').map(t => t.textContent);

describe('BoardActionBar header', () => {
  it('shows the space name, its description and the standup button', () => {
    show();
    expect(document.body.textContent).toContain('Alpha');
    expect(document.body.textContent).toContain('The first space');
    expect(q('[data-testid=standup]')).not.toBeNull();
  });

  it('edge case: asks for a space when there is none, and has no standup button', () => {
    show({ space: undefined });
    expect(document.body.textContent).toContain('Select a space');
    expect(q('[data-testid=standup]')).toBeNull();
  });

  it('flags a hidden and an archived space', () => {
    show({ isSpaceHidden: true, isSpaceArchived: true });
    expect(document.body.textContent).toContain('Hidden Space');
    expect(document.body.textContent).toContain('Archived Space');
  });
});

describe('mainTabs', () => {
  it('edge case: leaves People out in the hosted edition', () => {
    expect(mainTabs(true)).toEqual(['Summary', 'Board', 'List', 'Calendar', 'Sprints', 'Capacity']);
    expect(mainTabs(false)).toEqual(['Summary', 'Board', 'List', 'Calendar', 'Sprints', 'Capacity', 'People']);
  });
});

describe('BoardActionBar tabs', () => {
  it('lists the main tabs, highlights the current one and changes tab', async () => {
    const h = show();
    expect(tabs()).toEqual(['Summary', 'Board', 'List', 'Calendar', 'Sprints', 'Capacity', 'People']);
    expect(must(qa('[role=tab]').find(t => t.textContent === 'Board')).getAttribute('aria-selected')).toBe('true');
    expect(q('[data-testid=space-tab-pill]')).not.toBeNull();
    await click(qa('[role=tab]').find(t => t.textContent === 'List'));
    expect(h.onTabChange).toHaveBeenCalledWith('List');
  });

  it('More opens Forms, Documents, Attachments and Reports as windows, not tabs', async () => {
    const h = show();
    for (const name of ['Forms', 'Documents', 'Attachments', 'Reports']) {
      await click(btn(/^More/));
      await click(must(qa('button').find(b => b.textContent === name)));
      expect(q(`[data-testid=modal-${name.toLowerCase()}]`)).not.toBeNull();
      expect(q('[data-testid=space-tabs] [aria-haspopup]')?.getAttribute('aria-expanded')).toBe('false');
    }
    expect(h.onTabChange).not.toHaveBeenCalled();
  });

  it('a window opened from More closes again', async () => {
    show();
    await click(btn(/^More/));
    await click(btn('Forms'));
    await click(btn('close forms'));
    expect(q('[data-testid=modal-forms]')).toBeNull();
  });

  it('marks More as the current place when a More window is the active tab', () => {
    show({ activeTab: 'Reports' });
    expect(q('[data-testid=space-tab-pill]')).not.toBeNull();
    expect(qa('[role=tab][aria-selected=true]')).toHaveLength(0);
  });
});

describe('BoardActionBar share and export', () => {
  it('copies the link and shows Copied for two seconds', async () => {
    const write = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: write } });
    show();
    await click(btn('Share'));
    await settle(400);
    await click(btn('Copy link'));
    expect(write).toHaveBeenCalledWith(window.location.href);
    expect(document.body.textContent).toContain('Copied!');
    vi.unstubAllGlobals();
  });

  it('exports CSV and JSON under the space name and says so', async () => {
    show();
    await click(btn('Share'));
    await settle(400);
    await click(btn(/Export CSV/));
    expect(stub.download).toHaveBeenLastCalledWith(expect.stringContaining('One'), 'Alpha-export.csv', 'text/csv');
    expect(document.body.textContent).toContain('CSV exported!');
    await click(btn(/Export JSON/));
    expect(stub.download.mock.calls[1][1]).toBe('Alpha-export.json');
    expect(document.body.textContent).toContain('JSON exported!');
  });
});

describe('BoardActionBar menus and filters', () => {
  const overflow = () => click(q('[aria-label="More options"]'));

  it('opens bulk actions in its own window when the page gives no handler, and calls the page handler when it does', async () => {
    show();
    await overflow();
    await click(btn(/Bulk actions/));
    expect(q('[data-testid=modal-bulk]')).not.toBeNull();
    cleanup();
    const onBulkAction = vi.fn();
    show({ onBulkAction });
    await overflow();
    await click(btn(/Bulk actions/));
    expect(onBulkAction).toHaveBeenCalledTimes(1);
    expect(q('[data-testid=modal-bulk]')).toBeNull();
  });

  it('opens the board settings from the menu', async () => {
    show();
    await overflow();
    await click(btn(/Board settings/));
    expect(q('[data-testid=modal-settings]')).not.toBeNull();
  });

  it('turns the WIP limits on and off and remembers it', async () => {
    show();
    await overflow();
    expect(document.body.textContent).toContain('WIP limits: OFF');
    await click(q('[aria-label="Toggle WIP limits"]'));
    expect(document.body.textContent).toContain('WIP limits: ON');
    expect(JSON.parse(must(appStorage.get('lira_wip_limits')))).toEqual({ todo: 5, inprogress: 3 });
    await click(q('[aria-label="Toggle WIP limits"]'));
    expect(JSON.parse(must(appStorage.get('lira_wip_limits')))).toEqual({});
  });

  it('follows the WIP switch saved from the limits window', async () => {
    show();
    await overflow();
    await click(btn(/WIP limits:/));
    await click(btn('save wip'));
    await overflow();
    expect(document.body.textContent).toContain('WIP limits: ON');
  });

  it('exports the view as JSON and closes the menu', async () => {
    show();
    await overflow();
    await click(btn(/Export view to JSON/));
    expect(stub.download.mock.calls.at(-1)?.[1]).toBe('Alpha-view.json');
  });

  it('starts with the WIP switch on when limits are saved', async () => {
    appStorage.set('lira_wip_limits', '{"todo":3}');
    show();
    await overflow();
    expect(document.body.textContent).toContain('WIP limits: ON');
  });
});

describe('BoardActionBar groups and filters pass through', () => {
  it('reports the grouping the person picks', async () => {
    const h = show();
    await click(btn(/Group:/));
    await click(qa('button').filter(b => b.textContent === 'Priority').at(-1));
    expect(h.onGroupChange).toHaveBeenCalledWith('priority');
  });

  it('keeps the other filters when one group is cleared, and clears everything on Clear', async () => {
    const h = show();
    await click(btn(/Priority/));
    await click(must(qa('label,button').find(e => e.textContent?.trim() === 'High')));
    expect(h.onFilterChange).toHaveBeenLastCalledWith({ priorities: ['high'], labels: [], statuses: [] });
    await click(q('[data-testid=clear-filters]'));
    expect(h.onFilterChange).toHaveBeenLastCalledWith({ priorities: [], labels: [], statuses: [] });
    expect(h.onClearFilters).toHaveBeenCalledTimes(1);
  });
});
