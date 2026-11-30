import { afterEach, describe, expect, it, vi } from 'vitest';
import { click, cleanup, mount, qa } from '../../../test/render';
import { ActiveFilterChips } from './ActiveFilterChips';
import type { FiltersState } from './useFiltersState';

afterEach(cleanup);

const state = (over: Partial<FiltersState> = {}) => ({
  onSelectSpace: vi.fn(), selectedSpaces: [1, 9], setSelectedSpaces: vi.fn(), selectedStatuses: ['todo'], setSelectedStatuses: vi.fn(),
  selectedPriorities: ['high'], setSelectedPriorities: vi.fn(), selectedTypes: ['bug'], setSelectedTypes: vi.fn(),
  selectedAssignees: ['VY'], setSelectedAssignees: vi.fn(), selectedLabels: ['api'], setSelectedLabels: vi.fn(),
  selectedTeam: 'core', setSelectedTeam: vi.fn(), isRecentOnly: true, setIsRecentOnly: vi.fn(), clearAllFilters: vi.fn(),
  spaceMap: { 1: { id: 1, name: 'Alpha', icon: 'x' } }, activeFiltersCount: 8, ...over,
}) as unknown as FiltersState;

describe('Active filter chips', () => {
  it('edge case: shows nothing with no filters on', () => {
    const h = mount(<ActiveFilterChips {...state({ activeFiltersCount: 0 })} />);
    expect(h.host.innerHTML).toBe('');
  });

  it('shows one chip for each kind of choice', () => {
    const h = mount(<ActiveFilterChips {...state()} />);
    const text = h.host.textContent ?? '';
    for (const word of ['Alpha', '9', 'Status: todo', 'Priority: high', 'Type: bug', 'Assignee: VY', '#api', 'Team: core', 'Updated in last 7 days']) expect(text).toContain(word);
  });

  it('removes one choice from its list, resets team and recent, and clears all', async () => {
    const s = state();
    mount(<ActiveFilterChips {...s} />);
    const buttons = qa<HTMLButtonElement>('button');
    const byTitleOrText = (t: string) => buttons.filter(b => b.textContent === t || b.title === t);
    await click(byTitleOrText('Remove filter')[0]);
    const update = (s.setSelectedSpaces as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0] as (prev: number[]) => number[];
    expect(update([1, 9])).toEqual([9]);
    await click(buttons.find(b => b.textContent === 'Clear all'));
    expect(s.clearAllFilters).toHaveBeenCalled();
    const xs = buttons.filter(b => b.textContent === '×');
    for (const x of xs) await click(x);
    expect(s.setIsRecentOnly).toHaveBeenCalledWith(false);
    expect(s.setSelectedTeam).toHaveBeenCalledWith('all');
    const statusUpdate = (s.setSelectedStatuses as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0] as (prev: string[]) => string[];
    expect(statusUpdate(['todo', 'done'])).toEqual(['done']);
  });
});
