import { afterEach, describe, expect, it, vi } from 'vitest';
import { byText, cleanup, click, mount, press, settle } from '../../../test/render';
import { must } from '../../../utils/must';
import { FiltersDropdown } from './FiltersDropdown';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const touch = () => vi.stubGlobal('matchMedia', () => ({ matches: false }));
const trigger = () => must(byText('button', /^Filters/));

function show() {
  touch();
  const h = { onApplyFilter: vi.fn(), onNavigateToFilters: vi.fn() };
  mount(<FiltersDropdown {...h} />);
  return h;
}

describe('FiltersDropdown', () => {
  it('lists the preset filters when opened and hides them again on a second tap', async () => {
    show();
    expect(document.body.textContent).not.toContain('Preset filters');
    await click(trigger());
    for (const label of ['All Issues', 'Open Issues', 'Completed', 'Recently Updated']) expect(document.body.textContent).toContain(label);
    await click(trigger());
    expect(document.body.textContent).not.toContain('Preset filters');
  });
  it('applies the chosen preset, opens the Filters page and closes', async () => {
    const h = show();
    await click(trigger());
    await click(must(byText('button', /Completed/)));
    expect(h.onApplyFilter).toHaveBeenCalledWith('completed');
    expect(h.onNavigateToFilters).toHaveBeenCalled();
    expect(document.body.textContent).not.toContain('Preset filters');
  });
  it('colours the trigger once a preset other than "all" is chosen', async () => {
    show();
    await click(trigger());
    await click(must(byText('button', /Open Issues/)));
    expect(trigger().className).toContain('text-lira-nav-accent');
    await click(trigger());
    await click(must(byText('button', /All Issues/)));
    expect(trigger().className).not.toContain('text-lira-nav-accent');
  });
  it('opens the full Filters page from the advanced button without applying a preset', async () => {
    const h = show();
    await click(trigger());
    await click(must(byText('button', /Advanced Filters Explorer/)));
    expect(h.onNavigateToFilters).toHaveBeenCalledTimes(1);
    expect(h.onApplyFilter).not.toHaveBeenCalled();
  });
  it('closes on Escape and on a click outside', async () => {
    show();
    await click(trigger());
    await press('Escape');
    expect(document.body.textContent).not.toContain('Preset filters');
    await click(trigger());
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await settle(5);
    expect(document.body.textContent).not.toContain('Preset filters');
  });
  it('works when the parent gives no handlers', async () => {
    touch();
    mount(<FiltersDropdown />);
    await click(trigger());
    await click(must(byText('button', /Recently Updated/)));
    expect(document.body.textContent).not.toContain('Preset filters');
  });
});
