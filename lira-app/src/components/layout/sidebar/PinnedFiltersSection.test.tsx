import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, q, qa } from '../../../test/render';
import { appStorage } from '../../../utils/appStorage';
import { SAVED_FILTERS_KEY } from '../../../utils/savedFilters';
import { PinnedFiltersSection } from './PinnedFiltersSection';

const spec = { query: '', spaces: [], statuses: ['todo'], priorities: [], types: [], assignees: [], labels: [], team: 'all', recentOnly: false, sort: 'updatedAt', ascending: false };
const seed = (...items: object[]) => appStorage.set(SAVED_FILTERS_KEY, JSON.stringify(items));

beforeEach(() => appStorage.remove(SAVED_FILTERS_KEY));
afterEach(cleanup);

describe('PinnedFiltersSection', () => {
  it('lists only the pinned filters under their heading and opens the one clicked', async () => {
    seed({ id: 'a', name: 'My open work', spec, createdAt: 'x', pinned: true }, { id: 'b', name: 'Not pinned', spec, createdAt: 'x' });
    const open = vi.fn();
    mount(<PinnedFiltersSection onOpenSavedFilter={open} />);
    expect(q('section[aria-label="Pinned filters"] h2')?.textContent).toBe('Pinned filters');
    expect(qa('li').map(li => li.textContent)).toEqual(['My open work']);
    await click(byText('button', 'My open work'));
    expect(open).toHaveBeenCalledWith('a');
  });
  it('shows nothing when no filter is pinned or the stored list is broken', () => {
    seed({ id: 'b', name: 'Not pinned', spec, createdAt: 'x' });
    mount(<PinnedFiltersSection onOpenSavedFilter={vi.fn()} />);
    expect(q('section')).toBeNull();
    appStorage.set(SAVED_FILTERS_KEY, '{not json');
    mount(<PinnedFiltersSection onOpenSavedFilter={vi.fn()} />);
    expect(q('section')).toBeNull();
  });
});
