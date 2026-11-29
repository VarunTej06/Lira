import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, click, mount, q } from '../../../test/render';
import { appStorage } from '../../../utils/appStorage';
import { prevOf, useSectionState } from './sectionState';

afterEach(() => { cleanup(); localStorage.clear(); });

function Probe({ initial = true }: { initial?: boolean }) {
  const [open, setOpen] = useSectionState('demo', initial);
  return <button type="button" data-testid="t" onClick={() => setOpen(!open)}>{open ? 'open' : 'closed'}</button>;
}

describe('prevOf', () => {
  it('gives the month before, across a year boundary', () => {
    expect(prevOf('2026-03')).toBe('2026-02');
    expect(prevOf('2026-01')).toBe('2025-12');
  });
});

describe('useSectionState', () => {
  it('starts from the given default when nothing is stored', () => {
    mount(<Probe initial={false} />);
    expect(q('[data-testid="t"]')?.textContent).toBe('closed');
  });
  it('remembers the choice between visits', async () => {
    mount(<Probe />);
    await click(q('[data-testid="t"]'));
    expect(appStorage.get('lira_sidebar_section_demo')).toBe('false');
    cleanup();
    mount(<Probe />);
    expect(q('[data-testid="t"]')?.textContent).toBe('closed');
  });
  it('falls back to the default when the saved settings are unavailable', () => {
    const real = Storage.prototype.getItem;
    Storage.prototype.getItem = () => { throw new Error('blocked'); };
    try {
      mount(<Probe initial />);
      expect(q('[data-testid="t"]')?.textContent).toBe('open');
    } finally { Storage.prototype.getItem = real; }
  });
  it('still toggles when saving is refused', async () => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new Error('full'); };
    try {
      mount(<Probe />);
      await click(q('[data-testid="t"]'));
      expect(q('[data-testid="t"]')?.textContent).toBe('closed');
    } finally { Storage.prototype.setItem = real; }
  });
});
