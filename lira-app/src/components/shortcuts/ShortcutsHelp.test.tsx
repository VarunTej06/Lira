import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { cleanup, mount, press, q, qa, settle } from '../../test/render';
import { showShortcuts, SHORTCUTS } from '../../utils/shortcuts';
import { ShortcutsHelp } from './ShortcutsHelp';

afterEach(cleanup);

describe('ShortcutsHelp', () => {
  it('is closed until someone asks for the list', () => {
    mount(<ShortcutsHelp />);
    expect(q('dl')).toBeNull();
  });
  it('lists every shortcut from the one table when asked, and closes with Escape', async () => {
    mount(<ShortcutsHelp />);
    act(() => showShortcuts());
    await settle();
    expect(qa('dd').map(d => d.textContent)).toEqual(SHORTCUTS.map(s => s.label));
    expect(qa('kbd').map(k => k.textContent)).toContain('?');
    await press('Escape');
    await settle(400);
    expect(q('dl')).toBeNull();
  });
});
